import test from 'node:test'; import assert from 'node:assert/strict'; import { yearReview, years } from '../js/year.js';
const now = new Date(2026, 11, 22, 16);
const f = (date, km, tl, price, station, x = {}) => ({ id: date, date: date + 'T10:00', km, tl, lt: tl / price, price, station, full: true, fuel: 'benzin', ...x });
const list = [f('2025-01-10', 1000, 1000, 40, 'Shell'), f('2025-12-31', 9000, 500, 50, 'Shell'), f('2026-01-05', 9500, 1000, 50, 'opet'), f('2026-06-10', 14000, 3000, 60, 'Opet '), f('2026-06-20', 15000, 1000, 60, 'BP'), f('2026-12-01', 19000, 2000, 75, 'Opet'), { id: 'g', cat: 'kasko', tl: 9000, date: '2026-03-01T10:00' }];
test('yıl özeti', () => {
  const r = yearReview(list, 2026, now);
  assert.equal(r.tl, 7000); assert.equal(r.count, 4); assert.deepEqual(r.top, { month: 5, tl: 4000 }); assert.equal(r.station.n, 3); assert.equal(r.station.name, 'Opet'); assert.equal(r.other, 9000);
  assert.deepEqual(r.price, { from: 50, to: 75, pct: 50 }); assert.ok(r.km > 9900 && r.km < 10000, r.km); assert.equal(r.open, true);
  assert.deepEqual(r.prev, { tl: 1000, pct: 600 }, 'geçen yıl 22 Aralık’a kadar: 31 Aralık dolumu sayılmaz');
});
test('biten yıl tam yılla karşılaştırılır; eksik geçmişte karşılaştırma yok', () => { assert.equal(yearReview(list, 2026, new Date(2027, 0, 5)).prev.tl, 1500); assert.equal(yearReview(list, 2025, now).prev, null); });
test('kayıtsız yıl ve tek kayıt', () => { assert.equal(yearReview(list, 2024, now), null); const r = yearReview([f('2026-05-01', null, 500, 50, '')], 2026, now); assert.equal(r.station, null); assert.equal(r.km, 0); assert.equal(r.l100, null); });
test('yıllar', () => assert.deepEqual(years(list), [2025, 2026]));
