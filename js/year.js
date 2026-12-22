// Yıl özeti. Saf modül: test/year.test.mjs ile sınanır.
import { DAY, byDate, odoAt, rate, segments, time } from './logic.js';

export const years = own => [...new Set(own.filter(e => !e.cat).map(e => +e.date.slice(0, 4)))].sort();
const low = s => s.toLocaleLowerCase('tr').trim();

export function yearReview(own, year, now = new Date()) {
  const fuel = byDate(own.filter(e => !e.cat)), from = +new Date(year, 0, 1), to = +new Date(year + 1, 0, 1), open = +now < to;
  const inside = e => time(e) >= from && time(e) < to, y = fuel.filter(inside);
  if (!y.length) return null;
  const sum = (a, f) => a.reduce((t, e) => t + f(e), 0), tl = sum(y, e => e.tl);
  const months = Array.from({ length: 12 }, (_, m) => sum(y.filter(e => new Date(e.date).getMonth() === m), e => e.tl)), top = months.indexOf(Math.max(...months));
  // Aynı istasyonun farklı yazımları birleşir, en son yazılan ad gösterilir.
  const st = new Map();
  for (const e of y) if (e.station) { const k = low(e.station), s = st.get(k) ?? { n: 0, tl: 0 }; st.set(k, { name: e.station, n: s.n + 1, tl: s.tl + e.tl }); }
  const station = [...st.values()].sort((a, b) => b.n - a.n || b.tl - a.tl)[0] ?? null;
  const kinds = new Map(); for (const e of y) kinds.set(e.fuel, (kinds.get(e.fuel) ?? 0) + 1);
  const main = [...kinds].sort((a, b) => b[1] - a[1])[0][0], priced = y.filter(e => e.fuel === main), a = priced[0], z = priced.at(-1);
  // Geçen yılla karşılaştırma: yalnızca kayıtlar geçen yılın ocağından beri tutuluyorsa. Süren yılda aynı güne kadar.
  const p0 = +new Date(year - 1, 0, 1), p1 = open ? +new Date(year - 1, now.getMonth(), now.getDate() + 1) : from;
  const prev = time(fuel[0]) < p0 + 31 * DAY ? sum(fuel.filter(e => time(e) >= p0 && time(e) < p1), e => e.tl) : 0;
  const { segs, approx } = segments(fuel), kmA = odoAt(fuel, from), kmB = odoAt(fuel, to);
  return {
    year, open, tl, lt: sum(y, e => e.lt), count: y.length, months, top: { month: top, tl: months[top] }, station, fuel: main, approx,
    km: kmA == null ? 0 : Math.round(kmB - kmA), ...rate(segs.filter(s => s.end >= from && s.end < to)),
    every: y.length > 1 ? Math.round((time(y.at(-1)) - time(y[0])) / DAY / (y.length - 1)) : null,
    price: priced.length > 1 && time(z) - time(a) > 60 * DAY ? { from: a.price, to: z.price, pct: Math.round((z.price / a.price - 1) * 100) } : null,
    other: sum(own.filter(e => e.cat && inside(e)), e => e.tl), prev: prev ? { tl: prev, pct: Math.round((tl / prev - 1) * 100) } : null,
  };
}
