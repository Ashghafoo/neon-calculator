/* Turns handwritten strokes into an expression.
 * Geometry here finds 2-D structure (lines, fractions, roots, powers); every actual
 * character is read by the injected recogniser (ML Kit on the device).
 * A stroke is {pts:[[x,y,t],...]}. recognize(strokes, area) -> Promise<string[]> candidates. */
(function (root) {
  'use strict';
  const Engine = root.NeonEngine || require('./engine.js');

  function box(strokes) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const s of strokes) for (const p of s.pts) {
      x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]);
    }
    return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
  }
  const median = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };

  /** Typical glyph height, ignoring flat strokes such as minus signs and bars. */
  function glyphSize(strokes) {
    const hs = strokes.map((s) => box([s])).filter((b) => b.h > 12 && b.h > b.w * 0.45).map((b) => b.h);
    return median(hs) || 48;
  }

  const isFlat = (b) => b.w > 8 && b.h <= Math.max(7, b.w * 0.2);

  /** A root sign: a tick going down, a long rise, then a long roof to the right. */
  function radical(stroke) {
    const pts = stroke.pts, b = box([stroke]);
    if (pts.length < 6 || b.w < 24 || b.h < 18) return null;
    let low = 0;
    for (let i = 1; i < pts.length; i++) if (pts[i][1] > pts[low][1]) low = i;
    if (pts[low][0] > b.x0 + b.w * 0.45) return null;
    // The roof: trailing points that stay near the top.
    let i = pts.length - 1;
    while (i > low && pts[i - 1][1] < b.y0 + b.h * 0.22) i--;
    if (pts[pts.length - 1][1] > b.y0 + b.h * 0.22) return null;
    const roofStart = pts[i][0], roofEnd = pts[pts.length - 1][0];
    if (roofEnd - roofStart < b.w * 0.4 || roofStart > b.x0 + b.w * 0.6) return null;
    return { x0: roofStart, x1: roofEnd, y0: b.y0, y1: b.y1, box: b };
  }

  /** Group strokes into independent expressions (separate places on the page). */
  function groupExpressions(strokes) {
    const g = glyphSize(strokes);
    const items = strokes.map((s) => ({ s: [s], b: box([s]), bar: isFlat(box([s])) }));
    let merged = true;
    while (merged) {
      merged = false;
      outer: for (let i = 0; i < items.length; i++) {
        for (let j = i + 1; j < items.length; j++) {
          const a = items[i].b, b = items[j].b;
          const gapX = Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1);
          const gapY = Math.max(a.y0, b.y0) - Math.min(a.y1, b.y1);
          const sameLine = gapY < -0.15 * Math.min(a.h, b.h) && gapX < g * 1.5;
          const flatNeighbour = (items[i].bar || items[j].bar) && gapX < g * 1.2 && gapY < g * 0.2;
          // numerator / denominator hang on a bar; exponents sit just above and right
          const stacked = (items[i].bar || items[j].bar) && gapX < 0 && gapY < g * 0.8;
          const touching = gapX < g * 0.45 && gapY < g * 0.25;
          if (sameLine || flatNeighbour || stacked || touching) {
            const s = items[i].s.concat(items[j].s);
            items[i] = { s, b: box(s), bar: items[i].bar || items[j].bar };
            items.splice(j, 1);
            merged = true;
            break outer;
          }
        }
      }
    }
    return items.map((it) => it.s).sort((p, q) => box(p).y0 - box(q).y0 || box(p).x0 - box(q).x0);
  }

  /** Horizontal bars with writing both above and below them. */
  function findFraction(strokes, g) {
    const bars = strokes.map((s) => ({ s, b: box([s]) }))
      .filter((o) => isFlat(o.b) && o.b.w > g * 0.55)
      .sort((a, b) => b.b.w - a.b.w);
    for (const { s, b } of bars) {
      const inside = strokes.filter((o) => o !== s && box([o]).cx >= b.x0 - g * 0.15 && box([o]).cx <= b.x1 + g * 0.15);
      const above = inside.filter((o) => box([o]).y1 < b.cy + g * 0.12 && box([o]).cy < b.cy);
      const below = inside.filter((o) => box([o]).y0 > b.cy - g * 0.12 && box([o]).cy > b.cy);
      // Dots (÷) and parallel bars (=) are not fractions.
      const real = (list) => list.length && box(list).h > g * 0.45;
      if (real(above) && real(below)) return { bar: s, above, below, b };
    }
    return null;
  }

  /** Split a line into horizontally separate symbol clusters. */
  function symbols(strokes, g) {
    const sorted = strokes.map((s) => ({ s: [s], b: box([s]) })).sort((a, b) => a.b.x0 - b.b.x0);
    const out = [];
    for (const it of sorted) {
      const last = out[out.length - 1];
      if (last) {
        const overlap = Math.min(last.b.x1, it.b.x1) - Math.max(last.b.x0, it.b.x0);
        const minW = Math.max(1, Math.min(last.b.w, it.b.w));
        const near = Math.max(it.b.y0 - last.b.y1, last.b.y0 - it.b.y1) < Math.max(last.b.h, it.b.h, 20) * 0.7;
        // The two bars of "=" and the parts of "÷" sit further apart than the pieces of a digit.
        const barred = (last.s.some((k) => isFlat(box([k]))) || isFlat(it.b)) && Math.max(it.b.y0 - last.b.y1, last.b.y0 - it.b.y1) < (g || 48) * 0.5;
        // A near-vertical stroke has almost no width; it still belongs to whatever it crosses.
        const crosses = Math.min(last.b.w, it.b.w) < (g || 48) * 0.2 && overlap >= 0 &&
          Math.min(last.b.y1, it.b.y1) >= Math.max(last.b.y0, it.b.y0);
        if (crosses || (overlap > minW * 0.35 && (near || barred))) { last.s = last.s.concat(it.s); last.b = box(last.s); continue; }
      }
      out.push({ s: it.s, b: it.b });
    }
    return out;
  }

  /** Find raised runs: returns [{type:'text'|'sup', strokes}] in reading order. */
  function splitScripts(strokes, g) {
    const runs = [];
    let base = null, sup = false;
    const push = (type, s) => {
      const last = runs[runs.length - 1];
      if (last && last.type === type) last.strokes.push(...s);
      else runs.push({ type, strokes: s.slice() });
    };
    for (const sym of symbols(strokes, g)) {
      const b = sym.b;
      let raised = false;
      if (base) {
        const centreHigh = b.cy < base.y0 + base.h * (sup ? 0.42 : 0.3);
        raised = centreHigh && b.y1 < base.y0 + base.h * 0.68 && b.h < base.h * 0.95 && b.x0 > base.cx;
      }
      sup = raised;
      push(raised ? 'sup' : 'text', sym.s);
      // Only upright glyphs (or brackets) can carry an exponent.
      if (!raised) base = b.h > g * 0.6 ? b : null;
    }
    return runs;
  }

  /** Largest distance of a stroke from the chord joining its ends, relative to the chord. */
  function bend(s) {
    const a = s.pts[0], z = s.pts[s.pts.length - 1];
    const dx = z[0] - a[0], dy = z[1] - a[1], len = Math.hypot(dx, dy);
    if (len < 8) return Infinity;
    return Math.max(...s.pts.map((p) => Math.abs(dy * (p[0] - a[0]) - dx * (p[1] - a[1])) / len)) / len;
  }
  const slope = (s) => {
    const a = s.pts[0], z = s.pts[s.pts.length - 1];
    let d = Math.atan2(z[1] - a[1], z[0] - a[0]) * 180 / Math.PI;
    if (d > 90) d -= 180;
    if (d <= -90) d += 180;
    return d; // −90…90, positive falls to the right on screen
  };

  /** Operators have simple shapes, so geometry reads them more reliably than a text model. */
  function operator(strokes, g) {
    const b = box(strokes);
    const dot = (s) => { const d = box([s]); return d.w < g * 0.22 && d.h < g * 0.22; };
    if (strokes.length === 1) return isFlat(b) && b.w > g * 0.15 ? '−' : null;
    if (strokes.length === 2) {
      if (strokes.every((s) => isFlat(box([s]))) && b.h < g) return '=';
      if (strokes.some((s) => bend(s) > 0.14)) return null;
      const [p, q] = strokes, bp = box([p]), bq = box([q]);
      const crossed = Math.abs(bp.cx - bq.cx) < b.w * 0.22 && Math.abs(bp.cy - bq.cy) < b.h * 0.22;
      if (!crossed || b.w > b.h * 1.8 || b.h > b.w * 1.8) return null;
      const m = slope(p), n = slope(q);
      const level = (v) => Math.abs(v) < 20, upright = (v) => Math.abs(v) > 70;
      if ((level(m) && upright(n)) || (level(n) && upright(m))) return '+';
      if (m * n < 0 && [m, n].every((v) => Math.abs(v) > 25 && Math.abs(v) < 68)) return '×';
      return null;
    }
    if (strokes.length === 3) {
      const bar = strokes.find((s) => isFlat(box([s])) && !dot(s));
      const dots = strokes.filter(dot);
      if (bar && dots.length === 2) {
        const y = box([bar]).cy;
        if (dots.some((d) => box([d]).cy < y) && dots.some((d) => box([d]).cy > y)) return '÷';
      }
    }
    return null;
  }

  /** Map the recogniser's text characters onto maths symbols. */
  function normalise(text) {
    let s = String(text).replace(/\s+/g, '');
    s = s.replace(/[=＝]+\??$/, '').replace(/\?$/, '');
    s = s.replace(/(sin|cos|tan|log|ln)/gi, (m) => '§' + ['sin', 'cos', 'tan', 'log', 'ln'].indexOf(m.toLowerCase()) + '§');
    s = s.replace(/[xX✕✖*·•∙]/g, '×').replace(/[:∕/]/g, '÷').replace(/[—–\-_‐]/g, '−')
      .replace(/[oOQD]/g, '0').replace(/[lI|!ı](?=[\d.])|(?<=[\d.])[lI|ı]/g, '1').replace(/[lI|]/g, '1')
      .replace(/[zZ]/g, '2').replace(/[Ss]/g, '5').replace(/[gq]/g, '9').replace(/b/g, '6').replace(/B/g, '8')
      .replace(/Π|∏/g, 'π').replace(/[\[{]/g, '(').replace(/[\]}]/g, ')').replace(/,/g, '.').replace(/[tT]/g, '+');
    s = s.replace(/§(\d)§/g, (_, i) => ['sin', 'cos', 'tan', 'log', 'ln'][+i]);
    return s;
  }

  const VALID = /^(?:\d|\.|\+|−|×|÷|\^|%|!|\(|\)|π|e|√|sin|cos|tan|log|ln)+$/;
  const OPENISH = /[+−×÷^(√]$/;
  /** Choose the first candidate that reads as maths. `fragment` allows partial pieces like "3+". */
  function pick(candidates, fragment) {
    const list = (candidates || []).slice(0, 8).map(normalise).filter((c) => c && VALID.test(c));
    for (const c of list) {
      if (fragment) return c;
      if (!OPENISH.test(c) && Engine.compute(c, { angle: 'deg' }).ok) return c;
    }
    return list[0] || null;
  }

  class Unreadable extends Error {}

  async function readStructure(strokes, recognize, g, depth) {
    if (!strokes.length) return '';
    if (depth > 5) throw new Unreadable();

    // 1. Root signs
    for (const s of strokes) {
      const r = radical(s);
      if (!r) continue;
      const inner = strokes.filter((o) => {
        if (o === s) return false;
        const b = box([o]);
        return b.cx > r.x0 - g * 0.2 && b.cx < r.x1 + g * 0.1 && b.cy > r.y0 && b.cy < r.y1 + g * 0.3;
      });
      if (!inner.length) continue;
      const rest = strokes.filter((o) => o !== s && !inner.includes(o));
      const left = rest.filter((o) => box([o]).cx < r.box.x0 + r.box.w * 0.3);
      const right = rest.filter((o) => !left.includes(o));
      const body = await readStructure(inner, recognize, g, depth + 1);
      const l = await readStructure(left, recognize, g, depth + 1);
      const rt = await readStructure(right, recognize, g, depth + 1);
      return l + '√(' + body + ')' + rt;
    }

    // 2. Fractions
    const f = findFraction(strokes, g);
    if (f) {
      const used = new Set([f.bar, ...f.above, ...f.below]);
      const rest = strokes.filter((o) => !used.has(o));
      const left = rest.filter((o) => box([o]).cx < f.b.cx);
      const right = rest.filter((o) => !left.includes(o));
      const l = await readStructure(left, recognize, g, depth + 1);
      const n = await readStructure(f.above, recognize, g, depth + 1);
      const d = await readStructure(f.below, recognize, g, depth + 1);
      const r = await readStructure(right, recognize, g, depth + 1);
      return l + '((' + n + ')÷(' + d + '))' + r;
    }

    // 3. Powers and plain runs
    const runs = splitScripts(strokes, g);
    let out = '';
    for (const run of runs) {
      if (run.type === 'sup') {
        out += '^(' + await readStructure(run.strokes, recognize, g * 0.65, depth + 1) + ')';
        continue;
      }
      // Read operators geometrically; hand the stretches between them to the recogniser.
      const chunks = [];
      for (const sym of symbols(run.strokes, g)) {
        const op = operator(sym.s, g);
        const last = chunks[chunks.length - 1];
        if (op) chunks.push({ op });
        else if (last && !last.op) last.strokes.push(...sym.s);
        else chunks.push({ strokes: sym.s.slice() });
      }
      for (const chunk of chunks) {
        if (chunk.op) { out += chunk.op; continue; }
        const b = box(chunk.strokes);
        const piece = pick(await recognize(chunk.strokes, { width: Math.max(b.w, g), height: Math.max(b.h, g), before: out.slice(-20) }),
          runs.length > 1 || chunks.length > 1);
        if (piece === null) throw new Unreadable();
        out += piece;
      }
    }
    return out;
  }

  /** Read one expression group. Returns {box, expr, ok, result, error, asked} */
  async function solve(strokes, recognize, opts) {
    const b = box(strokes);
    const g = glyphSize(strokes);
    let expr;
    try {
      expr = await readStructure(strokes, recognize, g, 0);
    } catch (e) {
      if (e instanceof Unreadable) return { box: b, expr: null, ok: false };
      throw e;
    }
    expr = expr.replace(/=+$/, '');
    // Nothing to answer yet for a lone number or an unfinished line.
    const interesting = /[+−×÷^%!√]|sin|cos|tan|log|ln/.test(expr);
    if (!expr || !interesting) return { box: b, expr, ok: false, quiet: true };
    if (OPENISH.test(expr)) return { box: b, expr, ok: false, quiet: true };
    const r = Engine.compute(expr, opts);
    return r.ok ? { box: b, expr, ok: true, result: r.text } : { box: b, expr, ok: false, error: r.error };
  }

  const api = { operator, box, glyphSize, groupExpressions, findFraction, radical, splitScripts, normalise, pick, solve };
  root.NeonInk = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
