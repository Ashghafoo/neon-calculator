const test = require('node:test');
const assert = require('node:assert');
const path = '../app/src/main/assets/www/js/';
const Engine = require(path + 'engine.js');
const Editor = require(path + 'editor.js');
const Units = require(path + 'units.js');

const val = (e, angle) => {
  const r = Engine.compute(e, { angle });
  return r.ok ? r.text : 'ERR ' + r.error;
};

test('precedence, brackets, negatives', () => {
  assert.equal(val('2+3×4'), '14');
  assert.equal(val('(2+3)×4'), '20');
  assert.equal(val('10÷4'), '2.5');
  assert.equal(val('−5+2'), '-3');
  assert.equal(val('5×−2'), '-10');
  assert.equal(val('−2^2'), '-4');
  assert.equal(val('(−2)^2'), '4');
  assert.equal(val('2^3^2'), '512');
  assert.equal(val('2(3+1)'), '8');
  assert.equal(val('2×(3+4'), '14');
});

test('precision', () => {
  assert.equal(val('0.1+0.2'), '0.3');
  assert.equal(val('1÷3×3'), '1');
  assert.equal(val('1.1×1.1'), '1.21');
  assert.equal(val('999999999999999+1'), '1E+15');
  assert.equal(val('1÷3'), '0.333333333333333');
  assert.equal(val('2÷3'), '0.666666666666667');
  assert.equal(val('√(2)×√(2)'), '2');
  assert.equal(val('1E−12×2'), '2E-12');
  assert.match(val('100!'), /^9\.332621544394\d*E\+157$/);
});

test('percentages', () => {
  assert.equal(val('50%'), '0.5');
  assert.equal(val('200+10%'), '220');
  assert.equal(val('200−10%'), '180');
  assert.equal(val('200×10%'), '20');
  assert.equal(val('50÷10%'), '500');
});

test('scientific', () => {
  assert.equal(val('sin(30)', 'deg'), '0.5');
  assert.equal(val('sin(180)', 'deg'), '0');
  assert.equal(val('cos(60)', 'deg'), '0.5');
  assert.equal(val('tan(45)', 'deg'), '1');
  assert.equal(val('sin(π÷2)', 'rad'), '1');
  assert.equal(val('sin(π)', 'rad'), '0');
  assert.equal(val('asin(0.5)', 'deg'), '30');
  assert.equal(val('acos(0)', 'deg'), '90');
  assert.equal(val('atan(1)', 'deg'), '45');
  assert.equal(val('log(1000)'), '3');
  assert.equal(val('ln(e)'), '1');
  assert.equal(val('√9+∛27'), '6');
  assert.equal(val('3ˣ√8'), '2');
  assert.equal(val('5!'), '120');
  assert.equal(val('abs(−7)'), '7');
  assert.equal(val('2E3+1'), '2001');
  assert.equal(val('2π'), '6.2831853071796');
  assert.equal(val('(−8)^(1÷3)'), '-2');
});

test('errors', () => {
  for (const e of ['1÷0', '√(−1)', 'ln(0)', 'asin(2)', '(−1)!', '2.5!', '2++', '', ')', '10^10000', '9^9^9']) {
    assert.match(val(e), /^ERR /, e);
  }
  assert.match(val('tan(90)', 'deg'), /^ERR /);
});

test('pretty', () => {
  assert.equal(Engine.pretty('-1234567.891'), '−1,234,567.891');
  assert.equal(Engine.pretty('1.5E+1234'), '1.5E+1234');
});

const type = (keys, state = Editor.create()) => {
  let last;
  for (const k of keys.split(' ')) { last = Editor.press(state, k, { angle: 'deg' }); state = last.state; }
  return Object.assign(last, { text: state.tokens.join('') });
};

test('editor: equals, repeat, continue', () => {
  let r = type('2 + 3 =');
  assert.equal(r.text, '5');
  assert.deepEqual([r.committed.expr, r.committed.result], ['2+3', '5']);
  assert.equal(type('=', r.state).text, '8');
  assert.equal(type('× 2 =', r.state).text, '10');
  assert.equal(type('7', r.state).text, '7');
  assert.equal(type('2 − 5 = × 2 =').text, '(−6)');
});

test('editor: smart input', () => {
  assert.equal(type('( ) 2 + 3 () × 2'.replace('( )', '()')).text, '(2+3)×2');
  assert.equal(type('5 + × 2').text, '5×2');
  assert.equal(type('5 × − 2').text, '5×−2');
  assert.equal(type('0 0 7').text, '7');
  assert.equal(type('. 5 . 5').text, '0.55');
  assert.equal(type('9 ±').text, '(−9');
  assert.equal(type('9 ± ±').text, '9');
  assert.equal(type('2 + 9 ±').text, '2+(−9');
  assert.equal(type('2 + 9 ± =').committed.result, '-7');
  assert.equal(type('sin( 3 0 =').committed.expr, 'sin(30)');
  assert.equal(type('4 x² =').committed.result, '16');
  assert.equal(type('4 1/x =').committed.result, '0.25');
  assert.equal(type('9 = √(').text, '√(9)');
  assert.equal(type('2 EE − 3 =').committed.result, '0.002');
  assert.equal(type('5 ⌫').text, '');
  assert.ok(type('1 ÷ 0 =').error);
  assert.equal(type('1 ÷ 0 =').text, '1÷0');
  assert.equal(Editor.preview(type('2 + 3 +').state, {}), '5');
});

test('editor: deleting removes one character, also from a result', () => {
  assert.equal(type('1 2 3 ⌫').text, '12');
  assert.equal(type('1 2 × 1 5 = ⌫').text, '18');
  assert.equal(type('5 = ⌫').text, '');
  assert.equal(type('1 − 2 6 = ⌫').text, '(−2)');
  assert.equal(type('1 − 6 = ⌫').text, '');
  assert.equal(type('1 8 0 = ⌫ + 2 =').committed.result, '20');
});

test('units', () => {
  const c = (...a) => Number(Units.convert(...a).toPrecision(10));
  assert.equal(c('length', 1, 'mi', 'km'), 1.609344);
  assert.equal(c('length', 12, 'in', 'ft'), 1);
  assert.equal(c('weight', 1, 'lb', 'oz'), 16);
  assert.equal(c('temperature', 100, 'C', 'F'), 212);
  assert.equal(c('temperature', -40, 'F', 'C'), -40);
  assert.equal(c('temperature', 0, 'C', 'K'), 273.15);
  assert.equal(Units.convert('temperature', -1, 'K', 'C'), null);
  assert.equal(c('area', 1, 'ha', 'm2'), 10000);
  assert.equal(c('volume', 1, 'm3', 'L'), 1000);
  assert.equal(c('time', 2, 'd', 'h'), 48);
  assert.equal(c('speed', 36, 'kmh', 'ms'), 10);
  assert.equal(c('currency', 10, 'EUR', 'MAD', { USD: 1, EUR: 0.5, MAD: 10 }), 200);
  assert.equal(Units.convert('currency', 10, 'EUR', 'MAD', null), null);
  assert.equal(Units.feetInches(175, 'cm'), '5′ 8.9″');
});
