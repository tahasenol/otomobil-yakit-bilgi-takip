// Hatırlatmalar, tüketim uyarısı ve takvim dosyası. Saf modül: test/care.test.mjs ile sınanır.
import { DAY, localISO, odoAt, round, segments, time } from './logic.js';

export const CATS = { mtv: 'MTV', muayene: 'Muayene', sigorta: 'Trafik sigortası', kasko: 'Kasko', yag: 'Yağ bakımı', lastik: 'Lastik', servis: 'Servis ve onarım', otopark: 'Otopark ve geçiş', diger: 'Diğer' };
// next: "yapıldı" denince önerilen yeni süre (yıl). Hususi otomobilde muayene 2 yılda birdir.
export const DATED = { muayene: { next: 2, alarms: [20, 3] }, sigorta: { next: 1, alarms: [20, 3] }, kasko: { next: 1, alarms: [20, 3] }, yag: { next: 1, alarms: [7, 1] } };
export const OIL_STEP = 10000;

export const dayOf = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const midnight = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const isoDay = d => localISO(d).slice(0, 10);
export function addYears(iso, n) { const d = dayOf(iso), m = d.getMonth(); d.setFullYear(d.getFullYear() + n); if (d.getMonth() !== m) d.setDate(0); return isoDay(d); }

// Son 120 günün ortalama günlük kilometresi
export function kmPerDay(list, now = new Date()) {
  const p = list.filter(e => e.km != null); if (p.length < 2) return null;
  const end = time(p.at(-1)), from = Math.max(time(p[0]), Math.min(+now, end) - 120 * DAY), days = (end - from) / DAY;
  return days >= 7 ? (p.at(-1).km - odoAt(list, from)) / days || null : null;
}

// MTV iki taksittir: ocak ve temmuz sonu. since: takibin başladığı gün, öncesi sorulmaz.
export function nextMTV(mtv) {
  for (let y = +mtv.since.slice(0, 4); ; y++) for (const h of [1, 2]) {
    const due = `${y}-${h === 1 ? '01-31' : '07-31'}`, id = `${y}-${h}`;
    if (due >= mtv.since && !(mtv.paid ?? []).includes(id)) return { id, due, part: h };
  }
}

// → [{ key, label, due, days, km, left, state: 'late' | 'soon' | 'ok' }], en yakın önce
export function reminders(rem, list, now = new Date()) {
  if (!rem) return [];
  const today = midnight(now), out = [], days = iso => Math.round((dayOf(iso) - today) / DAY);
  if (rem.mtv) { const n = nextMTV(rem.mtv); out.push({ key: 'mtv', label: `MTV ${n.part}. taksit`, due: n.due, days: days(n.due), id: n.id }); }
  for (const key of ['muayene', 'sigorta', 'kasko']) if (rem[key]) out.push({ key, label: CATS[key], due: rem[key], days: days(rem[key]) });
  const o = rem.yag;
  if (o?.date || o?.km) {
    const r = { key: 'yag', label: CATS.yag, due: o.date || null, days: o.date ? days(o.date) : null }, last = list.filter(e => e.km != null).at(-1);
    if (o.km && last) {
      const speed = kmPerDay(list, now), done = speed ? Math.max(0, (now - time(last)) / DAY) * speed : 0;
      r.km = o.km; r.left = o.km - last.km;
      if (speed) { const est = r.left <= 0 ? 0 : Math.max(0, Math.round((r.left - done) / speed)); if (r.days == null || est < r.days) { r.days = est; r.est = true; } }
      else if (r.days == null) r.days = r.left <= 1000 ? 0 : 999;
      if (r.left <= 0) r.days = Math.min(r.days ?? 0, -1);
    } else if (o.km) { r.km = o.km; r.days ??= 999; }
    out.push(r);
  }
  for (const r of out) r.state = r.days < 0 ? 'late' : r.days <= 30 || (r.left != null && r.left <= 1000) ? 'soon' : 'ok';
  return out.sort((a, b) => a.days - b.days);
}

// Son aralık alışılmışın %20 üstündeyse ya da son iki aralık birden %12 üstündeyse uyarır.
// Yalnızca dolu depodan dolu depoya ölçümler sayılır; yarım dolumlar yanlış alarm üretir.
export function anomaly(list) {
  const { segs, approx } = segments(list); if (approx) return null;
  const s = segs.filter(x => x.km >= 100).map(x => ({ end: x.end, v: x.lt / x.km * 100 })); if (s.length < 5) return null;
  const last = s.at(-1), prev = s.at(-2), base = arr => { const a = arr.map(x => x.v).sort((x, y) => x - y), m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
  const usual = base(s.slice(-9, -1)), older = s.length > 5 ? base(s.slice(-10, -2)) : null;
  if (last.v >= usual * 1.2) return { end: last.end, now: round(last.v, 1), usual: round(usual, 1), pct: Math.round((last.v / usual - 1) * 100), twice: false };
  if (older && last.v >= older * 1.12 && prev.v >= older * 1.12) return { end: last.end, now: round((last.v + prev.v) / 2, 1), usual: round(older, 1), pct: Math.round(((last.v + prev.v) / 2 / older - 1) * 100), twice: true };
  return null;
}

/* ---------- Takvim (.ics) ---------- */
const text = s => String(s).replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
// RFC 5545: satır en çok 75 bayt
const fold = l => { const out = []; let cur = '', n = 0; for (const c of l) { const b = new TextEncoder().encode(c).length; if (n + b > 73) { out.push(cur); cur = ' '; n = 1; } cur += c; n += b; } return [...out, cur].join('\r\n'); };
export function ics(vehicle, rem, now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, ''), flat = iso => iso.replace(/-/g, ''), ev = [];
  const add = (key, title, iso, alarms, rule) => {
    ev.push('BEGIN:VEVENT', `UID:${vehicle.id}-${key}@yakit-defteri`, `DTSTAMP:${stamp}`, `SEQUENCE:${Math.floor(+now / 1000) % 1e9}`, `DTSTART;VALUE=DATE:${flat(iso)}`, `DTEND;VALUE=DATE:${flat(isoDay(new Date(+dayOf(iso) + 1.5 * DAY)))}`,
      `SUMMARY:${text(`${title} (${vehicle.name})`)}`, 'TRANSP:TRANSPARENT', ...(rule ? [rule] : []),
      // Tüm gün etkinlikte alarm gece yarısına göredir: n gün önce saat 09.00
      ...alarms.flatMap(n => ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${text(title)}`, `TRIGGER:-P${n > 1 ? n - 1 + 'D' : ''}T15H`, 'END:VALARM']), 'END:VEVENT');
  };
  if (rem.mtv) {
    const a = nextMTV(rem.mtv), b = nextMTV({ ...rem.mtv, paid: [...rem.mtv.paid ?? [], a.id] });
    for (const x of [a, b]) add('mtv' + x.part, `MTV ${x.part}. taksit son gün`, x.due, [10, 1], 'RRULE:FREQ=YEARLY');
  }
  for (const [key, { alarms }] of Object.entries(DATED)) {
    const iso = key === 'yag' ? rem.yag?.date : rem[key];
    if (iso) add(key, { muayene: 'Araç muayenesi son gün', sigorta: 'Trafik sigortası bitiyor', kasko: 'Kasko bitiyor', yag: 'Yağ bakımı' }[key], iso, alarms);
  }
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Yakit defteri//TR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', ...ev, 'END:VCALENDAR', ''].map(fold).join('\r\n');
}
// Takvime en son hangi tarihler eklendi: değişince yeniden eklemeyi önermek için
export const icsKey = rem => JSON.stringify([rem.mtv ? nextMTV(rem.mtv).id : 0, rem.muayene, rem.sigorta, rem.kasko, rem.yag?.date].map(x => x || 0));
