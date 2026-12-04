/* neon Calculator — math engine.
 * Rational arithmetic (BigInt) for exact decimals; doubles for transcendental results. */
(function (root) {
  'use strict';

  class CalcError extends Error {}
  const fail = (m) => { throw new CalcError(m); };

  // ---- Values: {n,d} exact rational, or {f} double ----------------------
  const LIMIT = 10n ** 1200n;
  const abs = (a) => (a < 0n ? -a : a);
  function gcd(a, b) { a = abs(a); b = abs(b); while (b) { [a, b] = [b, a % b]; } return a; }
  function R(n, d = 1n) {
    if (d === 0n) fail('Cannot divide by zero');
    if (d < 0n) { n = -n; d = -d; }
    const g = gcd(n, d) || 1n;
    n /= g; d /= g;
    if (abs(n) > LIMIT || d > LIMIT) return F(ratioToNumber(n, d));
    return { n, d };
  }
  function F(x) {
    if (Number.isNaN(x)) fail('Not a real number');
    if (!Number.isFinite(x)) fail('Result is too large');
    return { f: x };
  }
  const exact = (v) => v.n !== undefined;
  function ratioToNumber(n, d) {
    const direct = Number(n) / Number(d);
    if (Number.isFinite(direct) && direct !== 0) return direct;
    const p = parts(n, d, 18);
    return p ? Number((p.neg ? '-' : '') + '0.' + p.digits + 'e' + (p.exp + 1)) : 0;
  }
  const num = (v) => (exact(v) ? ratioToNumber(v.n, v.d) : v.f);
  const isZero = (v) => (exact(v) ? v.n === 0n : v.f === 0);
  const isInt = (v) => (exact(v) ? v.d === 1n : Number.isInteger(v.f));

  const add = (a, b) => exact(a) && exact(b) ? R(a.n * b.d + b.n * a.d, a.d * b.d) : F(snap(num(a) + num(b), Math.max(Math.abs(num(a)), Math.abs(num(b)))));
  const neg = (a) => exact(a) ? { n: -a.n, d: a.d } : { f: -a.f };
  const sub = (a, b) => add(a, neg(b));
  const mul = (a, b) => exact(a) && exact(b) ? R(a.n * b.n, a.d * b.d) : F(num(a) * num(b));
  function div(a, b) {
    if (isZero(b)) fail('Cannot divide by zero');
    return exact(a) && exact(b) ? R(a.n * b.d, a.d * b.n) : F(num(a) / num(b));
  }
  // Cancellation noise from double arithmetic collapses to zero.
  const snap = (x, scale) => (Math.abs(x) < scale * 4e-16 ? 0 : x);

  function isqrt(n) {
    if (n < 2n) return n;
    let x = 1n << BigInt((n.toString(2).length >> 1) + 1);
    for (;;) { const y = (x + n / x) >> 1n; if (y >= x) return x; x = y; }
  }
  function pow(a, b) {
    if (isZero(a) && num(b) < 0) fail('Cannot divide by zero');
    if (exact(a) && exact(b) && b.d === 1n) {
      const e = b.n;
      if (e === 0n) return R(1n);
      const size = Math.max(abs(a.n).toString().length, a.d.toString().length);
      if (a.d === 1n && abs(a.n) <= 1n) return R(a.n === 0n ? 0n : (a.n === 1n || e % 2n === 0n ? 1n : -1n));
      if (Number(abs(e)) * size <= 1100) {
        const k = abs(e);
        return e > 0n ? R(a.n ** k, a.d ** k) : R(a.d ** k, a.n ** k);
      }
    }
    const x = num(a), y = num(b);
    if (x < 0 && !Number.isInteger(y)) {
      // Odd roots of negative numbers are real: (-8)^(1/3)
      if (exact(b) && b.d % 2n === 1n) {
        const r = Math.pow(-x, y);
        return F(b.n % 2n === 0n ? r : -r);
      }
      fail('Not a real number');
    }
    return F(Math.pow(x, y));
  }
  function sqrt(a) {
    if (num(a) < 0) fail('Not a real number');
    if (exact(a)) {
      const n = isqrt(a.n), d = isqrt(a.d);
      if (n * n === a.n && d * d === a.d) return R(n, d);
    }
    return F(Math.sqrt(num(a)));
  }
  function nthRoot(k, a) {
    if (isZero(k)) fail('Root of order zero');
    const x = num(a), n = num(k);
    if (x < 0 && !(Number.isInteger(n) && Math.abs(n % 2) === 1)) fail('Not a real number');
    let r = Math.sign(x) * Math.pow(Math.abs(x), 1 / n);
    const near = Math.round(r);
    if (near !== 0 && Number.isInteger(n) && Math.abs(r - near) < 1e-9 && Math.pow(near, n) === x) return R(BigInt(near));
    return F(r);
  }
  function factorial(a) {
    if (!isInt(a) || num(a) < 0) fail('Factorial needs a whole number ≥ 0');
    const k = num(a);
    if (k > 170) fail('Result is too large');
    let r = 1n;
    for (let i = 2n; i <= BigInt(k); i++) r *= i;
    return R(r);
  }

  const toRad = (x, deg) => (deg ? (x % 360) * Math.PI / 180 : x);
  const fromRad = (x, deg) => (deg ? x * 180 / Math.PI : x);
  const clean = (x) => {
    if (Math.abs(x) < 1e-15) return R(0n);
    const half = Math.round(x * 2) / 2;
    return Math.abs(x - half) < 1e-15 && Math.abs(half) <= 1 ? R(BigInt(half * 2), 2n) : F(x);
  };
  const FUNCS = {
    sin: (v, deg) => clean(Math.sin(toRad(num(v), deg))),
    cos: (v, deg) => clean(Math.cos(toRad(num(v), deg))),
    tan: (v, deg) => {
      const t = toRad(num(v), deg);
      if (Math.abs(Math.cos(t)) < 1e-15) fail('tan is undefined here');
      const r = Math.tan(t);
      if (Math.abs(Math.abs(r) - 1) < 1e-15) return R(BigInt(Math.sign(r)));
      return clean(r);
    },
    asin: (v, deg) => inverse(Math.asin, v, deg),
    acos: (v, deg) => inverse(Math.acos, v, deg),
    atan: (v, deg) => F(fromRad(Math.atan(num(v)), deg)),
    ln: (v) => { if (num(v) <= 0) fail('Logarithm needs a positive number'); return F(Math.log(num(v))); },
    log: (v) => { if (num(v) <= 0) fail('Logarithm needs a positive number'); return F(Math.log10(num(v))); },
    abs: (v) => (num(v) < 0 ? neg(v) : v),
  };
  function inverse(fn, v, deg) {
    const x = num(v);
    if (x < -1 || x > 1) fail('Input must be between −1 and 1');
    return F(fromRad(fn(x), deg));
  }

  // ---- Tokenizer ---------------------------------------------------------
  const NAMES = ['asin', 'acos', 'atan', 'sin', 'cos', 'tan', 'log', 'abs', 'ln'];
  function tokenize(src) {
    const s = String(src).replace(/\s+/g, '').replace(/,/g, '').replace(/-/g, '−').replace(/\*/g, '×').replace(/\//g, '÷');
    const out = [];
    let i = 0;
    while (i < s.length) {
      const m = /^(\d+\.?\d*|\.\d+)(E[+−]?\d+)?/.exec(s.slice(i));
      if (m) { out.push({ t: 'num', v: parseNumber(m[1], m[2]) }); i += m[0].length; continue; }
      if (s.startsWith('ˣ√', i)) { out.push({ t: 'op', v: 'root' }); i += 2; continue; }
      const name = NAMES.find((n) => s.startsWith(n, i));
      if (name) { out.push({ t: 'fn', v: name }); i += name.length; continue; }
      const c = s[i];
      if ('+−×÷^'.includes(c)) out.push({ t: 'op', v: c });
      else if (c === '%' || c === '!') out.push({ t: 'post', v: c });
      else if (c === '(' || c === ')') out.push({ t: c });
      else if (c === '√' || c === '∛') out.push({ t: 'fn', v: c });
      else if (c === 'π') out.push({ t: 'const', v: Math.PI });
      else if (c === 'e') out.push({ t: 'const', v: Math.E });
      else fail('Unknown symbol “' + c + '”');
      i++;
    }
    return out;
  }
  function parseNumber(body, ex) {
    const [ip, fp = ''] = body.split('.');
    if (ip.length + fp.length > 400) fail('Number is too long');
    let v = R(BigInt((ip || '0') + fp), 10n ** BigInt(fp.length));
    if (ex) {
      const e = parseInt(ex.slice(1).replace('−', '-'), 10);
      if (Math.abs(e) > 999) fail('Exponent is too large');
      const p = 10n ** BigInt(Math.abs(e));
      v = mul(v, e < 0 ? R(1n, p) : R(p));
    }
    return v;
  }

  // ---- Recursive descent parser/evaluator --------------------------------
  function evaluate(src, opts = {}) {
    const deg = opts.angle !== 'rad';
    const toks = tokenize(src);
    if (!toks.length) fail('Nothing to calculate');
    let p = 0, depth = 0;
    const peek = () => toks[p];
    const isOp = (...v) => peek() && peek().t === 'op' && v.includes(peek().v);
    const startsOperand = () => peek() && ['num', 'const', 'fn', '('].includes(peek().t);

    function expr() {
      if (++depth > 120) fail('Expression is nested too deeply');
      let left = term().v;
      while (isOp('+', '−')) {
        const op = toks[p++].v;
        const r = term();
        // a + b% means "a plus b percent of a"
        const rv = r.pct ? mul(left, r.v) : r.v;
        left = op === '+' ? add(left, rv) : sub(left, rv);
      }
      depth--;
      return left;
    }
    function term() {
      let first = unary();
      let v = first.v, pct = first.pct;
      for (;;) {
        if (isOp('×', '÷')) {
          const op = toks[p++].v;
          const r = unary().v;
          v = op === '×' ? mul(v, r) : div(v, r);
        } else if (startsOperand()) {
          if (peek().t === 'num' && toks[p - 1].t === 'num') fail('Missing operator');
          v = mul(v, unary().v);
        } else break;
        pct = false;
      }
      return { v, pct };
    }
    function unary() {
      let sign = 1;
      while (isOp('−', '+')) if (toks[p++].v === '−') sign = -sign;
      const r = power();
      return { v: sign < 0 ? neg(r.v) : r.v, pct: r.pct };
    }
    function power() {
      const base = postfix();
      if (isOp('^')) { p++; return { v: pow(base.v, unary().v), pct: false }; }
      if (isOp('root')) { p++; return { v: nthRoot(base.v, unary().v), pct: false }; }
      return base;
    }
    function postfix() {
      let v = primary(), pct = false;
      while (peek() && peek().t === 'post') {
        if (toks[p++].v === '!') { v = factorial(v); pct = false; }
        else { v = div(v, R(100n)); pct = true; }
      }
      return { v, pct };
    }
    function group() {
      const v = expr();
      if (peek() && peek().t === ')') p++;      // unclosed brackets close at the end
      else if (peek()) fail('Check the brackets');
      return v;
    }
    function primary() {
      const t = toks[p++];
      if (!t) fail('Incomplete expression');
      if (t.t === 'num') return t.v;
      if (t.t === 'const') return F(t.v);
      if (t.t === '(') return group();
      if (t.t === 'fn') {
        if (t.v === '√' || t.v === '∛') {
          const arg = postfix().v;
          return t.v === '√' ? sqrt(arg) : nthRoot(R(3n), arg);
        }
        if (!peek() || peek().t !== '(') fail('Expected “(” after ' + t.v);
        p++;
        return FUNCS[t.v](group(), deg);
      }
      return fail('Incomplete expression');
    }

    const result = expr();
    if (p < toks.length) fail('Check the brackets');
    return result;
  }

  // ---- Formatting --------------------------------------------------------
  // Significant digits of |n/d|, rounded half-up: {neg, digits, exp} with value d.ddd × 10^exp
  function parts(n, d, sig) {
    if (n === 0n) return null;
    const negative = n < 0n;
    n = abs(n);
    let exp = n.toString().length - d.toString().length;
    const ge = (e) => (e >= 0 ? n >= d * 10n ** BigInt(e) : n * 10n ** BigInt(-e) >= d);
    if (!ge(exp)) exp--;
    const shift = sig - 1 - exp;
    const sn = shift >= 0 ? n * 10n ** BigInt(shift) : n;
    const sd = shift >= 0 ? d : d * 10n ** BigInt(-shift);
    let q = sn / sd;
    if ((sn % sd) * 2n >= sd) q++;
    let digits = q.toString();
    if (digits.length > sig) { exp++; digits = digits.slice(0, sig); }
    return { neg: negative, digits: digits.replace(/0+$/, '') || '0', exp };
  }

  /** Plain machine string, e.g. "-1234.5" or "1.2E+25", that the engine can read back. */
  function format(v, sig) {
    let p;
    if (exact(v)) p = parts(v.n, v.d, sig || 15);
    else if (v.f !== 0) {
      const [m, e] = Math.abs(v.f).toExponential((sig || 14) - 1).split('e');
      p = { neg: v.f < 0, digits: m.replace('.', '').replace(/0+$/, '') || '0', exp: Number(e) };
    }
    if (!p) return '0';
    const s = p.neg ? '-' : '';
    const { digits, exp } = p;
    if (exp >= 15 || exp < -9) {
      const m = digits[0] + (digits.length > 1 ? '.' + digits.slice(1) : '');
      return s + m + 'E' + (exp < 0 ? '-' : '+') + Math.abs(exp);
    }
    if (exp < 0) return s + '0.' + '0'.repeat(-exp - 1) + digits;
    if (digits.length <= exp + 1) return s + digits + '0'.repeat(exp + 1 - digits.length);
    return s + digits.slice(0, exp + 1) + '.' + digits.slice(exp + 1);
  }

  /** Display form: thousands separators and a real minus sign. */
  function pretty(str) {
    return String(str)
      .replace(/(\d+)(\.\d*)?/g, (m, i, f, off, all) => {
        if (/E[+\-−]?$/.test(all.slice(Math.max(0, off - 2), off))) return m;
        return i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (f || '');
      })
      .replace(/-/g, '−');
  }

  /** Returns {ok, value, text} or {ok:false, error}. */
  function compute(src, opts) {
    try {
      const value = evaluate(src, opts);
      return { ok: true, value, text: format(value) };
    } catch (e) {
      if (e instanceof CalcError) return { ok: false, error: e.message };
      return { ok: false, error: 'Cannot calculate that' };
    }
  }

  const api = { compute, evaluate, format, pretty, tokenize };
  root.NeonEngine = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
