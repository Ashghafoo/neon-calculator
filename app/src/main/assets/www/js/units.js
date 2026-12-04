/* Unit tables. factor = size of one unit in the category's base unit. */
(function (root) {
  'use strict';
  const u = (id, name, symbol, factor) => ({ id, name, symbol, factor });

  const length = {
    mm: u('mm', 'Millimeters', 'mm', 0.001), cm: u('cm', 'Centimeters', 'cm', 0.01),
    m: u('m', 'Meters', 'm', 1), km: u('km', 'Kilometers', 'km', 1000),
    in: u('in', 'Inches', 'in', 0.0254), ft: u('ft', 'Feet', 'ft', 0.3048),
    yd: u('yd', 'Yards', 'yd', 0.9144), mi: u('mi', 'Miles', 'mi', 1609.344),
  };

  const categories = [
    { id: 'length', name: 'Length', from: 'm', to: 'ft', units: ['mm', 'cm', 'm', 'km', 'in', 'ft', 'yd', 'mi'].map((k) => length[k]) },
    { id: 'weight', name: 'Weight', from: 'kg', to: 'lb', units: [
      u('mg', 'Milligrams', 'mg', 1e-6), u('g', 'Grams', 'g', 0.001), u('kg', 'Kilograms', 'kg', 1),
      u('t', 'Metric tonnes', 't', 1000), u('oz', 'Ounces', 'oz', 0.028349523125), u('lb', 'Pounds', 'lb', 0.45359237)] },
    { id: 'height', name: 'Height', from: 'cm', to: 'ft', units: ['cm', 'm', 'ft', 'in'].map((k) => length[k]) },
    { id: 'temperature', name: 'Temperature', from: 'C', to: 'F', signed: true, units: [
      u('C', 'Celsius', '°C'), u('F', 'Fahrenheit', '°F'), u('K', 'Kelvin', 'K')] },
    { id: 'area', name: 'Area', from: 'm2', to: 'ft2', units: [
      u('m2', 'Square meters', 'm²', 1), u('km2', 'Square kilometers', 'km²', 1e6),
      u('ft2', 'Square feet', 'ft²', 0.09290304), u('ac', 'Acres', 'ac', 4046.8564224), u('ha', 'Hectares', 'ha', 10000)] },
    { id: 'volume', name: 'Volume', from: 'L', to: 'gal', units: [
      u('mL', 'Milliliters', 'mL', 0.001), u('L', 'Liters', 'L', 1), u('m3', 'Cubic meters', 'm³', 1000),
      u('gal', 'Gallons (US)', 'gal', 3.785411784), u('galuk', 'Gallons (UK)', 'gal UK', 4.54609)] },
    { id: 'time', name: 'Time', from: 'h', to: 'min', units: [
      u('s', 'Seconds', 's', 1), u('min', 'Minutes', 'min', 60), u('h', 'Hours', 'h', 3600), u('d', 'Days', 'd', 86400)] },
    { id: 'speed', name: 'Speed', from: 'kmh', to: 'mph', units: [
      u('kmh', 'Kilometers per hour', 'km/h', 1 / 3.6), u('mph', 'Miles per hour', 'mph', 0.44704), u('ms', 'Meters per second', 'm/s', 1)] },
    { id: 'currency', name: 'Currency', from: 'EUR', to: 'MAD', units: [
      ['MAD', 'Moroccan dirham'], ['EUR', 'Euro'], ['USD', 'US dollar'], ['GBP', 'British pound'],
      ['CHF', 'Swiss franc'], ['CAD', 'Canadian dollar'], ['AUD', 'Australian dollar'], ['NZD', 'New Zealand dollar'],
      ['JPY', 'Japanese yen'], ['CNY', 'Chinese yuan'], ['HKD', 'Hong Kong dollar'], ['SGD', 'Singapore dollar'],
      ['INR', 'Indian rupee'], ['AED', 'UAE dirham'], ['SAR', 'Saudi riyal'], ['QAR', 'Qatari riyal'],
      ['KWD', 'Kuwaiti dinar'], ['EGP', 'Egyptian pound'], ['TND', 'Tunisian dinar'], ['DZD', 'Algerian dinar'],
      ['TRY', 'Turkish lira'], ['SEK', 'Swedish krona'], ['NOK', 'Norwegian krone'], ['DKK', 'Danish krone'],
      ['PLN', 'Polish złoty'], ['BRL', 'Brazilian real'], ['MXN', 'Mexican peso'], ['ZAR', 'South African rand'],
      ['KRW', 'South Korean won']].map(([c, n]) => u(c, n, c)) },
  ];

  const category = (id) => categories.find((c) => c.id === id);

  const toKelvin = { C: (v) => v + 273.15, F: (v) => (v - 32) * 5 / 9 + 273.15, K: (v) => v };
  const fromKelvin = { C: (k) => k - 273.15, F: (k) => (k - 273.15) * 9 / 5 + 32, K: (k) => k };

  /** rates: units of currency per 1 of the provider's base. Returns null if not convertible. */
  function convert(catId, value, from, to, rates) {
    const cat = category(catId);
    if (!cat || !Number.isFinite(value)) return null;
    if (catId === 'temperature') {
      const k = toKelvin[from](value);
      if (k < -1e-9) return null; // below absolute zero
      const r = fromKelvin[to](k);
      return Math.abs(r) < 1e-10 ? 0 : r;
    }
    if (catId === 'currency') {
      if (!rates || !(rates[from] > 0) || !(rates[to] > 0)) return null;
      return value / rates[from] * rates[to];
    }
    const a = cat.units.find((x) => x.id === from), b = cat.units.find((x) => x.id === to);
    return a && b ? value * a.factor / b.factor : null;
  }

  /** 175 cm → "5′ 8.9″" */
  function feetInches(value, from) {
    const metres = value * length[from].factor;
    const total = Math.round(Math.abs(metres) / 0.0254 * 10) / 10;
    const ft = Math.floor(total / 12);
    return (metres < 0 ? '−' : '') + ft + '′ ' + +(total - ft * 12).toFixed(1) + '″';
  }

  const api = { categories, category, convert, feetInches };
  root.NeonUnits = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
