(function () {
  'use strict';
  const { $, el, toast, store, key, showSheet, hideSheet, pretty } = NeonApp;
  const Units = NeonUnits, Engine = NeonEngine, Native = NeonNative, Liquid = NeonLiquid;
  const { icons } = NeonGlyphs;

  const saved = store.get('convert', {});
  const state = { cat: Units.category(saved.cat) ? saved.cat : 'length', pairs: saved.pairs || {}, input: saved.input || '1' };
  let cache = store.get('rates', null);
  let fetching = false, lastError = null, liveThisRun = false;

  const pair = () => state.pairs[state.cat] || (state.pairs[state.cat] = { from: Units.category(state.cat).from, to: Units.category(state.cat).to });
  const unit = (id) => Units.category(state.cat).units.find((u) => u.id === id);
  const save = () => store.set('convert', state);

  function formatResult(x) {
    if (state.cat === 'currency') {
      const small = x !== 0 && Math.abs(x) < 1;
      return pretty(small ? Engine.format({ f: x }, 5) : x.toFixed(2));
    }
    return x === 0 ? '0' : pretty(Engine.format({ f: x }, 10));
  }

  function fit(node) {
    node.style.fontSize = '';
    const base = parseFloat(getComputedStyle(node).fontSize);
    const over = node.scrollWidth / Math.max(1, node.clientWidth);
    if (over > 1) node.style.fontSize = Math.max(18, Math.floor(base / over)) + 'px';
  }

  function render() {
    const p = pair();
    for (const [node, id] of [[$('unitFrom'), p.from], [$('unitTo'), p.to]]) {
      const u = unit(id);
      node.innerHTML = '<span class="fx"></span><b></b><span></span>' + icons.down;
      node.querySelector('b').textContent = u.symbol;
      node.querySelector('b + span').textContent = u.name;
    }
    $('valFrom').textContent = pretty(state.input);
    const value = Number(state.input.replace(/\.$/, ''));
    const out = Units.convert(state.cat, value, p.from, p.to, cache && cache.rates);
    $('valTo').textContent = out === null || !Number.isFinite(out) ? '—' : formatResult(out);
    fit($('valFrom'));
    fit($('valTo'));
    renderNote(value, out, p);
    save();
  }

  const when = (ms) => new Date(ms).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

  function renderNote(value, out, p) {
    const note = $('convNote');
    note.textContent = '';
    if (state.cat === 'height' && out !== null) {
      note.append(el('p', '', 'In feet and inches: ' + Units.feetInches(value, p.from)));
    } else if (state.cat === 'temperature' && out === null) {
      note.append(el('p', 'warn', 'Below absolute zero'));
    } else if (state.cat === 'volume') {
      note.append(el('p', '', 'US and UK gallons differ; both are listed.'));
    } else if (state.cat === 'currency') {
      const live = cache && liveThisRun && !lastError && Date.now() - cache.fetchedAt < 3600e3;
      const status = el('p', 'rate-status');
      status.append(el('span', 'badge ' + (live ? 'live' : cache ? 'cached' : 'none'), fetching ? 'UPDATING' : live ? 'LIVE' : cache ? 'CACHED' : 'NO RATES'));
      status.append(el('span', '', cache ? 'Published ' + when(cache.publishedAt) : fetching ? 'Fetching exchange rates…' : 'Connect to the internet to download rates.'));
      const refresh = el('button', 'mini');
      refresh.innerHTML = icons.refresh;
      refresh.setAttribute('aria-label', 'Refresh rates');
      refresh.addEventListener('click', () => update(true));
      status.append(refresh);
      note.append(status);
      if (cache) note.append(el('p', '', (lastError ? 'Could not update. Using rates ' : 'Daily rates, ') + 'downloaded ' + when(cache.fetchedAt)));
      else if (lastError) note.append(el('p', 'warn', 'Could not reach the rate service.'));
      const link = el('button', 'link', 'Rates By Exchange Rate API');
      link.addEventListener('click', () => Native.openUrl('https://www.exchangerate-api.com'));
      note.append(link);
    }
  }

  function update(manual) {
    if (fetching) return;
    // The free service asks clients to poll at most hourly.
    if (cache && liveThisRun && Date.now() - cache.fetchedAt < 3600e3) {
      if (manual) toast('Rates were checked less than an hour ago');
      return;
    }
    fetching = true;
    render();
    Native.fetchRates();
  }
  Native.on('rates', (text, error) => {
    fetching = false;
    try {
      if (error) throw new Error(error);
      const data = JSON.parse(text);
      if (data.result !== 'success' || !data.rates || !(data.rates.USD > 0)) throw new Error('Unexpected response');
      cache = { rates: data.rates, publishedAt: data.time_last_update_unix * 1000, fetchedAt: Date.now() };
      store.set('rates', cache);
      lastError = null;
      liveThisRun = true;
    } catch (e) {
      lastError = e.message || 'Offline';
    }
    render();
  });

  function pickUnit(side) {
    const sheet = $('picker');
    sheet.textContent = '';
    const head = el('div', 'sheet-head');
    head.append(el('h2', '', side === 'from' ? 'Convert from' : 'Convert to'));
    sheet.append(head);
    const list = el('div', 'scroll');
    const p = pair();
    for (const u of Units.category(state.cat).units) {
      const row = el('button', 'u-row' + (u.id === p[side] ? ' on' : ''));
      row.append(el('b', '', u.symbol), el('span', '', u.name));
      row.addEventListener('click', () => {
        const other = side === 'from' ? 'to' : 'from';
        if (p[other] === u.id) p[other] = p[side];
        p[side] = u.id;
        hideSheet();
        render();
      });
      list.append(row);
    }
    sheet.append(list);
    showSheet(sheet);
  }

  function swap() {
    const p = pair();
    [p.from, p.to] = [p.to, p.from];
    const b = $('btnSwap');
    b.dataset.turn = (Number(b.dataset.turn || 0) + 180);
    b.querySelector('.ic').style.transform = 'rotate(' + b.dataset.turn + 'deg)';
    for (const c of [$('cardFrom'), $('cardTo')]) { c.classList.remove('flow'); void c.offsetWidth; c.classList.add('flow'); }
    render();
  }

  function type(k) {
    let s = state.input;
    if (k === 'C') s = '0';
    else if (k === '⌫') s = s.length > 1 && s !== '-0' ? s.slice(0, -1) : '0';
    else if (k === '±') {
      if (!Units.category(state.cat).signed) { toast('Negative values apply to temperature'); return; }
      s = s.startsWith('-') ? s.slice(1) : '-' + s;
    } else if (k === '.') { if (!s.includes('.')) s += '.'; }
    else {
      if (s.replace(/[^0-9]/g, '').length >= 15) { toast('15 digits is the limit'); return; }
      s = s === '0' ? k : s === '-0' ? '-' + k : s + k;
    }
    if (s === '' || s === '-') s = '0';
    state.input = s;
    render();
  }

  function setCategory(id) {
    state.cat = id;
    if (!Units.category(id).signed) state.input = state.input.replace(/^-/, '');
    for (const chip of $('cats').children) {
      const on = chip.dataset.id === id;
      chip.classList.toggle('on', on);
      chip.setAttribute('aria-selected', on);
      if (on) chip.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
    }
    const body = $('convCards');
    body.classList.remove('flow'); void body.offsetWidth; body.classList.add('flow');
    render();
    if (id === 'currency') update(false);
  }

  for (const c of Units.categories) {
    const chip = el('button', 'chip', c.name);
    chip.dataset.id = c.id;
    chip.setAttribute('role', 'tab');
    // Chips scroll sideways, so they act on a clean tap only.
    chip.addEventListener('click', () => { Native.haptic('key'); setCategory(c.id); });
    $('cats').append(chip);
  }
  const PAD = [['7'], ['8'], ['9'], ['⌫', 'Delete', 'op'], ['4'], ['5'], ['6'], ['C', 'Clear', 'num clear'],
    ['1'], ['2'], ['3'], ['±', 'Positive or negative', 'op'], ['.', 'Decimal point'], ['0'], ['00', 'Double zero'], ['⇅', 'Swap units', 'eq']];
  for (const [label, aria, cls = 'num'] of PAD) {
    const action = label === '⇅' ? swap : label === '00' ? () => { type('0'); type('0'); } : () => type(label);
    const b = key(label, action, cls, aria);
    if (label === '⌫') b.querySelector('.face').innerHTML = icons.backspace;
    if (label === '⇅') b.querySelector('.face').innerHTML = icons.swap;
    $('convPad').append(b);
  }
  $('btnSwap').innerHTML = icons.swap;
  Liquid.bind($('btnSwap'), swap, { onRelease: true });
  Liquid.bind($('unitFrom'), () => pickUnit('from'), { onRelease: true });
  Liquid.bind($('unitTo'), () => pickUnit('to'), { onRelease: true });
  $('valTo').addEventListener('click', () => {
    const t = $('valTo').textContent;
    if (t !== '—') { Native.copy(t.replace(/,/g, '').replace(/−/g, '-')); toast('Result copied'); }
  });

  NeonApp.onMode('convert', () => setCategory(state.cat));
})();
