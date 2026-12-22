import test from 'node:test'; import assert from 'node:assert/strict';
import * as C from '../js/care.js';
const now = new Date(2026, 11, 22, 16), iso = (d, h = 10) => new Date(+new Date(2026, 11, 22, h) + d * 864e5);
import { localISO } from '../js/logic.js';
// v: her aralığın L/100 km değeri; dolumlar 10 gün arayla, 500 km
const fills = v => [0, ...v].map((x, i, a) => ({ id: i, date: localISO(iso((i - a.length) * 10)), km: 50000 + i * 500, lt: i ? x * 5 : 40, tl: 1000, full: true }));

test('MTV taksitleri sırayla ilerler', () => {
  const m = { since: '2026-12-22', paid: [] }; assert.deepEqual(C.nextMTV(m), { id: '2027-1', due: '2027-01-31', part: 1 });
  m.paid.push('2027-1'); assert.equal(C.nextMTV(m).due, '2027-07-31'); m.paid.push('2027-2'); assert.equal(C.nextMTV(m).due, '2028-01-31');
});
test('gecikmiş, yaklaşan ve uzak', () => {
  const r = C.reminders({ muayene: '2026-12-20', sigorta: '2027-01-10', kasko: '2027-08-01', mtv: { since: '2026-12-22' } }, [], now);
  assert.deepEqual(r.map(x => [x.key, x.days, x.state]), [['muayene', -2, 'late'], ['sigorta', 19, 'soon'], ['mtv', 40, 'ok'], ['kasko', 222, 'ok']]);
});
test('yağ bakımı km tahmini ve gecikme', () => {
  const l = fills([7, 7, 7]);                              // günde 50 km, son 51.500
  const a = C.reminders({ yag: { km: 53500 } }, l, now)[0]; assert.equal(a.left, 2000); assert.ok(a.est && a.days >= 28 && a.days <= 32, a.days);
  assert.equal(C.reminders({ yag: { km: 51000 } }, l, now)[0].state, 'late'); assert.equal(C.reminders({ yag: { km: 60000, date: '2026-12-30' } }, l, now)[0].days, 8);
  assert.equal(C.reminders({ yag: { km: 60000 } }, [], now)[0].state, 'ok');
});
test('29 Şubat bir yıl sonra 28 Şubat', () => assert.equal(C.addYears('2028-02-29', 1), '2029-02-28'));
test('tüketim uyarısı', () => {
  assert.equal(C.anomaly(fills([7, 7.2, 6.9, 7.1, 7.3, 7.6])), null, 'olağan dalgalanma');
  const a = C.anomaly(fills([7, 7.2, 6.9, 7.1, 7, 8.8])); assert.equal(a.now, 8.8); assert.equal(a.usual, 7); assert.equal(a.pct, 26);
  assert.equal(C.anomaly(fills([7, 7.2, 6.9, 7.1, 7, 8, 8.1])).twice, true, 'iki aralıktır hafif yüksek');
  assert.equal(C.anomaly(fills([7, 9])), null, 'az veri'); assert.equal(C.anomaly(fills([7, 7, 7, 7, 7, 9]).map(e => ({ ...e, full: false }))), null, 'dolu depo yok');
});
test('takvim dosyası', () => {
  const s = C.ics({ id: 'v1', name: 'Clio; beyaz, 2019' }, { mtv: { since: '2026-12-22' }, muayene: '2027-05-10', yag: { km: 60000 } }, now);
  assert.equal(s.match(/BEGIN:VEVENT/g).length, 3); assert.match(s, /DTSTART;VALUE=DATE:20270510\r\nDTEND;VALUE=DATE:20270511/); assert.match(s, /TRIGGER:-P19DT15H/); assert.match(s, /TRIGGER:-PT15H/); assert.match(s, /RRULE:FREQ=YEARLY/);
  assert.match(s.replace(/\r\n /g, ''), /Clio\\; beyaz\\, 2019/); assert.ok(s.split('\r\n').every(l => new TextEncoder().encode(l).length <= 75));
});
