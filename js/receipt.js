// OCR metninden akaryakıt fişi alanlarını çıkarır. Etiketler yanlış okunabildiği için
// asıl dayanak aritmetiktir: litre × birim fiyat = toplam.
const fold = s => s.toLocaleUpperCase('tr').replace(/İ/g, 'I').replace(/Ş/g, 'S').replace(/Ğ/g, 'G').replace(/Ü/g, 'U').replace(/Ö/g, 'O').replace(/Ç/g, 'C');
const NUM = /\d{1,3}(?:[.,]\d{3})+[.,]\d{1,3}|\d+[.,]\d{1,3}|\d+/g;
const BRANDS = [['Opet', /\bOPET\b/], ['Shell', /SHELL/], ['Petrol Ofisi', /PETROL OFISI|\bPO\b/], ['BP', /\bBP\b/], ['TotalEnergies', /TOTAL ?ENERG|\bTOTAL OIL/], ['Aytemiz', /AYTEMIZ/],
  ['Türkiye Petrolleri', /TURKIYE PETROL|\bTP\b/], ['Alpet', /ALPET/], ['Lukoil', /LUKOIL/], ['Moil', /\bMOIL\b/], ['Sunpet', /SUNPET/], ['Kadoil', /KADOIL/], ['GO', /\bGO PETROL/], ['Aygaz', /AYGAZ/], ['Milangaz', /MILANGAZ/], ['İpragaz', /IPRAGAZ/]];

// Tek bir yazımın olası okumaları: "26.706" hem 26,706 L hem 26706 olabilir.
function reads(s) {
  const seps = s.match(/[.,]/g) || [];
  if (!seps.length) return [+s];
  const i = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
  const out = [+(s.slice(0, i).replace(/[.,]/g, '') + '.' + s.slice(i + 1))];
  if (s.length - i - 1 === 3) out.push(+s.replace(/[.,]/g, ''));
  return out;
}

// hint: seçili ilin güncel litre fiyatı (yoksa null); now: gelecek tarihli okumayı elemek için
export function parseReceipt(text, hint = null, now = new Date()) {
  const lines = fold(text).split('\n').map(l => l.replace(/(\d)\s+([.,])\s*(?=\d)/g, '$1$2').replace(/(\d[.,])\s+(?=\d)/g, '$1').replace(/(?<=[\d.,])O|O(?=[.,]?\d)/g, '0').trim()).filter(Boolean);
  const all = lines.join('\n'), out = { tl: null, lt: null, price: null, date: null, km: null, fuel: null, station: null, sure: false };

  const dt = all.match(/\b([0-3]?\d)\s?[./-]\s?([01]?\d)\s?[./-]\s?(20\d\d|\d\d)\b/);
  if (dt) {
    const y = +dt[3] < 100 ? 2000 + +dt[3] : +dt[3], tm = all.match(/\b([01]\d|2[0-3])\s?:\s?([0-5]\d)(?::[0-5]\d)?\b/);
    const d = new Date(y, dt[2] - 1, +dt[1], tm ? +tm[1] : 12, tm ? +tm[2] : 0);
    if (d.getMonth() === dt[2] - 1 && +d <= +now + 864e5 && y > 2015) out.date = d;
  }
  out.fuel = /MOTORIN|DIZEL|DIESEL|EURO ?DI/.test(all) ? 'motorin' : /OTOGAZ|\bLPG\b/.test(all) ? 'lpg' : /BENZIN|KURSUNSUZ|K\.? ?BENZ|\b95\b/.test(all) ? 'benzin' : null;
  out.station = BRANDS.find(([, re]) => re.test(all))?.[0] ?? null;
  const km = all.match(/\bK(?:M|ILOMETRE)\s*[:.]?\s*(\d[\d.]{2,8})\b/);
  if (km) { const v = +km[1].replace(/\D/g, ''); if (v > 100 && v < 2e6) out.km = v; }

  const cands = [];
  lines.forEach((l, i) => {
    if (/TARIH|SAAT|\bTEL|VERGI|V\.?D\b|MERSIS|EKU|\bZ NO|FIS NO|ONAY|\d{2}[./-]\d{2}[./-]\d{2,4}/.test(l) && !/TOPLAM|\bLT\b/.test(l)) return;
    const kdv = /KDV/.test(l), total = !kdv && /TOPLAM|TUTAR|KREDI|NAKIT|T0PLAM|TOPLAN/.test(l);
    for (const m of l.matchAll(NUM)) {
      const after = l.slice(m.index + m[0].length, m.index + m[0].length + 8);
      for (const v of reads(m[0])) cands.push({
        v, i, kdv, total, dec: /[.,]/.test(m[0]),
        lt: /^\s*(LT|LITRE|L\b|1T|IT\b)/.test(after) || /LITRE|MIKTAR/.test(l),
        unit: /^\s*(TL|₺)?\s*\/\s*(LT|L)/.test(after) || /BIRIM|B\.? ?FIYAT/.test(l) || /X\s*$/.test(l.slice(0, m.index)),
      });
    }
  });
  const plausible = p => hint ? p > hint * .55 && p < hint * 1.6 : p > 8 && p < 300;
  let best = null;
  const P = cands.filter(c => c.dec && !c.kdv && plausible(c.v)), T = cands.filter(c => c.v >= 20 && c.v < 60000 && !c.kdv), L = cands.filter(c => c.dec && c.v > .3 && c.v < 900 && !c.kdv);
  for (const p of P) for (const l of L) {
    if (p === l) continue;
    const x = p.v * l.v;
    for (const t of T) {
      if (t === p || t === l || Math.abs(x - t.v) > Math.max(.06 * p.v / 10 + .02, t.v * .0012)) continue;
      const score = 10 + 3 * l.lt + 3 * p.unit + 3 * t.total - 4 * p.lt - 4 * l.unit + (hint ? 2 - 6 * Math.abs(p.v / hint - 1) : 0);
      if (!best || score > best.score) best = { score, tl: t.v, lt: l.v, price: p.v };
    }
  }
  if (best) return Object.assign(out, { tl: best.tl, lt: best.lt, price: best.price, sure: true });

  // Üçlü tutmadı: etiketli iki değerden üçüncüyü türet, kullanıcıdan kontrol iste.
  const totals = cands.filter(c => c.total && c.v >= 20 && c.v < 60000);
  out.tl = totals.length ? totals.reduce((a, b) => b.v > a.v ? b : a).v : null;
  out.lt = L.find(c => c.lt)?.v ?? null;
  out.price = P.find(c => c.unit && !c.lt)?.v ?? null;
  const r = n => Math.round(n * 100) / 100;
  if (out.tl && out.lt && plausible(out.tl / out.lt)) out.price = r(out.tl / out.lt);
  else if (out.tl && out.price) out.lt = r(out.tl / out.price);
  else if (out.lt && out.price && !out.tl) out.tl = r(out.lt * out.price);
  else if (out.tl && out.lt) out.lt = null;
  return out;
}
