/* Layout analysis with synthetic strokes. The recogniser is a stand-in that knows which
 * stroke is which glyph, so these tests cover structure only, not handwriting accuracy. */
const test = require('node:test');
const assert = require('node:assert');
const Ink = require('../app/src/main/assets/www/js/inklayout.js');

const line = (x0, y0, x1, y1, n = 10) => Array.from({ length: n }, (_, i) =>
  [x0 + (x1 - x0) * i / (n - 1), y0 + (y1 - y0) * i / (n - 1), i]);
const glyph = (ch, x, y, h = 60, w = h * 0.5) => ({ ch, pts: [...line(x, y, x + w, y), ...line(x + w, y, x, y + h)] });
const bar = (x, y, w, ch = '-') => ({ ch, pts: line(x, y, x + w, y + 1) });
const recognize = async (strokes) => [strokes.slice().sort((a, b) => a.pts[0][0] - b.pts[0][0]).map((s) => s.ch).join('')];
const solve = (s) => Ink.solve(s, recognize, { angle: 'deg' });

test('linear expression', async () => {
  const r = await solve([glyph('1', 0, 0), glyph('2', 40, 0), glyph('x', 90, 15, 35, 30), glyph('1', 140, 0), glyph('5', 180, 0)]);
  assert.equal(r.expr, '12×15');
  assert.equal(r.result, '180');
});

test('fraction', async () => {
  const r = await solve([glyph('3', 20, 0), bar(0, 80, 80), glyph('4', 20, 100)]);
  assert.equal(r.expr, '((3)÷(4))');
  assert.equal(r.result, '0.75');
});

test('fraction followed by addition', async () => {
  const plus = [{ ch: '+', pts: line(100, 80, 135, 80) }, { ch: '', pts: line(117, 62, 117, 98) }];
  const r = await solve([glyph('1', 20, 0), bar(0, 80, 80), glyph('2', 20, 100), ...plus, glyph('1', 160, 50)]);
  assert.equal(r.result, '1.5');
});

test('power', async () => {
  const r = await solve([glyph('5', 0, 40, 60), glyph('2', 36, 20, 30)]);
  assert.equal(r.expr, '5^(2)');
  assert.equal(r.result, '25');
});

test('square root', async () => {
  const root = { ch: '√', pts: [...line(0, 60, 10, 55), ...line(10, 55, 22, 90), ...line(22, 90, 40, 0), ...line(40, 0, 140, 0, 20)] };
  const r = await solve([root, glyph('8', 55, 20), glyph('1', 95, 20)]);
  assert.equal(r.expr, '√(81)');
  assert.equal(r.result, '9');
});

test('minus is not a fraction, trailing equals is ignored', async () => {
  const r = await solve([glyph('9', 0, 0), bar(45, 30, 30), glyph('4', 90, 0), bar(135, 22, 30), bar(135, 40, 30)]);
  assert.equal(r.expr, '9−4');
  assert.equal(r.result, '5');
});

test('separate lines stay separate', () => {
  const groups = Ink.groupExpressions([glyph('1', 0, 0), glyph('2', 40, 0), glyph('3', 0, 220), glyph('4', 40, 220)]);
  assert.equal(groups.length, 2);
});

test('a fraction stays in one group', () => {
  assert.equal(Ink.groupExpressions([glyph('3', 20, 0), bar(0, 80, 80), glyph('4', 20, 100)]).length, 1);
});

test('operators are read from their shape', async () => {
  const plus = [{ ch: '', pts: line(50, 30, 90, 30) }, { ch: '', pts: line(70, 10, 70, 50) }];
  const times = [{ ch: '', pts: line(50, 15, 80, 45) }, { ch: '', pts: line(80, 15, 50, 45) }];
  const divide = [{ ch: '', pts: line(50, 30, 90, 30) }, { ch: '', pts: line(70, 12, 71, 13) }, { ch: '', pts: line(70, 47, 71, 48) }];
  for (const [strokes, want] of [[plus, '8+2'], [times, '8×2'], [divide, '8÷2']]) {
    const r = await solve([glyph('8', 0, 0), ...strokes, glyph('2', 110, 0)]);
    assert.equal(r.expr, want);
  }
});

test('unreadable ink never invents an answer', async () => {
  const r = await Ink.solve([glyph('?', 0, 0), glyph('?', 40, 0)], async () => [], {});
  assert.equal(r.ok, false);
  assert.equal(r.expr, null);
});

test('normalise recogniser text', () => {
  assert.equal(Ink.normalise('12 x 15 ='), '12×15');
  assert.equal(Ink.normalise('1O-l'), '10−1');
  assert.equal(Ink.normalise('sin(30)'), 'sin(30)');
  assert.equal(Ink.pick(['hello', '7+1']), '7+1');
  assert.equal(Ink.pick(['hmm']), null);
});
