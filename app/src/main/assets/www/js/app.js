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
  const settings = Object.assign({ angle: 'deg', sci: false, second: false, mode: 'calc' }, store.get('settings', {}));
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
  // Appearance follows the phone: light or dark, and the system colours when they are on.
  function applyTheme() {
    const dark = !!system.dark;
    const root = document.documentElement;
    root.dataset.theme = dark ? 'dark' : 'light';
    const usePalette = !!system.tinted && !!system.palette;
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
    syncBack();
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
    syncBack();
  }
  $('scrim').addEventListener('click', () => hideSheet());

  // ---- Navigation --------------------------------------------------------
  const wide = matchMedia('(orientation: landscape)');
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
    document.documentElement.dataset.mode = mode;
    $('title').textContent = mode === 'calc' ? '' : MODES[mode][0];
    if (mode !== 'calc') closeDock(true);
    syncHistoryButton();
    if (modeListeners[mode]) modeListeners[mode]();
    syncBack();
  }

  function renderMenu() {
    const m = $('menu');
    m.textContent = '';
    const list = el('div', 'modes');
    const items = [
      ['Calculator', icons.calculator, settings.mode === 'calc' && !settings.sci, () => { setMode('calc'); setSci(false); }],
      ['Scientific', icons.scientific, settings.mode === 'calc' && settings.sci, () => { setMode('calc'); setSci(true); }],
      ['Converter', icons.ruler, settings.mode === 'convert', () => setMode('convert')],
      ['Math Notes', icons.pen, settings.mode === 'notes', () => setMode('notes')],
    ];
    for (const [name, icon, on, go] of items) {
      const b = el('button', on ? 'mode on' : 'mode');
      b.innerHTML = icon;
      b.append(el('span', '', name));
      b.setAttribute('aria-current', on);
      Liquid.bind(b, () => { hideSheet(); go(); }, { onRelease: true });
      list.append(b);
    }
    m.append(list);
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
  const exprMax = () => Math.round(Math.max(36, Math.min(112, innerHeight * (wide.matches ? (settings.sci ? .085 : .1) : (settings.sci ? .058 : .076)))));
  const refit = () => fit($('expr'), exprMax(), 26);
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
    refit();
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
    const b = key(label, () => press(action), cls, aria);
    b.dataset.k = label; // landscape places keys by name
    $('keypad').append(b);
  }

  // [label, editor key, aria, 2nd label, 2nd key, 2nd aria]. Upright: four columns, in line with the main keys.
  const SCI = [
    ['2nd'], ['angle'], ['√', '√(', 'square root', '∛', '∛(', 'cube root'], ['|x|', 'abs(', 'absolute value', 'EE', 'EE', 'scientific notation'],
    ['sin', 'sin(', 'sine', 'sin⁻¹', 'asin(', 'inverse sine'], ['cos', 'cos(', 'cosine', 'cos⁻¹', 'acos(', 'inverse cosine'], ['tan', 'tan(', 'tangent', 'tan⁻¹', 'atan(', 'inverse tangent'], ['π', 'π', 'pi'],
    ['ln', 'ln(', 'natural logarithm'], ['log', 'log(', 'logarithm base 10'], ['1/x', '1/x', 'reciprocal'], ['e', 'e', 'Euler number'],
    ['eˣ', 'e^', 'e to the power', '10ˣ', '10^', 'ten to the power'], ['x²', 'x²', 'square'], ['xʸ', '^', 'power', 'ʸ√x', 'ˣ√', 'nth root: type the order first'], ['n!', '!', 'factorial'],
  ];
  // Sideways there is room for every function at once: five columns beside the keypad.
  const trig = SCI.slice(4, 7);
  const SCI_WIDE = [
    ['2nd'], ...trig, ['angle'],
    ['x²', 'x²', 'square'], ['xʸ', '^', 'power'], ['√', '√(', 'square root'], ['ʸ√x', 'ˣ√', 'nth root: type the order first'], ['∛', '∛(', 'cube root'],
    ['ln', 'ln(', 'natural logarithm'], ['log', 'log(', 'logarithm base 10'], ['eˣ', 'e^', 'e to the power'], ['10ˣ', '10^', 'ten to the power'], ['1/x', '1/x', 'reciprocal'],
    ['π', 'π', 'pi'], ['e', 'e', 'Euler number'], ['n!', '!', 'factorial'], ['|x|', 'abs(', 'absolute value'], ['EE', 'EE', 'scientific notation'],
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
    for (const [label, action, aria, alt, altKey, altAria] of wide.matches ? SCI_WIDE : SCI) {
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
    $('sci').inert = !open;
    if (instant) drawer.set(open ? 1 : 0);
    else drawer.to(open ? 1 : 0);
    render();
    syncBack();
  }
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
  // Upright it opens as a panel over the keypad; sideways it docks beside it.
  const REVEAL = 148;
  let openRow = null;
  function group(at) {
    const day = (t) => new Date(t).setHours(0, 0, 0, 0);
    const ago = Math.round((day(Date.now()) - day(at || 0)) / 864e5);
    return ago <= 0 ? 'Today' : ago === 1 ? 'Yesterday' : ago <= 7 ? 'Previous 7 days' : ago <= 30 ? 'Previous 30 days' : 'Older';
  }
  function slide(row, x, animate) {
    const front = row.querySelector('.h-front');
    front.style.transition = animate ? '' : 'none';
    front.style.transform = x ? 'translateX(' + x + 'px)' : '';
    row.classList.toggle('swiped', x < 0);
    row.querySelector('.h-actions').inert = x === 0;
  }
  function closeRow() { if (openRow) { slide(openRow, 0, true); openRow = null; } }
  function remove(item, row) {
    history = history.filter((h) => h !== item);
    store.set('history', history);
    openRow = null;
    row.style.height = row.offsetHeight + 'px';
    void row.offsetWidth;
    row.classList.add('gone');
    setTimeout(() => { refreshHistory(); render(); }, 200);
  }
  function reuse(item) {
    const tokens = item.expr.match(/a?(?:sin|cos|tan)\(|abs\(|ln\(|log\(|[√∛]\(|ˣ√|./g) || [];
    calc = Editor.create({ tokens });
    hideSheet(); render();
  }
  function historyRow(item) {
    const row = el('div', 'h-row');
    const actions = el('div', 'h-actions');
    const copy = el('button', 'h-copy');
    copy.innerHTML = icons.copy + '<small>Copy</small>';
    copy.addEventListener('click', () => { if (swiped) return; Native.copy(item.result); toast('Result copied'); closeRow(); });
    const del = el('button', 'h-del');
    del.innerHTML = icons.trash + '<small>Delete</small>';
    del.addEventListener('click', () => { if (!swiped) remove(item, row); });
    actions.append(copy, del);
    actions.inert = true;

    const front = el('div', 'h-front');
    const expr = el('button', 'h-expr', pretty(item.expr) + (/(sin|cos|tan)/.test(item.expr) ? '  · ' + String(item.angle).toUpperCase() : ''));
    expr.setAttribute('aria-label', 'Edit ' + item.expr + ' again');
    const res = el('button', 'h-res', pretty(item.result));
    res.setAttribute('aria-label', 'Use result ' + item.result);
    front.append(expr, res);
    row.append(actions, front);

    let drag = null, swiped = false;
    row.addEventListener('pointerdown', (e) => {
      if (openRow && openRow !== row) closeRow();
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, base: openRow === row ? -REVEAL : 0, on: false };
      swiped = false;
    });
    row.addEventListener('pointermove', (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      const dx = e.clientX - drag.x;
      if (!drag.on) {
        if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(e.clientY - drag.y)) return;
        drag.on = swiped = true;
        try { row.setPointerCapture(e.pointerId); } catch (_) { /* synthetic event */ }
      }
      slide(row, Math.max(-row.offsetWidth, Math.min(0, drag.base + dx)), false);
    });
    const finish = (e, cancelled) => {
      if (!drag || drag.id !== e.pointerId) return;
      const { on, base } = drag, dx = e.clientX - drag.x;
      drag = null;
      if (!on) return;
      // One swipe shows Copy and Delete; a second swipe on the open row deletes it.
      if (!cancelled && base && dx < -40) { Native.haptic('key'); slide(row, -row.offsetWidth, true); remove(item, row); return; }
      const open = cancelled ? !!base : base ? dx < 36 : dx < -44;
      slide(row, open ? -REVEAL : 0, true);
      openRow = open ? row : openRow === row ? null : openRow;
    };
    row.addEventListener('pointerup', (e) => finish(e, false));
    row.addEventListener('pointercancel', (e) => finish(e, true));
    const tap = (fn) => () => {
      if (swiped) { swiped = false; return; }
      if (openRow === row) { closeRow(); return; }
      fn();
    };
    expr.addEventListener('click', tap(() => reuse(item)));
    res.addEventListener('click', tap(() => use(item.result)));
    return row;
  }
  function fillHistory(h) {
    openRow = null;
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
        refreshHistory(); render();
      }, { onRelease: true });
      head.append(clear);
    }
    h.append(head);
    const list = el('div', 'scroll');
    if (!history.length) list.append(el('p', 'empty', 'Your calculations will appear here.'));
    let last = '';
    for (const item of history) {
      const g = group(item.at);
      if (g !== last) list.append(el('h3', 'h-group', last = g));
      list.append(historyRow(item));
    }
    h.append(list);
  }

  let docked = false;
  const dockWidth = () => Math.round(Math.max(232, Math.min(360, innerWidth * .29)));
  const dockSpring = Liquid.springValue(0, (v) => {
    document.documentElement.style.setProperty('--dock', Math.max(0, v * dockWidth()).toFixed(1) + 'px');
    if (!docked && v < .004) $('dock').hidden = true;
    refit();
  });
  function fillDock() {
    fillHistory($('dock'));
    const grip = el('button', 'grip');
    grip.setAttribute('aria-label', 'Close history');
    grip.addEventListener('click', (e) => { if (e.detail === 0) closeDock(); });
    $('dock').append(grip);
  }
  function syncHistoryButton() {
    const away = settings.mode !== 'calc' || docked;
    $('btnHistory').classList.toggle('away', away);
    $('btnHistory').inert = away;
  }
  function openDock() {
    docked = true;
    document.documentElement.style.setProperty('--dock-w', dockWidth() + 'px');
    fillDock();
    $('dock').hidden = false;
    syncHistoryButton();
    dockSpring.to(1);
    syncBack();
  }
  function closeDock(instant) {
    if (!docked) return;
    docked = false;
    syncHistoryButton();
    if (instant) dockSpring.set(0);
    else dockSpring.to(0);
    syncBack();
  }
  function refreshHistory() {
    if (docked) fillDock();
    else if (openSheet === $('history')) fillHistory($('history'));
  }

  // Drag the docked panel (its edge or heading) to the left to put it away.
  let pull = null;
  $('dock').addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.grip, .sheet-head') || e.target.closest('.pill')) return;
    pull = { id: e.pointerId, x: e.clientX, at: 1 };
    try { $('dock').setPointerCapture(e.pointerId); } catch (_) { /* synthetic event */ }
  });
  $('dock').addEventListener('pointermove', (e) => {
    if (!pull || pull.id !== e.pointerId) return;
    pull.at = Math.max(0, Math.min(1, 1 + (e.clientX - pull.x) / dockWidth()));
    dockSpring.set(pull.at);
  });
  const drop = (e) => {
    if (!pull || pull.id !== e.pointerId) return;
    const at = pull.at;
    pull = null;
    if (at < .65) closeDock();
    else dockSpring.to(1);
  };
  $('dock').addEventListener('pointerup', drop);
  $('dock').addEventListener('pointercancel', drop);

  wide.addEventListener('change', () => {
    closeDock(true);
    hideSheet(true);
    buildSci();
    render();
  });
  addEventListener('resize', () => {
    if (!docked) return;
    document.documentElement.style.setProperty('--dock-w', dockWidth() + 'px');
    dockSpring.set(1);
  });

  $('btnHistory').innerHTML = icons.history;
  $('btnModes').innerHTML = icons.calculator;
  Liquid.bind($('btnHistory'), () => {
    if (wide.matches) openDock();
    else { fillHistory($('history')); showSheet($('history')); }
  }, { onRelease: true });
  Liquid.bind($('btnModes'), () => { renderMenu(); showSheet($('menu')); }, { onRelease: true });

  // Hardware keyboards.
  document.addEventListener('keydown', (e) => {
    if (settings.mode !== 'calc' || openSheet || e.ctrlKey || e.metaKey) return;
    const map = { Enter: '=', '=': '=', Backspace: '⌫', Escape: 'C', '*': '×', '/': '÷', '-': '−', '+': '+', '^': '^', '%': '%', '!': '!', '(': '(', ')': ')', '.': '.', ',': '.' };
    const k = /^\d$/.test(e.key) ? e.key : map[e.key];
    if (k) { e.preventDefault(); press(k); }
  });

  // ---- Predictive back (Android 14+ drives these from the finger; 13 only commits) ----
  // The phone is told whether there is anything to go back to. When there is not, it keeps
  // its own back-to-home animation and the app leaves as before.
  let backSent = null;
  function syncBack() {
    const can = !!(openSheet || docked || settings.mode !== 'calc' || settings.sci);
    if (can !== backSent) { backSent = can; Native.canGoBack(can); }
  }
  let gesture = null;
  const clearStyle = (node, ...props) => { if (node) for (const p of props) node.style[p] = ''; };
  function releaseGesture() {
    const g = gesture;
    gesture = null;
    if (!g) return;
    if (g.kind === 'sheet') {
      clearStyle(g.node, 'transition', 'transform', 'opacity');
      clearStyle($('scrim'), 'transition', 'opacity');
    } else if (g.kind === 'view') {
      clearStyle(g.node, 'transition', 'transform', 'opacity');
      clearStyle(g.under, 'transition', 'transform', 'opacity', 'visibility');
    }
  }
  window.neonBackStart = function (edge) {
    releaseGesture();
    const dir = edge === 1 ? -1 : 1; // content follows the finger, away from the edge it started on
    if (openSheet) {
      gesture = { kind: 'sheet', node: openSheet, dir };
      openSheet.style.transition = 'none';
      $('scrim').style.transition = 'none';
    } else if (docked) {
      gesture = { kind: 'dock' };
    } else if (settings.mode !== 'calc') {
      gesture = { kind: 'view', node: $(MODES[settings.mode][1]), under: $('viewCalc'), dir };
      gesture.node.style.transition = 'none';
      gesture.under.style.transition = 'none';
      gesture.under.style.visibility = 'visible';
    } else if (settings.sci) {
      gesture = { kind: 'sci' };
    }
  };
  window.neonBackProgress = function (p) {
    const g = gesture;
    if (!g) return;
    p = Math.max(0, Math.min(1, p));
    if (g.kind === 'sheet') {
      g.node.style.transform = 'translateX(' + (g.dir * p * 18).toFixed(2) + 'px) scale(' + (1 - .08 * p).toFixed(4) + ')';
      g.node.style.opacity = (1 - .45 * p).toFixed(3);
      $('scrim').style.opacity = (1 - p).toFixed(3);
    } else if (g.kind === 'dock') {
      dockSpring.set(1 - p);
    } else if (g.kind === 'view') {
      g.node.style.transform = 'translateX(' + (g.dir * p * 28).toFixed(2) + 'px) scale(' + (1 - .1 * p).toFixed(4) + ')';
      g.node.style.opacity = (1 - .6 * p).toFixed(3);
      g.under.style.transform = 'scale(' + (.96 + .04 * p).toFixed(4) + ')';
      g.under.style.opacity = p.toFixed(3);
    } else if (g.kind === 'sci') {
      drawer.set(1 - p);
    }
  };
  window.neonBackCancel = function () {
    const g = gesture;
    releaseGesture();
    if (!g) return;
    if (g.kind === 'dock') dockSpring.to(1);
    else if (g.kind === 'sci') drawer.to(1);
  };
  window.neonBackCommit = function () {
    releaseGesture(); // the page's own closing animation continues from where the finger left it
    window.neonBack();
  };

  // Android back button: close what is open, then return to the calculator.
  window.neonBack = function () {
    if (openSheet) hideSheet();
    else if (docked) closeDock();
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
      new ResizeObserver(refit).observe($('display'));
      requestAnimationFrame(() => document.body.classList.add('ready'));
    },
  };
})();
