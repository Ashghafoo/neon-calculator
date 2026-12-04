/* App shell: settings, theme, navigation, calculator, history. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const { icons, svg } = NeonGlyphs;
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
    $('btnHistory').classList.toggle('away', mode !== 'calc');
    $('btnHistory').inert = mode !== 'calc';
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
    b.innerHTML = '<span class="face">' + (svg(label) || '') + '</span>';
    if (!svg(label)) b.firstChild.textContent = label;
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

  // [label, editor key, aria, inverse label, inverse key]
  const SCI = [
    ['2nd'], ['sin', 'sin(', 'sine', 'sin⁻¹', 'asin('], ['cos', 'cos(', 'cosine', 'cos⁻¹', 'acos('], ['tan', 'tan(', 'tangent', 'tan⁻¹', 'atan('], ['|x|', 'abs(', 'absolute value'],
    ['xʸ', '^', 'power'], ['x²', 'x²', 'square'], ['√', '√(', 'square root'], ['ʸ√x', 'ˣ√', 'nth root: type the order first'], ['∛', '∛(', 'cube root'],
    ['ln', 'ln(', 'natural logarithm'], ['log', 'log(', 'logarithm base 10'], ['eˣ', 'e^', 'e to the power'], ['10ˣ', '10^', 'ten to the power'], ['1/x', '1/x', 'reciprocal'],
    ['π', 'π', 'pi'], ['e', 'e', 'Euler number'], ['n!', '!', 'factorial'], ['EE', 'EE', 'scientific notation'], [')', ')', 'close bracket'],
  ];
  function buildSci() {
    const grid = $('sciGrid');
    grid.textContent = '';
    for (const [label, action, aria, alt, altKey] of SCI) {
      if (label === '2nd') {
        const b = key('2nd', () => { settings.second = !settings.second; saveSettings(); setTimeout(buildSci, 220); b.classList.toggle('lit', settings.second); }, 'fn', 'Inverse functions');
        b.classList.toggle('lit', settings.second);
        b.setAttribute('aria-pressed', settings.second);
        grid.append(b);
        continue;
      }
      const inv = settings.second && alt;
      grid.append(key(inv ? alt : label, () => press(inv ? altKey : action), 'fn', inv ? 'inverse ' + aria : aria));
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
  const labelAngle = () => {
    $('btnAngle').querySelector('b').textContent = settings.angle === 'deg' ? 'DEG' : 'RAD';
    $('btnAngle').setAttribute('aria-label', 'Angle unit: ' + (settings.angle === 'deg' ? 'degrees' : 'radians'));
  };

  $('btnSci').innerHTML = icons.chevron + '<b>Scientific</b>';
  Liquid.bind($('btnSci'), () => setSci(!settings.sci), { onRelease: true });
  $('btnAngle').innerHTML = '<b></b>';
  const angleListeners = [];
  Liquid.bind($('btnAngle'), () => {
    settings.angle = settings.angle === 'deg' ? 'rad' : 'deg';
    saveSettings(); labelAngle(); render();
    angleListeners.forEach((fn) => fn());
  }, { onRelease: true });
  $('btnBack').innerHTML = icons.backspace;
  Liquid.bind($('btnBack'), () => press('⌫'));

  // Swipe across the display to delete; long-press to copy.
  let swipe = null;
  $('expr').addEventListener('pointerdown', (e) => {
    swipe = { x: e.clientX, y: e.clientY, timer: setTimeout(() => {
      const v = calc.done ? calc.tokens.join('').replace(/[()]/g, '').replace(/−/g, '-')
        : (Editor.preview(calc, { angle: settings.angle }) || calc.tokens.join(''));
      if (v) { Native.copy(v); toast('Copied'); }
      swipe = null;
    }, 550) };
  });
  $('expr').addEventListener('pointermove', (e) => { if (swipe && Math.hypot(e.clientX - swipe.x, e.clientY - swipe.y) > 10) clearTimeout(swipe.timer); });
  $('expr').addEventListener('pointerup', (e) => {
    if (!swipe) return;
    clearTimeout(swipe.timer);
    const dx = e.clientX - swipe.x;
    if (Math.abs(dx) > 40 && $('expr').scrollWidth <= $('expr').clientWidth + 1) press('⌫');
    swipe = null;
  });
  $('expr').addEventListener('pointercancel', () => { if (swipe) clearTimeout(swipe.timer); swipe = null; });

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
      labelAngle();
      buildSci();
      applyTheme();
      setSci(!!settings.sci, true);
      setMode(settings.mode);
      new ResizeObserver(() => fit($('expr'), settings.sci ? 48 : 62, 28)).observe($('display'));
      requestAnimationFrame(() => document.body.classList.add('ready'));
    },
  };
})();
