import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { REGIONS, merge, region } from '../scripts/update-prices.mjs';
const { petrol, lpg } = JSON.parse(readFileSync(new URL('./epdk-ankara.json', import.meta.url)));   // 22.12.2026 tarihli gerçek EPDK yanıtı
const r = region(6, 'Ankara', petrol, lpg);
test('82 bölge, plaka kodları doğru', () => { assert.equal(REGIONS.length, 82); const n = c => REGIONS.find(x => x[0] === c)[1]; assert.deepEqual([n(1), n(6), n(35), n(81), n(342)], ['Adana', 'Ankara', 'İzmir', 'Düzce', 'İstanbul (Avrupa)']); });
test('ortanca ve marka fiyatları', () => {
  assert.deepEqual(r.o.slice(0, 2), [76, 90.25]); assert.ok(r.o[2] > 46 && r.o[2] < 50); assert.equal(r.t, '2026-12-21');
  assert.deepEqual(r.m.Opet, [76.06, 90.28, null]); assert.deepEqual(r.m.Shell, [76, 90.2, 48.12]); assert.deepEqual(r.m['Petrol Ofisi'], [76, 90.3, 46.59]); assert.deepEqual(r.m.Aygaz, [null, null, 49.59]);
});
test('LPG alınamazsa eski LPG kalır', () => { const x = merge(r, region(6, 'Ankara', petrol, [])); assert.equal(x.o[2], r.o[2]); assert.equal(x.m.Shell[2], 48.12); assert.equal(x.m.Shell[0], 76); });
test('olağan dışı sıçrama alınmaz', () => { const f = { ...r, o: [7.6, 90.25, 48] }; assert.equal(merge(r, f).o[0], 76); });
