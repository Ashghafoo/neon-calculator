/* Interface icons. Key lettering is set in Fredoka. */
(function (root) {
  'use strict';
  const icon = (body, cls) => '<svg class="ic ' + (cls || '') + '" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' + body + '</svg>';
  const icons = {
    // Redrawn from the supplied reference screen.
    history: icon('<path d="M5.2 7.2A8.6 8.6 0 1 1 3.5 13.4"/><path d="M4.3 3.9l.8 3.5 3.5-.5"/><path d="M11.6 7.8l.5 4.6 2.6 2.9"/>'),
    calculator: icon('<rect x="4.5" y="2.5" width="15" height="19" rx="3.6" fill="currentColor" fill-opacity=".34" stroke-opacity=".75" stroke-width="1"/><path d="M8.4 6.6h7.2" stroke-width="2.6"/><path d="M8.2 11.2h.01M12 11.2h.01M15.8 11.2h.01M8.2 14.5h.01M12 14.5h.01M8.2 17.8h.01M12 17.8h.01" stroke-width="2.3"/><path d="M15.8 14.5v3.3" stroke-width="2.3"/>'),
    scientific: icon('<path d="M2.500 13h2.800l2.700 7 4-16h9.500"/><path d="M13.500 10.500l6 8M19.500 10.500l-6 8"/>'),
    backspace: icon('<path d="M9 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6-7z"/><path d="M11.5 9.5l5 5M16.5 9.5l-5 5"/>'),
    chevron: icon('<path d="M6 15l6-6 6 6"/>', 'chev'),
    down: icon('<path d="M7 10l5 5 5-5"/>'),
    swap: icon('<path d="M8 4v15M8 4L4.5 7.5M8 4l3.5 3.5M16 20V5M16 20l-3.5-3.5M16 20l3.5-3.5"/>'),
    ruler: icon('<path d="M3 17L17 3l4 4L7 21zM7.5 12.5l2 2M10.5 9.5l2 2M13.5 6.5l2 2"/>'),
    pen: icon('<path d="M4 20l1-4.5L16 4.5a2.1 2.1 0 0 1 3 3L8 18.500zM14 6.500l3 3"/>'),
    eraser: icon('<path d="M8.500 20L3.500 15a1.500 1.500 0 0 1 0-2.100L13 3.500a1.500 1.500 0 0 1 2.100 0l5.400 5.400a1.500 1.500 0 0 1 0 2.100L11.500 20zM8 8.500l7.500 7.500M8.500 20H21"/>'),
    undo: icon('<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>'),
    redo: icon('<path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>'),
    trash: icon('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>'),
    copy: icon('<rect x="8" y="8" width="12" height="12" rx="2.500"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>'),
    close: icon('<path d="M6 6l12 12M18 6L6 18"/>'),
    refresh: icon('<path d="M20 11a8 8 0 1 0-.8 4.500M20 4v7h-7"/>'),
  };

  root.NeonGlyphs = { icons };
})(window);
