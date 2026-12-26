import test from 'node:test'; import assert from 'node:assert/strict'; import { readBackup } from '../js/backup.js';
const kotu = '"><img src=x onerror=alert(1)>';
const kayit = { id: 'a1', vid: 'v1', tl: 1000, lt: 20, price: 50, km: 1200, full: true, fuel: 'motorin', station: 'Opet', note: '', date: '2026-12-01T10:00' };
const arac = { id: 'v1', name: 'Aracım', fuel: 'motorin', cal: '["2027-1"]', seen: 1796112000000, later: true, rem: { mtv: { since: '2026-12-22', paid: ['2027-1'] }, muayene: '2027-05-01', yag: { date: null, km: 15000 } } };
const yedek = (x = {}, s = {}) => JSON.stringify({ app: 'yakit-takip', v: 1, settings: { vehicles: [arac], active: 'v1', city: 342, brand: 'Opet', backup: 1796112000000, yearSeen: 4053, ...s }, entries: [kayit], ...x });
test('geçerli yedek eksiksiz döner', () => {
  const d = readBackup(yedek({ entries: [kayit, { id: 'g', vid: 'v1', cat: 'kasko', tl: 9000, date: '2026-11-01T09:00', note: 'yıllık' }] }));
  assert.deepEqual(d.settings, { vehicles: [arac], active: 'v1', city: 342, brand: 'Opet', backup: 1796112000000, yearSeen: 4053 });
  assert.deepEqual(d.entries[0], { ...kayit, photo: false }); assert.equal(d.entries[1].cat, 'kasko'); assert.equal(d.entries[1].note, 'yıllık');
});
test('yedek olmayan dosya ve bozuk kayıt geri çevrilir', () => {
  for (const x of ['', '{}', 'null', '[]', yedek({ app: 'baska' }), yedek({ entries: null }), yedek({}, { vehicles: [] }), yedek({}, { vehicles: [null] }), yedek({ entries: [{ ...kayit, tl: 0 }] }), yedek({ entries: [{ ...kayit, date: 'dün' }] }), yedek({ entries: [null] })]) assert.equal(readBackup(x), null, x);
});
test('tarih, tür ve hatırlatma alanlarına metin sokulamaz', () => {
  assert.equal(readBackup(yedek({ entries: [{ ...kayit, date: `2026-12-01 (${kotu})` }] })), null);
  const d = readBackup(yedek({ entries: [{ ...kayit, fuel: kotu }, { ...kayit, cat: kotu }] }, { city: kotu, backup: kotu, active: kotu, vehicles: [{ ...arac, fuel: kotu, seen: kotu, rem: { mtv: { since: kotu }, muayene: '2027-01-01' + kotu, kasko: kotu, yag: { date: kotu, km: kotu } } }] }));
  assert.ok(!JSON.stringify(d).includes('onerror')); assert.deepEqual(d.settings.vehicles[0].rem, {}); assert.equal(d.settings.active, 'v1');
});
