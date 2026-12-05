/* Math Notes: a pannable page of ink, recognised live. */
(function () {
  'use strict';
  const { $, el, toast, store, settings, pretty } = NeonApp;
  const Ink = NeonInk, Native = NeonNative, Liquid = NeonLiquid;
  const { icons } = NeonGlyphs;

  const canvas = $('ink'), ctx = canvas.getContext('2d'), paper = $('paper');
  const saved = store.get('notes', {});
  let strokes = Array.isArray(saved.strokes) ? saved.strokes : [];
  const view = { x: saved.x || 0, y: saved.y || 0 };
  let undo = [], redo = [];
  let tool = 'pen', nextId = strokes.reduce((m, s) => Math.max(m, s.id), 0) + 1;
  let current = null, erased = null, penSeen = false;
  const pointers = new Map();
  let panning = null, width = 0, height = 0, queued = false;

  // ---- Drawing -----------------------------------------------------------
  function resize() {
    const r = paper.getBoundingClientRect();
    if (!paper.offsetWidth) return;
    const dpr = window.devicePixelRatio || 1;
    width = paper.offsetWidth; height = paper.offsetHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
    return r;
  }
  function path(s) {
    const p = s.pts;
    ctx.beginPath();
    ctx.moveTo(p[0][0], p[0][1]);
    if (p.length < 3) ctx.lineTo(p[p.length - 1][0] + 0.1, p[p.length - 1][1]);
    else {
      for (let i = 1; i < p.length - 1; i++) ctx.quadraticCurveTo(p[i][0], p[i][1], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2);
      ctx.lineTo(p[p.length - 1][0], p[p.length - 1][1]);
    }
    ctx.stroke();
  }
  function draw() {
    queued = false;
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.translate(view.x, view.y);
    ctx.strokeStyle = getComputedStyle(paper).getPropertyValue('--ink').trim() || '#fff';
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    strokes.forEach(path);
    if (current) path(current);
    ctx.restore();
    paper.style.backgroundPosition = view.x + 'px ' + view.y + 'px';
    $('answers').style.transform = 'translate(' + view.x + 'px,' + view.y + 'px)';
    $('hint').hidden = strokes.length > 0 || !!current;
  }
  const redraw = () => { if (!queued) { queued = true; requestAnimationFrame(draw); } };
  const persist = () => store.set('notes', { strokes, x: view.x, y: view.y });

  // ---- Editing -----------------------------------------------------------
  function record(action) {
    undo.push(action);
    if (undo.length > 100) undo.shift();
    redo = [];
  }
  function changed() {
    persist();
    redraw();
    buttons();
    schedule();
  }
  function apply(action, reverse) {
    const adding = (action.type === 'add') !== reverse;
    if (adding) strokes = strokes.concat(action.strokes).sort((a, b) => a.id - b.id);
    else {
      const ids = new Set(action.strokes.map((s) => s.id));
      strokes = strokes.filter((s) => !ids.has(s.id));
    }
  }
  function doUndo() { const a = undo.pop(); if (a) { apply(a, true); redo.push(a); changed(); } }
  function doRedo() { const a = redo.pop(); if (a) { apply(a, false); undo.push(a); changed(); } }
  function clearAll() {
    if (!strokes.length) return;
    record({ type: 'erase', strokes: strokes.slice() });
    strokes = [];
    view.x = view.y = 0;
    changed();
    toast('Page cleared. Undo brings it back.');
  }
  function eraseAt(x, y) {
    const hit = strokes.filter((s) => s.pts.some((p, i) => {
      const q = s.pts[i + 1] || p;
      const dx = q[0] - p[0], dy = q[1] - p[1];
      const t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(x - p[0] - t * dx, y - p[1] - t * dy) < 14;
    }));
    if (!hit.length) return;
    erased.push(...hit);
    const ids = new Set(hit.map((s) => s.id));
    strokes = strokes.filter((s) => !ids.has(s.id));
    redraw();
  }

  const local = (e) => {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left - view.x, e.clientY - r.top - view.y, Math.round(e.timeStamp)];
  };
  const centre = () => {
    const t = [...pointers.values()];
    return { x: t.reduce((a, p) => a + p.x, 0) / t.length, y: t.reduce((a, p) => a + p.y, 0) / t.length };
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'pen') penSeen = true;
    else if (penSeen && current && current.pen) return; // resting palm
    canvas.setPointerCapture(e.pointerId);
    if (e.pointerType === 'touch') {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size >= 2) {
        current = null; erased = null;
        panning = centre();
        redraw();
        return;
      }
    }
    if (panning) return;
    clearTimeout(timer);
    const erasing = tool === 'eraser' || (e.pointerType === 'pen' && (e.buttons & 34));
    if (erasing) { erased = []; eraseAt(...local(e)); }
    else current = { id: nextId++, pts: [local(e)], pointer: e.pointerId, pen: e.pointerType === 'pen' };
    redraw();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (panning) {
      if (pointers.size >= 2) {
        const c = centre();
        view.x += c.x - panning.x; view.y += c.y - panning.y;
        panning = c;
        redraw();
      }
      return;
    }
    const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    for (const ev of events.length ? events : [e]) {
      if (erased) eraseAt(...local(ev));
      else if (current && current.pointer === e.pointerId) {
        const p = local(ev), q = current.pts[current.pts.length - 1];
        if (Math.hypot(p[0] - q[0], p[1] - q[1]) >= 1.2) current.pts.push(p);
      }
    }
    redraw();
  });
  function lift(e) {
    pointers.delete(e.pointerId);
    if (panning) {
      if (!pointers.size) { panning = null; persist(); }
      return;
    }
    if (erased) {
      if (erased.length) record({ type: 'erase', strokes: erased });
      erased = null;
      changed();
    } else if (current && current.pointer === e.pointerId) {
      const s = { id: current.id, pts: current.pts };
      current = null;
      strokes.push(s);
      record({ type: 'add', strokes: [s] });
      changed();
    }
  }
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);

  // ---- Recognition -------------------------------------------------------
  let model = 'unknown', timer = null, run = 0, requestId = 0;
  const waiting = new Map(), memo = new Map();

  Native.on('ink', (id, candidates, error) => {
    const w = waiting.get(id);
    if (!w) return;
    waiting.delete(id);
    if (error) w.reject(new Error(error));
    else w.resolve(candidates);
  });
  function recognise(list, area) {
    // The model expects coordinates inside the writing area, so shift the ink to the origin.
    const b = Ink.box(list);
    const ordered = list.slice().sort((a, b) => a.id - b.id);
    return new Promise((resolve, reject) => {
      const id = ++requestId;
      waiting.set(id, { resolve, reject });
      setTimeout(() => { if (waiting.delete(id)) reject(new Error('Recognition timed out')); }, 8000);
      Native.recognize(id, JSON.stringify(ordered.map((s) => s.pts.map((p) => [Math.round((p[0] - b.x0) * 10) / 10, Math.round((p[1] - b.y0) * 10) / 10, p[2]]))),
        area.width, area.height, area.before || '');
    });
  }

  function schedule() {
    clearTimeout(timer);
    run++;
    // Answers whose ink changed are removed at once, so nothing stale stays on the page.
    const ids = new Set(strokes.map((s) => s.id));
    for (const node of [...$('answers').children]) if (node.dataset.key.split(',').some((i) => !ids.has(+i))) node.remove();
    if (strokes.length) timer = setTimeout(solveAll, 650);
    else $('answers').textContent = '';
  }
  async function solveAll() {
    if (model !== 'ready' || !strokes.length) return;
    const mine = ++run;
    const groups = Ink.groupExpressions(strokes);
    const keys = groups.map((g) => g.map((s) => s.id).sort((a, b) => a - b).join(','));
    for (const node of [...$('answers').children]) if (!keys.includes(node.dataset.key)) node.remove();
    for (let i = 0; i < groups.length; i++) {
      const cacheKey = settings.angle + ':' + keys[i];
      let result = memo.get(cacheKey);
      if (!result) {
        try {
          result = await Ink.solve(groups[i], recognise, { angle: settings.angle });
        } catch (e) {
          if (mine === run) status('Recognition failed. Write another stroke to retry.');
          return;
        }
        if (memo.size > 200) memo.clear();
        memo.set(cacheKey, result);
      }
      if (mine !== run) return;
      show(keys[i], result);
    }
  }
  function show(k, r) {
    let node = [...$('answers').children].find((n) => n.dataset.key === k);
    if (r.quiet) { if (node) node.remove(); return; }
    if (!node) {
      node = el('button', 'answer');
      node.dataset.key = k;
      $('answers').append(node);
    }
    node.textContent = '';
    node.classList.toggle('bad', !r.ok);
    node.append(el('b', '', r.ok ? '= ' + pretty(r.result) : r.expr ? r.error : '?'));
    node.append(el('small', '', r.expr ? 'read as ' + pretty(r.expr) : 'could not read this'));
    node.onclick = () => { if (r.ok) { Native.copy(r.result); toast('Answer copied'); } };
    // Beside the writing when there is room, otherwise underneath.
    const b = r.box;
    const beside = b.x1 + 16 + node.offsetWidth <= width - view.x - 8;
    node.style.left = Math.max(8 - view.x, beside ? b.x1 + 16 : Math.min(b.x0, width - view.x - node.offsetWidth - 8)) + 'px';
    node.style.top = (beside ? b.cy - node.offsetHeight / 2 : b.y1 + 10) + 'px';
  }

  function status(text, retry) {
    const box = $('inkStatus');
    box.textContent = '';
    box.classList.toggle('on', !!text);
    if (!text) return;
    box.append(el('span', '', text));
    if (retry) {
      const b = el('button', 'mini', 'Retry');
      b.addEventListener('click', () => Native.inkPrepare());
      box.append(b);
    }
  }
  Native.on('inkStatus', (s) => {
    model = s;
    if (s === 'ready') { status(''); schedule(); }
    else if (s === 'downloading') status('Downloading the handwriting model (about 20 MB, once)…');
    else if (s === 'unsupported') status('Handwriting recognition runs in the Android app.');
    else if (s === 'failed') status('Connect to the internet once to download the handwriting model.', true);
  });
  NeonApp.onAngle(() => { $('answers').textContent = ''; schedule(); });

  // ---- Toolbar -----------------------------------------------------------
  const bar = {};
  function tb(id, icon, label, action) {
    const b = el('button', 'tool');
    b.innerHTML = icon;
    b.setAttribute('aria-label', label);
    b.append(el('small', '', label));
    Liquid.bind(b, action, { onRelease: true });
    $('inkBar').append(b);
    bar[id] = b;
  }
  tb('pen', icons.pen, 'Pen', () => { tool = 'pen'; buttons(); });
  tb('eraser', icons.eraser, 'Eraser', () => { tool = 'eraser'; buttons(); });
  tb('undo', icons.undo, 'Undo', doUndo);
  tb('redo', icons.redo, 'Redo', doRedo);
  tb('clear', icons.trash, 'Clear', clearAll);
  function buttons() {
    for (const t of ['pen', 'eraser']) { bar[t].classList.toggle('on', tool === t); bar[t].setAttribute('aria-pressed', tool === t); }
    bar.undo.classList.toggle('dim', !undo.length);
    bar.redo.classList.toggle('dim', !redo.length);
    bar.clear.classList.toggle('dim', !strokes.length);
  }
  buttons();

  // Rotating or docking changes the page size, so answers are placed again.
  new ResizeObserver(() => { resize(); $('answers').textContent = ''; schedule(); }).observe(paper);
  NeonApp.onTheme(redraw);
  NeonApp.onMode('notes', () => {
    resize();
    if (model !== 'ready' && model !== 'downloading') Native.inkPrepare();
    else schedule();
  });

  NeonApp.start();
})();
