import test from 'node:test'; import assert from 'node:assert/strict';
import * as L from '../js/logic.js'; import { parseReceipt } from '../js/receipt.js';
const e = (id, date, km, lt, full = true, tl = lt * 70) => ({ id, vid: 'a', date, km, lt, tl, price: 70, full });
const now = new Date(2026, 11, 22, 16);

test('Türkçe sayı okuma', () => {
  assert.equal(L.parseNum('2.000,50'), 2000.5); assert.equal(L.parseNum('2000.5'), 2000.5); assert.equal(L.parseNum('1,5'), 1.5);
  assert.equal(L.parseNum('84.250', false), 84250); assert.equal(L.parseNum(''), null);
});
test('depo-dolu yöntemi: ilk dolum hariç, ara kısmi dolum dahil', () => {
  const s = L.segments([e(1, '2026-12-01T10:00', 1000, 40), e(2, '2026-12-05T10:00', 1300, 15, false), e(3, '2026-12-10T10:00', 1700, 34)]);
  assert.equal(s.approx, false); assert.equal(s.segs.length, 1); assert.equal(s.segs[0].km, 700); assert.ok(Math.abs(L.rate(s.segs).l100 - 7) < 1e-9);
});
test('dolu işareti yoksa yaklaşık', () => {
  const s = L.segments([e(1, '2026-12-01T10:00', 1000, 40, false), e(2, '2026-12-05T10:00', 1500, 35, false)]);
  assert.ok(s.approx); assert.ok(Math.abs(L.rate(s.segs).l100 - 7) < 1e-9);
});
test('dönem toplamları ve km ara değeri', () => {
  const list = [e(1, '2026-11-21T00:00', 1000, 10), e(2, '2026-12-11T00:00', 2000, 50)], b = L.buckets('ay', list, now);
  assert.equal(b.length, 12); assert.equal(b[11].tl, 3500); assert.equal(b[10].tl, 700); assert.equal(Math.round(b[10].km), 500); assert.equal(Math.round(b[11].km), 500);
});
test('hafta pazartesi başlar', () => assert.equal(L.start('hafta', new Date(2026, 11, 27)).getDate(), 21));
test('kayıt yokken çökmez', () => { assert.equal(L.buckets('hafta', [], now).at(-1).tl, 0); assert.equal(L.odoAt([], 5), null); });
test('km tutarlılığı', () => {
  const list = [e(1, '2026-12-01T10:00', 1000, 40), e(2, '2026-12-10T10:00', 1700, 34)];
  assert.match(L.kmProblem(list, e(3, '2026-12-12T10:00', 1600, 5)), /düşük/); assert.match(L.kmProblem(list, e(3, '2026-12-05T10:00', 1800, 5)), /yüksek/);
  assert.equal(L.kmProblem(list, e(3, '2026-12-05T10:00', 1400, 5)), null);
});
test('CSV formül enjeksiyonu ve tırnak', () => assert.match(L.toCSV([{ ...e(1, '2026-12-01T10:00', 1, 1), note: '=a"b' }], []), /"'=a""b"/));

const opet = `OPET PETROLCÜLÜK A.Ş.\nTARİH: 20/12/2026 SAAT: 14:32\nFİŞ NO: 0123\n06 ABC 123\nKURŞUNSUZ BENZİN 95 %20\n26,71 LT X 74,89 *2.000,31\nTOPKDV *333,39\nTOPLAM *2.000,31\nKREDİ KARTI *2.000,31`;
test('fiş: temiz metin', () => {
  const r = parseReceipt(opet, 74.9, now);
  assert.deepEqual([r.tl, r.lt, r.price, r.fuel, r.station, r.sure], [2000.31, 26.71, 74.89, 'benzin', 'Opet', true]);
  assert.equal(L.localISO(r.date), '2026-12-20T14:32');
});
test('fiş: üç haneli litre, noktalı', () => {
  const r = parseReceipt('SHELL\n18-12-2026 09:05\nMOTORIN\n16.841 LT x 89.07\nTOPLAM 1.500,03', 89, now);
  assert.deepEqual([r.tl, r.lt, r.price, r.fuel], [1500.03, 16.841, 89.07, 'motorin']);
});
test('fiş: bozuk etiketler, aritmetik kurtarır', () => {
  const r = parseReceipt('0PET\nKURSUNSUZ\n26,71 l7 74,89\nT0PLAN +2.000,31\nKDV 333,39', 75, now);
  assert.deepEqual([r.tl, r.lt, r.price], [2000.31, 26.71, 74.89]);
});
test('fiş: birim fiyat okunamadıysa türetir, emin değil der', () => {
  const r = parseReceipt('MOTORIN\n16,84 LT\nTOPLAM 1.500,00', 89, now); assert.equal(r.price, 89.07); assert.equal(r.sure, false);
});
test('fiş: alakasız metin boş döner', () => { const r = parseReceipt('MERHABA\nDÜNYA 12', 75, now); assert.equal(r.tl, null); assert.equal(r.lt, null); });
