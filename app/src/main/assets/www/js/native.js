/* Single doorway to Android. In a desktop browser the device-only features report
 * themselves as unavailable; nothing is simulated. */
(function (root) {
  'use strict';
  const A = root.NeonAndroid;
  const listeners = {};
  const Native = {
    isAndroid: !!A,
    on(name, fn) { (listeners[name] = listeners[name] || []).push(fn); },
    emit(name, ...args) { (listeners[name] || []).forEach((fn) => fn(...args)); },
    systemInfo() {
      if (A) try { return JSON.parse(A.systemInfo()); } catch (e) { /* fall through */ }
      return { dark: matchMedia('(prefers-color-scheme: dark)').matches, tinted: false, palette: null, insets: null };
    },
    copy(text) {
      if (A) A.copy(String(text));
      else if (navigator.clipboard) navigator.clipboard.writeText(String(text)).catch(() => {});
    },
    haptic(kind) { if (A) A.haptic(kind || 'key'); },
    setBars(dark) { if (A) A.setBars(!!dark); },
    openUrl(url) { if (A) A.openUrl(url); else window.open(url, '_blank', 'noopener'); },
    leave() { if (A) A.leave(); },
    // Predictive back: the page reports whether it has something to go back to, and the
    // phone drives the animation through Native.back (start, progress, cancel, commit).
    canGoBack(can) { if (A && A.canGoBack) A.canGoBack(!!can); },
    back: {
      start(edge) { if (root.neonBackStart) root.neonBackStart(edge); },
      progress(p) { if (root.neonBackProgress) root.neonBackProgress(p); },
      cancel() { if (root.neonBackCancel) root.neonBackCancel(); },
      commit() { if (root.neonBackCommit) root.neonBackCommit(); },
    },
    fetchRates() {
      if (A) return A.fetchRates();
      fetch('https://open.er-api.com/v6/latest/USD').then((r) => r.text())
        .then((t) => Native.emit('rates', t, null), (e) => Native.emit('rates', null, String(e.message)));
    },
    hasInk: !!A,
    inkPrepare() { if (A) A.inkPrepare(); else Native.emit('inkStatus', 'unsupported'); },
    recognize(id, json, w, h, before) { A.recognize(id, json, w, h, before); },
  };
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (!A) Native.emit('system', Native.systemInfo()); });
  root.NeonNative = Native;
})(window);
