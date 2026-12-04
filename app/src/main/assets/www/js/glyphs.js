/* Neon numerals and operator marks: our own rounded stroke set, drawn on a 100×100 grid. */
(function (root) {
  'use strict';
  const G = {
    '0': 'M50 22C37 22 31 34 31 50S37 78 50 78S69 66 69 50S63 22 50 22Z',
    '1': 'M38 34Q49 31 53 23V78',
    '2': 'M33 37C34 27 41 22 51 22C61 22 67 28 67 37C67 45 62 50 52 59L33 77H68',
    '3': 'M34 28C39 23 45 22 51 22C60 22 66 27 66 35C66 43 59 49 48 49C60 49 68 54 68 64C68 73 60 78 50 78C43 78 37 76 33 71',
    '4': 'M58 23L30 61H72M59 44V78',
    '5': 'M65 23H38L35 49C39 46 44 44 50 44C61 44 68 51 68 61C68 71 60 78 49 78C42 78 37 76 33 72',
    '6': 'M62 23C46 27 33 43 33 60C33 71 40 78 50 78S68 71 68 61S61 45 51 45C42 45 35 51 33 58',
    '7': 'M32 23H68L45 78',
    '8': 'M50 22C40 22 35 28 35 35S41 49 50 49S65 42 65 35S60 22 50 22ZM50 49C39 49 32 55 32 63.5S40 78 50 78S68 72 68 63.5S61 49 50 49Z',
    '9': 'M38 77C54 73 67 57 67 40C67 29 60 22 50 22S32 29 32 39S39 55 49 55C58 55 65 49 67 42',
    '.': 'M50 71h.01',
    '+': 'M50 28V72M28 50H72',
    '−': 'M30 50H70',
    '×': 'M33 33L67 67M67 33L33 67',
    '÷': 'M29 50H71M50 28h.01M50 72h.01',
    '=': 'M31 39H69M31 61H69',
    '%': 'M68 24L32 76M33 26a8 8 0 1 0 .01 0M67 58a8 8 0 1 0 .01 0',
    '()': 'M36 22Q18 50 36 78M64 22Q82 50 64 78',
    'C': 'M68 31C63 25 57 22 50 22C35 22 27 34 27 50S35 78 50 78C57 78 63 75 68 69',
    '±': 'M11 51H31M21 41V61M56 28L40 74M65 55H89',
  };
  const WEIGHT = { C: 17, '.': 17, '÷': 13, '%': 10.5, '()': 11, '±': 10, '+': 14, '−': 14, '×': 13.5, '=': 13 };

  function svg(ch) {
    if (!G[ch]) return null;
    return '<svg class="gl" viewBox="0 0 100 100" aria-hidden="true"><path d="' + G[ch] +
      '" fill="none" stroke="currentColor" stroke-width="' + (WEIGHT[ch] || 12.5) +
      '" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }

  const icon = (body, cls) => '<svg class="ic ' + (cls || '') + '" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' + body + '</svg>';
  const icons = {
    // Redrawn from the supplied reference screen.
    history: icon('<path d="M5.2 7.2A8.6 8.6 0 1 1 3.5 13.4"/><path d="M4.3 3.9l.8 3.5 3.5-.5"/><path d="M11.6 7.8l.5 4.6 2.6 2.9"/>'),
    calculator: icon('<rect x="4.5" y="2.5" width="15" height="19" rx="3.6" fill="currentColor" fill-opacity=".34" stroke-opacity=".75" stroke-width="1"/><path d="M8.4 6.6h7.2" stroke-width="2.6"/><path d="M8.2 11.2h.01M12 11.2h.01M15.8 11.2h.01M8.2 14.5h.01M12 14.5h.01M8.2 17.8h.01M12 17.8h.01" stroke-width="2.3"/><path d="M15.8 14.5v3.3" stroke-width="2.3"/>'),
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

  root.NeonGlyphs = { svg, icons };
})(window);
