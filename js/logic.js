// Saf hesaplama modülü: DOM ve depolama bilmez, test/logic.test.mjs ile sınanır.
export const DAY = 864e5;
const TR = 'tr-TR';
const nf = d => new Intl.NumberFormat(TR, { minimumFractionDigits: d, maximumFractionDigits: d });
const F = [nf(0), nf(1), nf(2)];
export const num = (n, d = 0) => n == null || !isFinite(n) ? '–' : F[d].format(n);
export const round = (n, d = 2) => Math.round((n + Number.EPSILON) * 10 ** d) / 10 ** d;

// "2.000,50" "2000.5" "84.250" → sayı. dec: ondalık beklenen alan (TL, litre).
export function parseNum(s, dec = true) {
  s = String(s ?? '').replace(/[^\d.,]/g, '');
  if (!s) return null;
  if (!dec) return +s.replace(/\D/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.').replace(/,/g, '');
  else if ((s.match(/\./g) || []).length > 1) s = s.replace(/\./g, '');
  const n = +s;
  return isFinite(n) ? n : null;
}

const pad = n => String(n).padStart(2, '0');
export const localISO = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const time = e => new Date(e.date).getTime();
export const byDate = list => [...list].sort((a, b) => time(a) - time(b) || (a.km ?? 0) - (b.km ?? 0));

export function start(kind, d) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  if (kind === 'hafta') x.setDate(x.getDate() - (x.getDay() + 6) % 7);
  else if (kind === 'ay') x.setDate(1);
  else x.setMonth(0, 1);
  return x;
}
export function shift(kind, d, n) {
  const x = new Date(d);
  if (kind === 'hafta') x.setDate(x.getDate() + 7 * n);
  else if (kind === 'ay') x.setMonth(x.getMonth() + n);
  else x.setFullYear(x.getFullYear() + n);
  return x;
}

// t anındaki kilometre: iki okuma arasında doğrusal ara değer.
export function odoAt(list, t) {
  const p = list.filter(e => e.km != null);
  if (!p.length) return null;
  if (t <= time(p[0])) return p[0].km;
  for (let i = 1; i < p.length; i++) {
    const a = time(p[i - 1]), b = time(p[i]);
    if (t <= b) return b === a ? p[i].km : p[i - 1].km + (p[i].km - p[i - 1].km) * (t - a) / (b - a);
  }
  return p.at(-1).km;
}

// Tüketim aralıkları. Doğru yöntem depo-dolu → depo-dolu'dur: aradaki tüm litreler / km.
// Hiç dolu çifti yoksa ardışık km okumaları kullanılır ve sonuç "yaklaşık" sayılır.
export function segments(list) {
  const run = isAnchor => {
    const out = []; let from = null, lt = 0, tl = 0;
    for (const e of list) {
      if (from) { lt += e.lt; tl += e.tl; }
      if (e.km != null && isAnchor(e)) {
        if (from && e.km > from.km) out.push({ start: time(from), end: time(e), km: e.km - from.km, lt, tl });
        from = e; lt = tl = 0;
      }
    }
    return out;
  };
  const full = run(e => e.full);
  return full.length ? { segs: full, approx: false } : { segs: run(() => true), approx: true };
}
export function rate(segs) {
  const s = segs.reduce((a, x) => ({ km: a.km + x.km, lt: a.lt + x.lt, tl: a.tl + x.tl }), { km: 0, lt: 0, tl: 0 });
  return s.km ? { l100: s.lt / s.km * 100, tlkm: s.tl / s.km } : { l100: null, tlkm: null };
}

export function buckets(kind, list, now = new Date()) {
  const n = { hafta: 8, ay: 12, yil: 5 }[kind], { segs, approx } = segments(list), cur = start(kind, now);
  return Array.from({ length: n }, (_, i) => {
    const s = shift(kind, cur, i - n + 1), e = shift(kind, s, 1);
    const inside = list.filter(x => time(x) >= +s && time(x) < +e);
    const a = odoAt(list, +s), b = odoAt(list, +e);
    return {
      start: s, end: e, count: inside.length, approx,
      tl: inside.reduce((t, x) => t + x.tl, 0), lt: inside.reduce((t, x) => t + x.lt, 0),
      km: a == null ? 0 : b - a, ...rate(segs.filter(x => x.end >= +s && x.end < +e)),
    };
  });
}

export function kmProblem(list, entry) {
  if (entry.km == null) return null;
  const others = list.filter(e => e.id !== entry.id && e.km != null), t = time(entry);
  const before = others.filter(e => time(e) <= t).at(-1), after = others.find(e => time(e) > t);
  if (before && entry.km < before.km) return `Önceki kayıtta ${num(before.km)} km yazıyor. Daha düşük olamaz.`;
  if (after && entry.km > after.km) return `Sonraki kayıtta ${num(after.km)} km yazıyor. Daha yüksek olamaz.`;
  if (before && entry.km - before.km > 3000) return `Son kayıttan bu yana ${num(entry.km - before.km)} km görünüyor. Rakamı kontrol et.`;
  return null;
}

export function toCSV(list, vehicles) {
  const q = s => `"${String(s ?? '').replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`, d = n => n == null ? '' : String(n).replace('.', ',');
  return '\ufeff' + [['Tarih', 'Araç', 'Yakıt ya da gider', 'Tutar (TL)', 'Litre', 'TL/Litre', 'Kilometre', 'Depo doldu', 'İstasyon', 'Not'].join(';'),
    ...list.map(e => [e.date.replace('T', ' '), q(vehicles.find(v => v.id === e.vid)?.name), q(e.fuel ?? e.cat), d(e.tl), d(e.lt), d(e.price), e.km ?? '', e.cat ? '' : e.full ? 'Evet' : 'Hayır', q(e.station), q(e.note)].join(';'))].join('\r\n');
}
