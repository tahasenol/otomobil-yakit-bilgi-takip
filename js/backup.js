// Yedek dosyası denetimi. Dosya dışarıdan gelir: yalnız tanınan alanlar, beklenen türde alınır. Saf modül: test/backup.test.mjs ile sınanır.
import { CATS } from './care.js';

const FUELS = ['benzin', 'motorin', 'lpg'];
const text = (s, n) => typeof s === 'string' ? s.slice(0, n) : '';
const num = v => v != null && v !== '' && Number.isFinite(+v) ? +v : null;
const day = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(new Date(s)) ? s : null;
const stamp = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d(T\d\d:\d\d(:\d\d(\.\d+)?)?Z?)?$/.test(s) && !isNaN(new Date(s)) ? s : null;
const drop = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== ''));

function reminders(r) {
  if (!r || typeof r !== 'object') return null;
  const o = drop({ muayene: day(r.muayene), sigorta: day(r.sigorta), kasko: day(r.kasko) });
  if (day(r.mtv?.since)) o.mtv = { since: r.mtv.since, paid: (Array.isArray(r.mtv.paid) ? r.mtv.paid : []).filter(x => /^\d{4}-[12]$/.test(x)).map(String) };
  const oil = { date: day(r.yag?.date), km: num(r.yag?.km) };
  if (oil.date || oil.km) o.yag = oil;
  return o;
}
function vehicle(v) {
  if (!v || typeof v.id !== 'string' || !v.id) return null;
  return { id: v.id.slice(0, 60), name: text(v.name, 30) || 'Aracım', fuel: FUELS.includes(v.fuel) ? v.fuel : 'benzin',
    ...drop({ rem: reminders(v.rem), cal: text(v.cal, 300), seen: num(v.seen), later: v.later ? true : null }) };
}
function entry(e) {
  const date = stamp(e?.date), tl = num(e?.tl), km = num(e?.km);
  if (!date || typeof e.id !== 'string' || !e.id || !(tl > 0) || (km != null && km < 0)) return null;
  const base = { id: e.id.slice(0, 60), vid: text(e.vid, 60), date, tl, note: text(e.note, 120) };
  if (e.cat) return { ...base, cat: Object.hasOwn(CATS, e.cat) ? e.cat : 'diger', ...drop({ km }) };
  const lt = num(e.lt), price = num(e.price) ?? (lt ? Math.round(tl / lt * 100) / 100 : null);
  return lt > 0 ? { ...base, lt, price, km, full: e.full === true, fuel: FUELS.includes(e.fuel) ? e.fuel : 'benzin', station: text(e.station, 40), photo: false } : null;
}

// → { settings, entries } ya da dosya geçerli bir yedek değilse null
export function readBackup(raw) {
  let d; try { d = JSON.parse(raw); } catch { return null; }
  const s = d?.settings;
  if (d?.app !== 'yakit-takip' || !Array.isArray(d.entries) || !Array.isArray(s?.vehicles)) return null;
  const vehicles = s.vehicles.map(vehicle).filter(Boolean), entries = d.entries.map(entry);
  if (!vehicles.length || entries.includes(null)) return null;
  return { entries, settings: { vehicles, active: vehicles.some(v => v.id === s.active) ? s.active : vehicles[0].id, city: num(s.city) ?? 341, brand: text(s.brand, 40), backup: num(s.backup), ...drop({ yearSeen: num(s.yearSeen) }) } };
}
