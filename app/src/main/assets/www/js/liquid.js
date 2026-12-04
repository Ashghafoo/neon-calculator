/* Liquid-glass touch physics: press-in, elastic pull toward the finger, jelly release.
 * One shared animation frame drives only the buttons that are moving. */
(function (root) {
  'use strict';
  const active = new Set();
  const state = new WeakMap();
  let running = false, last = 0;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  function get(el) {
    let s = state.get(el);
    if (!s) {
      s = { p: 0, pv: 0, pt: 0, x: 0, xv: 0, xt: 0, y: 0, yv: 0, yt: 0, j: 0, jv: 0, down: null };
      state.set(el, s);
    }
    return s;
  }
  function spring(s, k, v, t, stiffness, damping, dt) {
    s[v] += (-stiffness * (s[k] - s[t]) - damping * s[v]) * dt;
    s[k] += s[v] * dt;
  }
  function frame(now) {
    const dt = Math.min(0.032, (now - last) / 1000 || 0.016);
    last = now;
    for (const el of active) {
      const s = get(el), held = s.down !== null;
      for (let i = 0; i < 2; i++) {
        const h = dt / 2;
        spring(s, 'p', 'pv', 'pt', held ? 900 : 420, held ? 46 : 17, h);
        spring(s, 'x', 'xv', 'xt', 480, held ? 30 : 13, h);
        spring(s, 'y', 'yv', 'yt', 480, held ? 30 : 13, h);
        s.jv += (-520 * s.j - 12 * s.jv) * h;
        s.j += s.jv * h;
      }
      const dist = Math.hypot(s.x, s.y);
      const stretch = Math.min(0.16, dist / 70);
      const angle = Math.atan2(s.y, s.x);
      const scale = 1 - 0.085 * s.p;
      el.style.transform =
        'translate3d(' + s.x.toFixed(2) + 'px,' + s.y.toFixed(2) + 'px,0) ' +
        'rotate(' + angle.toFixed(3) + 'rad) scale(' + (1 + stretch) + ',' + (1 - stretch * 0.55) + ') rotate(' + (-angle).toFixed(3) + 'rad) ' +
        'scale(' + (scale * (1 + s.j)).toFixed(4) + ',' + (scale * (1 - s.j)).toFixed(4) + ')';
      el.style.setProperty('--press', Math.max(0, s.p).toFixed(3));
      const still = !held && Math.abs(s.p) + Math.abs(s.x) / 10 + Math.abs(s.y) / 10 + Math.abs(s.j) < 0.004 &&
        Math.abs(s.pv) + Math.abs(s.jv) + (Math.abs(s.xv) + Math.abs(s.yv)) / 10 < 0.05;
      if (still) {
        el.style.transform = '';
        el.style.removeProperty('--press');
        active.delete(el);
      }
    }
    if (active.size) requestAnimationFrame(frame);
    else running = false;
  }
  function wake(el) {
    active.add(el);
    if (!running) { running = true; last = performance.now(); requestAnimationFrame(frame); }
  }

  function point(el, e) {
    const r = el.getBoundingClientRect();
    return { r, x: e.clientX - r.left, y: e.clientY - r.top };
  }
  function ripple(el, x, y) {
    const layer = el.querySelector(':scope > .fx');
    if (!layer) return;
    const d = document.createElement('i');
    d.style.left = x + 'px';
    d.style.top = y + 'px';
    layer.appendChild(d);
    d.addEventListener('animationend', () => d.remove());
  }

  /** Make `el` behave like liquid. `onPress` runs on touch-down for keypad speed,
   *  or on release when `onRelease` is set (menus, lists). */
  function bind(el, handler, opts) {
    const onRelease = opts && opts.onRelease;
    el.classList.add('lq');
    if (!el.querySelector(':scope > .fx')) el.insertAdjacentHTML('afterbegin', '<span class="fx"></span>');

    el.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      const s = get(el), p = point(el, e);
      s.down = e.pointerId;
      s.sx = e.clientX; s.sy = e.clientY;
      s.pt = 1;
      el.style.setProperty('--mx', p.x + 'px');
      el.style.setProperty('--my', p.y + 'px');
      el.classList.add('held');
      try { el.setPointerCapture(e.pointerId); } catch (_) { /* synthetic event */ }
      if (!reduced.matches) { ripple(el, p.x, p.y); wake(el); }
      if (!onRelease) { NeonNative.haptic('key'); handler(e); }
    });
    el.addEventListener('pointermove', (e) => {
      const s = get(el);
      if (s.down !== e.pointerId) return;
      const p = point(el, e);
      el.style.setProperty('--mx', p.x + 'px');
      el.style.setProperty('--my', p.y + 'px');
      // Rubber band: follows the finger less the further it is pulled.
      const dx = e.clientX - s.sx, dy = e.clientY - s.sy, d = Math.hypot(dx, dy);
      const pull = d ? 11 * (1 - Math.exp(-d / 42)) / d : 0;
      s.xt = dx * pull; s.yt = dy * pull;
      if (!reduced.matches) wake(el);
    });
    const end = (e, cancelled) => {
      const s = get(el);
      if (s.down !== e.pointerId) return;
      s.down = null; s.pt = 0; s.xt = 0; s.yt = 0;
      s.jv += 1.5;
      el.classList.remove('held');
      if (!reduced.matches) wake(el);
      if (onRelease && !cancelled && Math.hypot(e.clientX - s.sx, e.clientY - s.sy) < 24) {
        NeonNative.haptic('key');
        handler(e);
      }
    };
    el.addEventListener('pointerup', (e) => end(e, false));
    el.addEventListener('pointercancel', (e) => end(e, true));
    // Keyboard and screen readers arrive as a click with no pointer detail.
    el.addEventListener('click', (e) => { if (e.detail === 0) handler(e); });
    return el;
  }

  /** Animate a number with a spring; used for the scientific drawer. */
  function springValue(from, onUpdate) {
    let x = from, v = 0, target = from, busy = false, t0 = 0;
    function tick(now) {
      const dt = Math.min(0.032, (now - t0) / 1000);
      t0 = now;
      for (let i = 0; i < 4; i++) { v += (-300 * (x - target) - 30 * v) * dt / 4; x += v * dt / 4; }
      if (Math.abs(x - target) < 0.001 && Math.abs(v) < 0.01) { x = target; v = 0; busy = false; }
      onUpdate(x);
      if (busy) requestAnimationFrame(tick);
    }
    return {
      to(t) {
        target = t;
        if (reduced.matches) { x = t; v = 0; onUpdate(x); return; }
        if (!busy) { busy = true; t0 = performance.now(); requestAnimationFrame(tick); }
      },
      set(t) { x = target = t; v = 0; onUpdate(x); },
    };
  }

  root.NeonLiquid = { bind, springValue };
})(window);
