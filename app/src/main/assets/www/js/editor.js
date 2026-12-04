/* Keypad editing model: the expression is an array of tokens. Pure functions, no DOM. */
(function (root) {
  'use strict';
  const Engine = root.NeonEngine || require('./engine.js');

  const OPS = ['+', '−', '×', '÷', '^', 'ˣ√'];
  const isDigit = (t) => t !== undefined && /^[0-9.]$/.test(t);
  const isOpen = (t) => t !== undefined && t.endsWith('(');
  const endsValue = (t) => t !== undefined && (isDigit(t) || [')', 'π', 'e', '%', '!'].includes(t));
  const openCount = (a) => a.reduce((n, t) => n + (isOpen(t) ? 1 : t === ')' ? -1 : 0), 0);

  function create(saved) {
    return Object.assign({ tokens: [], done: false, repeat: null, last: '' }, saved || {});
  }

  /** Index where the final operand starts (number, constant or bracketed group, with postfixes). */
  function operandStart(a) {
    let i = a.length - 1;
    while (i >= 0 && (a[i] === '%' || a[i] === '!')) i--;
    if (i < 0) return a.length;
    if (a[i] === ')') {
      let depth = 0;
      for (; i >= 0; i--) {
        if (a[i] === ')') depth++;
        else if (isOpen(a[i]) && --depth === 0) break;
      }
      i = Math.max(i, 0);
      if (i > 0 && (a[i - 1] === '√' || a[i - 1] === '∛')) i--;
      return i;
    }
    if (a[i] === 'π' || a[i] === 'e') return i;
    if (isDigit(a[i]) || a[i] === 'E') {
      while (i > 0 && (isDigit(a[i - 1]) || a[i - 1] === 'E' || (a[i - 1] === '−' && a[i - 2] === 'E'))) i--;
      return i;
    }
    return a.length;
  }

  function currentNumber(a) {
    let s = '';
    for (let i = a.length - 1; i >= 0 && (isDigit(a[i]) || a[i] === 'E'); i--) s = a[i] + s;
    return s;
  }

  /** Apply a key. Returns {state, error?, committed?:{expr,result}} without mutating the input. */
  function press(state, key, opts) {
    const s = { tokens: state.tokens.slice(), done: state.done, repeat: state.repeat, last: state.last };
    const a = s.tokens;
    const prev = () => a[a.length - 1];
    const fresh = () => { if (s.done) { a.length = 0; s.done = false; s.repeat = null; } };
    const keep = () => { s.done = false; s.repeat = null; };
    const out = (extra) => Object.assign({ state: s }, extra);

    if (key === 'C') return { state: create() };

    if (key === '⌫') {
      if (s.done) {
        // Trim the result by one digit. Negative results are bracketed, so keep the bracket.
        s.done = false; s.repeat = null; s.last = '';
        const bracketed = a[0] === '(' && a[a.length - 1] === ')';
        if (bracketed) a.pop();
        a.pop();
        while (a[a.length - 1] === 'E' || (a[a.length - 1] === '−' && a[a.length - 2] === 'E')) a.pop();
        if (bracketed) {
          if (isDigit(a[a.length - 1])) a.push(')');
          else a.length = 0;
        }
        return out();
      }
      a.pop();
      return out();
    }

    if (/^[0-9]$/.test(key)) {
      fresh();
      if (a.length > 200) return out({ error: 'Expression is too long' });
      const n = currentNumber(a);
      if (n === '0') a.pop();
      if (n.replace(/[^0-9]/g, '').length >= 40) return out({ error: 'Number is too long' });
      if ([')', 'π', 'e', '%', '!'].includes(prev())) a.push('×');
      a.push(key);
      return out();
    }

    if (key === '.') {
      fresh();
      const n = currentNumber(a);
      if (n.includes('.') || n.includes('E')) return out();
      if (!isDigit(prev())) {
        if (endsValue(prev())) a.push('×');
        a.push('0');
      }
      a.push('.');
      return out();
    }

    if (OPS.includes(key)) {
      keep();
      if (a.length === 0) {
        if (key === '−') a.push('−');
        return out();
      }
      if (prev() === 'E') { if (key === '−') a.push('−'); return out(); }
      if (a[a.length - 2] === 'E' && prev() === '−') return out();
      // A minus may follow × ÷ ^ or an open bracket to start a negative number.
      if (key === '−' && ['×', '÷', '^', 'ˣ√'].includes(prev())) { a.push('−'); return out(); }
      if (isOpen(prev())) { if (key === '−') a.push('−'); return out(); }
      while (a.length && OPS.includes(prev())) a.pop();
      if (a.length && !isOpen(prev())) a.push(key);
      return out();
    }

    if (key === '()') {
      keep();
      if (openCount(a) > 0 && endsValue(prev())) a.push(')');
      else { if (endsValue(prev())) a.push('×'); a.push('('); }
      return out();
    }
    if (key === '(' || key === ')') {
      keep();
      if (key === '(') a.push('(');
      else if (openCount(a) > 0 && endsValue(prev())) a.push(')');
      return out();
    }

    if (key === '%' || key === '!') {
      if (!endsValue(prev())) return out();
      keep();
      a.push(key);
      return out();
    }

    if (key === '±') {
      keep();
      const i = operandStart(a);
      if (i === a.length) {
        if (prev() === '−' && (a.length === 1 || isOpen(a[a.length - 2]) || OPS.includes(a[a.length - 2]))) a.pop();
        else a.push('(', '−');
        return out();
      }
      if (a[i - 1] === '−' && a[i - 2] === '(' && prev() === ')') { // undo "(−x)"
        a.pop(); a.splice(i - 2, 2);
      } else if (a[i - 1] === '−' && a[i - 2] === '(') a.splice(i - 2, 2);
      else if (a[i - 1] === '−' && i === 1) a.shift();
      else a.splice(i, 0, '(', '−');
      return out();
    }

    // Functions that open a bracket: sin( ln( √( abs( …
    if (/^(a?sin|a?cos|a?tan|ln|log|abs|√|∛)\($/.test(key)) {
      if (s.done) { a.unshift(key); a.push(')'); keep(); return out(); } // apply to the result
      if (endsValue(prev())) a.push('×');
      a.push(key);
      return out();
    }
    if (key === 'e^' || key === '10^') {
      fresh();
      if (endsValue(prev())) a.push('×');
      if (key === 'e^') a.push('e', '^', '(');
      else a.push('1', '0', '^', '(');
      return out();
    }
    if (key === 'π' || key === 'e') {
      fresh();
      if (endsValue(prev())) a.push('×');
      a.push(key);
      return out();
    }
    if (key === 'x²') {
      if (!endsValue(prev())) return out();
      keep();
      a.push('^', '2');
      return out();
    }
    if (key === '1/x') {
      keep();
      const i = operandStart(a);
      if (i === a.length) return out();
      const operand = a.splice(i);
      a.push('(', '1', '÷', ...operand, ')');
      return out();
    }
    if (key === 'EE') {
      keep();
      const n = currentNumber(a);
      if (n && !n.includes('E') && !n.endsWith('.')) a.push('E');
      return out();
    }

    if (key === '=') {
      if (!a.length) return out();
      let expr = a.join('');
      if (s.done) {
        if (!s.repeat) return out();
        expr = a.join('') + s.repeat;
      }
      const r = Engine.compute(expr, opts);
      if (!r.ok) return { state, error: r.error };
      const closed = s.done ? expr : expr + ')'.repeat(Math.max(0, openCount(a)));
      const repeat = s.done ? s.repeat : trailingOperation(a);
      const next = create({ tokens: toTokens(r.text), done: true, repeat, last: closed });
      return { state: next, committed: { expr: closed, result: r.text, angle: (opts && opts.angle) || 'deg' } };
    }
    return out();
  }

  /** The last top-level "operator operand", so that "=" can be pressed again. */
  function trailingOperation(a) {
    if (openCount(a) !== 0) return null;
    let depth = 0;
    for (let i = a.length - 1; i > 0; i--) {
      if (a[i] === ')') depth++;
      else if (isOpen(a[i])) depth--;
      else if (depth === 0 && OPS.includes(a[i]) && endsValue(a[i - 1])) return a.slice(i).join('');
    }
    return null;
  }

  /** Turn a result string back into tokens; negatives are bracketed so operators bind correctly. */
  function toTokens(text) {
    const negative = text.startsWith('-');
    const body = (negative ? text.slice(1) : text).split('').map((c) => (c === '-' ? '−' : c)).filter((c) => c !== '+');
    return negative ? ['(', '−', ...body, ')'] : body;
  }

  /** Insert a stored value (from history) into the current expression. */
  function insertValue(state, text) {
    const s = create({ tokens: state.done ? [] : state.tokens.slice() });
    if (endsValue(s.tokens[s.tokens.length - 1])) s.tokens.push('×');
    s.tokens.push(...toTokens(text));
    return s;
  }

  function preview(state, opts) {
    const a = state.tokens;
    if (state.done || !a.some((t, i) => OPS.includes(t) || isOpen(t) || ['%', '!', 'π', 'e', 'E'].includes(t))) return '';
    let end = a.length;
    while (end && (OPS.includes(a[end - 1]) || isOpen(a[end - 1]))) end--;
    if (!end) return '';
    const r = Engine.compute(a.slice(0, end).join(''), opts);
    return r.ok ? r.text : '';
  }

  const api = { create, press, preview, insertValue, toTokens };
  root.NeonEditor = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
