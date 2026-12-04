/* App shell: settings, theme, navigation, calculator, history. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const { icons } = NeonGlyphs;
  const Engine = NeonEngine, Editor = NeonEditor, Native = NeonNative, Liquid = NeonLiquid;

  const store = {
    get(k, d) { try { const v = localStorage.getItem('neon.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('neon.' + k, JSON.stringify(v)); } catch (e) { /* storage full */ } },
  };
  const settings = Object.assign({ theme: 'default', colors: 'neon', angle: 'deg', sci: false, second: false, mode: 'calc' }, store.get('settings', {}));
  const saveSettings = () => store.set('settings', settings);

  let toastTimer;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('on'), 1900);
  }
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  const pretty = (s) => Engine.pretty(s);

  // ---- Theme -------------------------------------------------------------
  let system = Native.systemInfo();
  const themeListeners = [];
  function applyTheme() {
    const dark = settings.theme === 'dark' || (settings.theme === 'default' && system.dark);
    const root = document.documentElement;
    root.dataset.theme = dark ? 'dark' : 'light';
    const usePalette = settings.colors === 'system' && !!system.palette;
    root.dataset.colors = usePalette ? 'system' : 'neon';
    for (const k of ['a100', 'a200', 'a300', 'a500', 'a600', 'a700', 'a800', 'b200', 'b500', 'b700']) {
      if (usePalette && /^#[0-9a-f]{6}$/i.test(system.palette[k])) root.style.setProperty('--sys-' + k, system.palette[k]);
      else root.style.removeProperty('--sys-' + k);
    }
    if (system.insets) {
      for (const side of ['top', 'bottom', 'left', 'right']) root.style.setProperty('--in-' + side, system.insets[side] + 'px');
    }
    Native.setBars(dark);
    themeListeners.forEach((fn) => fn());
  }
  Native.on('system', (info) => { system = info; applyTheme(); });

  // ---- Sheets (history, menu, unit picker) -------------------------------
  let openSheet = null;
  function showSheet(node) {
    if (openSheet) hideSheet(true);
    openSheet = node;
    node.hidden = false;
    $('scrim').hidden = false;
    void node.offsetWidth;
    node.classList.add('open');
    $('scrim').classList.add('open');
  }
  function hideSheet(instant) {
    const node = openSheet;
    if (!node) return;
    openSheet = null;
    node.classList.remove('open');
    $('scrim').classList.remove('open');
    const done = () => { if (openSheet !== node) node.hidden = true; if (!openSheet) $('scrim').hidden = true; };
    if (instant) done();
    else setTimeout(done, 320);
  }
  $('scrim').addEventListener('click', () => hideSheet());

  // ---- Navigation --------------------------------------------------------
  const MODES = { calc: ['Calculator', 'viewCalc'], convert: ['Converter', 'viewConvert'], notes: ['Math Notes', 'viewNotes'] };
  const modeListeners = {};
  function setMode(mode) {
    if (!MODES[mode]) mode = 'calc';
    settings.mode = mode;
    saveSettings();
    for (const [key, [, id]] of Object.entries(MODES)) {
      const on = key === mode;
      $(id).classList.toggle('on', on);
      $(id).inert = !on;
    }
    $('title').textContent = mode === 'calc' ? '' : MODES[mode][0];
    for (const id of ['btnHistory', 'btnSci']) {
      $(id).classList.toggle('away', mode !== 'calc');
      $(id).inert = mode !== 'calc';
    }
    if (modeListeners[mode]) modeListeners[mode]();
  }

  function segmented(label, options, current, onPick) {
    const wrap = el('div', 'seg-wrap');
    wrap.append(el('div', 'seg-label', label));
    const seg = el('div', 'seg');
    for (const [value, text] of options) {
      const b = el('button', value === current ? 'on' : '', text);
      b.setAttribute('aria-pressed', value === current);
      Liquid.bind(b, () => onPick(value), { onRelease: true });
      seg.append(b);
    }
    wrap.append(seg);
    return wrap;
  }
  function renderMenu() {
    const m = $('menu');
    m.textContent = '';
    const list = el('div', 'modes');
    const glyph = { calc: icons.calculator, convert: icons.ruler, notes: icons.pen };
    for (const [key, [name]] of Object.entries(MODES)) {
      const b = el('button', key === settings.mode ? 'mode on' : 'mode');
      b.innerHTML = glyph[key];
      b.append(el('span', '', name));
      Liquid.bind(b, () => { hideSheet(); setMode(key); }, { onRelease: true });
      list.append(b);
    }
    m.append(list);
    m.append(segmented('Appearance', [['light', 'Light'], ['dark', 'Dark'], ['default', 'Default']], settings.theme,
      (v) => { settings.theme = v; saveSettings(); applyTheme(); renderMenu(); }));
    m.append(segmented('Colors', [['neon', 'Neon teal'], ['system', 'System palette']], settings.colors, (v) => {
      if (v === 'system' && !system.palette) { toast('System palette needs Android 12 or newer'); return; }
      settings.colors = v; saveSettings(); applyTheme(); renderMenu();
    }));
  }

  // ---- Calculator --------------------------------------------------------
  let calc = Editor.create(store.get('calc', null));
  let history = store.get('history', []);
  if (!Array.isArray(history)) history = [];

  function fit(node, max, min) {
    node.style.fontSize = max + 'px';
    const over = node.scrollWidth / Math.max(1, node.clientWidth);
    if (over > 1) node.style.fontSize = Math.max(min, Math.floor(max / over)) + 'px';
    node.scrollLeft = node.scrollWidth;
  }
  function render(error) {
    const text = pretty(calc.tokens.join(''));
    const expr = $('expr');
    expr.textContent = text || '0';
    expr.classList.toggle('idle', !text);
    const p = $('preview');
    p.classList.toggle('error', !!error);
    if (error) p.textContent = error;
    else if (calc.done && calc.last) p.textContent = pretty(calc.last) + ' =';
    else {
      const v = Editor.preview(calc, { angle: settings.angle });
      p.textContent = v ? '= ' + pretty(v) : '';
    }
    fit(expr, document.documentElement.classList.contains('sci-open') ? 48 : 62, 28);
    const recent = $('recent');
    recent.textContent = '';
    const skip = calc.done && history[0] && history[0].expr === calc.last ? 1 : 0;
    for (const h of history.slice(skip, skip + 3).reverse()) {
      const row = el('button', 'recent-row', pretty(h.expr) + ' = ' + pretty(h.result));
      row.addEventListener('click', () => use(h.result));
      recent.append(row);
    }
    store.set('calc', calc);
  }
  function use(result) {
    calc = Editor.insertValue(calc, result);
    hideSheet();
    render();
  }
  function press(key) {
    const out = Editor.press(calc, key, { angle: settings.angle });
    calc = out.state;
    if (out.committed) {
      history.unshift(Object.assign({ at: Date.now() }, out.committed));
      history = history.slice(0, 200);
      store.set('history', history);
    }
    render(out.error);
    if (out.error) {
      Native.haptic('error');
      const d = $('expr');
      d.classList.remove('shake');
      void d.offsetWidth;
      d.classList.add('shake');
    }
  }

  function key(label, action, cls, aria) {
    const b = el('button', 'key ' + (cls || ''));
    // Labels are fixed strings from this file; raised parts use <sup> so they stay in Fredoka.
    const text = { '()': '( )', '±': '+/−', 'sin⁻¹': 'sin<sup>−1</sup>', 'cos⁻¹': 'cos<sup>−1</sup>', 'tan⁻¹': 'tan<sup>−1</sup>',
      'xʸ': 'x<sup>y</sup>', 'x²': 'x<sup>2</sup>', 'ʸ√x': '<sup>y</sup>√x', 'eˣ': 'e<sup>x</sup>', '10ˣ': '10<sup>x</sup>', '∛': '<sup>3</sup>√' }[label] || label;
    b.innerHTML = '<span class="face"><span>' + text + '</span></span>';
    b.setAttribute('aria-label', aria || label);
    Liquid.bind(b, action);
    return b;
  }
  const MAIN = [
    ['C', 'C', 'num clear', 'Clear'], ['()', '()', 'num', 'Brackets'], ['%', '%', 'num', 'Percent'], ['÷', '÷', 'op', 'Divide'],
    ['1'], ['2'], ['3'], ['×', '×', 'op', 'Multiply'],
    ['4'], ['5'], ['6'], ['−', '−', 'op', 'Subtract'],
    ['7'], ['8'], ['9'], ['+', '+', 'op', 'Add'],
    ['±', '±', 'num', 'Positive or negative'], ['0'], ['.', '.', 'num', 'Decimal point'], ['=', '=', 'eq', 'Equals'],
  ];
  for (const [label, action = label, cls = 'num', aria] of MAIN) {
    $('keypad').append(key(label, () => press(action), cls, aria));
  }

  // [label, editor key, aria, 2nd label, 2nd key, 2nd aria]. Four columns, in line with the main keys.
  const SCI = [
    ['2nd'], ['angle'], ['√', '√(', 'square root', '∛', '∛(', 'cube root'], ['|x|', 'abs(', 'absolute value', 'EE', 'EE', 'scientific notation'],
    ['sin', 'sin(', 'sine', 'sin⁻¹', 'asin(', 'inverse sine'], ['cos', 'cos(', 'cosine', 'cos⁻¹', 'acos(', 'inverse cosine'], ['tan', 'tan(', 'tangent', 'tan⁻¹', 'atan(', 'inverse tangent'], ['π', 'π', 'pi'],
    ['ln', 'ln(', 'natural logarithm'], ['log', 'log(', 'logarithm base 10'], ['1/x', '1/x', 'reciprocal'], ['e', 'e', 'Euler number'],
    ['eˣ', 'e^', 'e to the power', '10ˣ', '10^', 'ten to the power'], ['x²', 'x²', 'square'], ['xʸ', '^', 'power', 'ʸ√x', 'ˣ√', 'nth root: type the order first'], ['n!', '!', 'factorial'],
  ];
  const angleListeners = [];
  function toggleAngle() {
    settings.angle = settings.angle === 'deg' ? 'rad' : 'deg';
    saveSettings(); labelAngle(); render();
    angleListeners.forEach((fn) => fn());
  }
  function labelAngle() {
    const b = $('btnAngle');
    b.querySelector('.face').textContent = settings.angle === 'deg' ? 'DEG' : 'RAD';
    b.setAttribute('aria-label', 'Angle unit: ' + (settings.angle === 'deg' ? 'degrees' : 'radians'));
  }
  function buildSci() {
    const grid = $('sciGrid');
    grid.textContent = '';
    for (const [label, action, aria, alt, altKey, altAria] of SCI) {
      if (label === '2nd') {
        const b = key('2nd', () => { settings.second = !settings.second; saveSettings(); setTimeout(buildSci, 220); b.classList.toggle('lit', settings.second); }, 'fn', 'Inverse functions');
        b.classList.toggle('lit', settings.second);
        b.setAttribute('aria-pressed', settings.second);
        grid.append(b);
      } else if (label === 'angle') {
        const b = key('DEG', toggleAngle, 'fn angle', 'Angle unit');
        b.id = 'btnAngle';
        grid.append(b);
        labelAngle();
      } else {
        const inv = settings.second && alt;
        grid.append(key(inv ? alt : label, () => press(inv ? altKey : action), 'fn', inv ? altAria : aria));
      }
    }
  }

  const drawer = Liquid.springValue(0, (v) => {
    document.documentElement.style.setProperty('--sci', v.toFixed(4));
  });
  function setSci(open, instant) {
    settings.sci = open;
    saveSettings();
    document.documentElement.classList.toggle('sci-open', open);
    $('btnSci').setAttribute('aria-expanded', open);
    $('btnSci').classList.toggle('lit', open);
    $('sci').inert = !open;
    if (instant) drawer.set(open ? 1 : 0);
    else drawer.to(open ? 1 : 0);
    render();
  }
  $('btnSci').innerHTML = icons.scientific;
  Liquid.bind($('btnSci'), () => setSci(!settings.sci), { onRelease: true });

  // The display: swipe left to delete one character, drag right to look back
  // along a long expression, hold the number to copy it.
  let swipe = null;
  const display = $('display');
  const stopHold = () => { if (swipe) clearTimeout(swipe.timer); };
  function copyShown() {
    const v = calc.done ? calc.tokens.join('').replace(/[()]/g, '').replace(/−/g, '-')
      : (Editor.preview(calc, { angle: settings.angle }) || calc.tokens.join(''));
    if (v) { Native.copy(v); toast('Copied'); }
  }
  display.addEventListener('pointerdown', (e) => {
    stopHold();
    const expr = $('expr');
    swipe = {
      id: e.pointerId, x: e.clientX, y: e.clientY, scroll: expr.scrollLeft, moved: false,
      atEnd: expr.scrollLeft >= expr.scrollWidth - expr.clientWidth - 2,
      timer: e.target === expr ? setTimeout(() => { copyShown(); swipe = null; }, 550) : null,
    };
  });
  display.addEventListener('pointermove', (e) => {
    if (!swipe || swipe.id !== e.pointerId) return;
    const dx = e.clientX - swipe.x;
    if (!swipe.moved && Math.hypot(dx, e.clientY - swipe.y) > 10) {
      swipe.moved = true;
      stopHold();
      try { display.setPointerCapture(e.pointerId); } catch (_) { /* synthetic event */ }
    }
    if (swipe.moved && (dx > 0 || !swipe.atEnd)) $('expr').scrollLeft = swipe.scroll - dx;
  });
  display.addEventListener('pointerup', (e) => {
    if (!swipe || swipe.id !== e.pointerId) return;
    stopHold();
    const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
    const erase = swipe.atEnd && dx < -36 && Math.abs(dx) > Math.abs(dy) * 1.4 && calc.tokens.length;
    swipe = null;
    if (!erase) return;
    Native.haptic('key');
    press('⌫');
    const expr = $('expr');
    expr.classList.remove('nudge');
    void expr.offsetWidth;
    expr.classList.add('nudge');
  });
  display.addEventListener('pointercancel', () => { stopHold(); swipe = null; });

  // ---- History -----------------------------------------------------------
  function renderHistory() {
    const h = $('history');
    h.textContent = '';
    const head = el('div', 'sheet-head');
    head.append(el('h2', '', 'History'));
    if (history.length) {
      const clear = el('button', 'pill danger', 'Clear');
      let armed = false;
      Liquid.bind(clear, () => {
        if (!armed) { armed = true; clear.lastChild.textContent = 'Clear all?'; return; }
        history = [];
        store.set('history', history);
        renderHistory(); render();
      }, { onRelease: true });
      head.append(clear);
    }
    h.append(head);
    const list = el('div', 'scroll');
    if (!history.length) list.append(el('p', 'empty', 'Your calculations will appear here.'));
    for (const item of history) {
      const row = el('div', 'h-row');
      const body = el('button', 'h-body');
      body.append(el('span', 'h-expr', pretty(item.expr) + (/(sin|cos|tan)/.test(item.expr) ? '  · ' + String(item.angle).toUpperCase() : '')));
      body.append(el('span', 'h-res', '= ' + pretty(item.result)));
      body.setAttribute('aria-label', 'Use result ' + item.result);
      body.addEventListener('click', () => use(item.result));
      const actions = el('div', 'h-actions');
      const again = el('button', 'mini', 'Edit');
      again.setAttribute('aria-label', 'Edit this expression again');
      again.addEventListener('click', () => {
        const tokens = item.expr.match(/a?(?:sin|cos|tan)\(|abs\(|ln\(|log\(|[√∛]\(|ˣ√|./g) || [];
        calc = Editor.create({ tokens });
        hideSheet(); render();
      });
      const copy = el('button', 'mini');
      copy.innerHTML = icons.copy;
      copy.setAttribute('aria-label', 'Copy result');
      copy.addEventListener('click', () => { Native.copy(item.result); toast('Result copied'); });
      actions.append(again, copy);
      row.append(body, actions);
      list.append(row);
    }
    h.append(list);
  }

  $('btnHistory').innerHTML = icons.history;
  $('btnModes').innerHTML = icons.calculator;
  Liquid.bind($('btnHistory'), () => { renderHistory(); showSheet($('history')); }, { onRelease: true });
  Liquid.bind($('btnModes'), () => { renderMenu(); showSheet($('menu')); }, { onRelease: true });

  // Hardware keyboards.
  document.addEventListener('keydown', (e) => {
    if (settings.mode !== 'calc' || openSheet || e.ctrlKey || e.metaKey) return;
    const map = { Enter: '=', '=': '=', Backspace: '⌫', Escape: 'C', '*': '×', '/': '÷', '-': '−', '+': '+', '^': '^', '%': '%', '!': '!', '(': '(', ')': ')', '.': '.', ',': '.' };
    const k = /^\d$/.test(e.key) ? e.key : map[e.key];
    if (k) { e.preventDefault(); press(k); }
  });

  // Android back button: close what is open, then return to the calculator.
  window.neonBack = function () {
    if (openSheet) hideSheet();
    else if (settings.mode !== 'calc') setMode('calc');
    else if (settings.sci) setSci(false);
    else Native.leave();
  };

  window.NeonApp = {
    $, el, toast, store, settings, saveSettings, key, showSheet, hideSheet, setMode, pretty,
    onMode: (m, fn) => { modeListeners[m] = fn; },
    onTheme: (fn) => themeListeners.push(fn),
    onAngle: (fn) => angleListeners.push(fn),
    start() {
      buildSci();
      applyTheme();
      setSci(!!settings.sci, true);
      setMode(settings.mode);
      new ResizeObserver(() => fit($('expr'), settings.sci ? 48 : 62, 28)).observe($('display'));
      requestAnimationFrame(() => document.body.classList.add('ready'));
    },
  };
})();
