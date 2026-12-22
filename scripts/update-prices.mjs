// EPDK'nın resmi web servislerinden (epdk.gov.tr > Web Servisler) il ve marka bazında
// benzin, motorin ve otogaz fiyatlarını çekip data/prices.json dosyasına yazar.
//   node scripts/update-prices.mjs            → 82 bölge (servis bir süre sonra dakikada bire indirdiği için 60-85 dk)
//   node scripts/update-prices.mjs 6 341 342  → yalnızca verilen bölgeler
import https from 'node:https';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('../data/prices.json', import.meta.url));
let gap = 10_000;   // istekler arası bekleme; servis 429 derse dakikada bire iner
const wait = ms => new Promise(r => setTimeout(r, ms));
// Plaka sırası. EPDK'da İstanbul iki bölgedir: 341 Anadolu, 342 Avrupa.
const NAMES = 'Adana,Adıyaman,Afyonkarahisar,Ağrı,Amasya,Ankara,Antalya,Artvin,Aydın,Balıkesir,Bilecik,Bingöl,Bitlis,Bolu,Burdur,Bursa,Çanakkale,Çankırı,Çorum,Denizli,Diyarbakır,Edirne,Elazığ,Erzincan,Erzurum,Eskişehir,Gaziantep,Giresun,Gümüşhane,Hakkâri,Hatay,Isparta,Mersin,İstanbul,İzmir,Kars,Kastamonu,Kayseri,Kırklareli,Kırşehir,Kocaeli,Konya,Kütahya,Malatya,Manisa,Kahramanmaraş,Mardin,Muğla,Muş,Nevşehir,Niğde,Ordu,Rize,Sakarya,Samsun,Siirt,Sinop,Sivas,Tekirdağ,Tokat,Trabzon,Tunceli,Şanlıurfa,Uşak,Van,Yozgat,Zonguldak,Aksaray,Bayburt,Karaman,Kırıkkale,Batman,Şırnak,Bartın,Ardahan,Iğdır,Yalova,Karabük,Kilis,Osmaniye,Düzce'.split(',');
export const REGIONS = NAMES.flatMap((n, i) => i === 33 ? [[341, 'İstanbul (Anadolu)'], [342, 'İstanbul (Avrupa)']] : [[i + 1, n]]);
const FIRST = [341, 342, 6, 35, 16, 7, 42, 1, 63, 27, 41, 33];   // yarıda kesilirse en kalabalık iller güncel kalsın

// Fişte ve tabelada görünen ad → EPDK'daki marka / LPG lisans unvanı
const BRANDS = {
  'Opet': [/^OPET$/], 'Shell': [/^SHELL$/, /^SHELL &/], 'Petrol Ofisi': [/^PO$/, /^PETROL OFİSİ/], 'TotalEnergies': [/^TOTALENERGİES$/], 'Aytemiz': [/^AYTEMİZ$/, /^AYTEMİZ/],
  'Alpet': [/^ALPET$/], 'Lukoil': [/^LUKOIL$/], 'Moil': [/^MOİL$/], 'Sunpet': [/^SUNPET$/], 'Kadoil': [/^KADOİL/, /^KADOOĞLU/], 'GO': [/^GO$/], 'Socar': [/^SOCAR$/, /^SOCAR/],
  'Aygaz': [null, /^AYGAZ/], 'İpragaz': [null, /^İPRAGAZ/], 'Likitgaz': [null, /^LİKİTGAZ/],
};
const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length ? s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 : null; };
const day = s => Date.parse(s) / 864e5;

// [{name, price}] → { mid: ortanca, near: ortancaya %10'dan yakın bildirimler }
function clean(rows) {
  const ok = rows.filter(r => r.price > 5 && r.price < 500), m = median(ok.map(r => r.price)), near = ok.filter(r => Math.abs(r.price / m - 1) <= .1);
  return near.length < 5 ? { mid: null, near: [] } : { mid: r2(median(near.map(r => r.price))), near };
}
export function region(code, name, petrol, lpg) {
  const last = Math.max(...petrol.filter(r => r.YakitTipi === 'Motorin').map(r => day(r.GecerlilikTarihi)));
  // Yıllar önce kalmış bildirimler listede duruyor: en yeniden 30 gün eskisi sayılmaz.
  const pick = type => clean(petrol.filter(r => r.YakitTipi === type && last - day(r.GecerlilikTarihi) <= 30).map(r => ({ name: r.Marka, price: r.OrtalamaFiyat })));
  const fuels = [pick('Kurşunsuz Benzin 95 Oktan'), pick('Motorin'), clean(lpg.filter(r => r.yakitTuru === 'Otogaz').map(r => ({ name: r.lisansUnvani, price: r.fiyat })))];
  const m = {};
  for (const [brand, [oil, gas]] of Object.entries(BRANDS)) {
    const v = fuels.map((f, i) => { const re = i < 2 ? oil : gas, hit = re && f.near.find(r => re.test(r.name)); return hit ? r2(hit.price) : null; });
    if (v.some(Boolean)) m[brand] = v;
  }
  return { c: code, n: name, t: isFinite(last) ? new Date(last * 864e5).toISOString().slice(0, 10) : null, o: fuels.map(f => f.mid), m };
}

// Yeni ölçümü eskisiyle birleştir: eksik kalan ya da bir günde %25'ten fazla oynayan değer alınmaz.
export function merge(old, fresh) {
  if (!old?.o) return fresh;
  const bad = i => fresh.o[i] == null || (old.o[i] && Math.abs(fresh.o[i] / old.o[i] - 1) > .25 && day(fresh.t) - day(old.t) < 7);
  const keep = [0, 1, 2].filter(bad);
  if (!keep.length) return fresh;
  const m = {};
  for (const b of new Set([...Object.keys(fresh.m), ...Object.keys(old.m)])) m[b] = [0, 1, 2].map(i => (keep.includes(i) ? old : fresh).m[b]?.[i] ?? null);
  return { ...fresh, t: keep.includes(0) || keep.includes(1) ? old.t : fresh.t, o: fresh.o.map((v, i) => keep.includes(i) ? old.o[i] : v), m };
}

// Servis GET isteğinde gövde bekliyor; fetch buna izin vermediği için https kullanılıyor.
const call = (path, body) => new Promise((ok, no) => {
  const data = JSON.stringify(body);
  const q = https.request('https://apigateway.epdk.gov.tr/' + path, { method: 'GET', timeout: 60_000, headers: { accept: 'application/json', 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } }, r => {
    const p = []; r.on('data', x => p.push(x)); r.on('error', no);
    r.on('end', () => {
      if (r.statusCode !== 200) return no(new Error(`HTTP ${r.statusCode}`));
      try { const j = JSON.parse(Buffer.concat(p)); ok(Array.isArray(j) ? j : j.data ?? []); } catch { no(new Error('yanıt okunamadı')); }
    });
  });
  q.on('timeout', () => q.destroy(new Error('zaman aşımı'))); q.on('error', no); q.end(data);
});
async function ask(path, body) {
  for (let i = 0; ; i++) try { return await call(path, body); } catch (e) {
    if (/429/.test(e.message) && gap < 61_000) { gap = 61_000; console.log('Servis yavaşlamamızı istedi: dakikada bir isteğe inildi'); }
    if (i === 3) throw e;
    await wait(/429/.test(e.message) ? 61_000 : 15_000);
  }
}

async function main(only) {
  const old = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : null;
  const map = new Map(REGIONS.map(([c, n]) => [c, old?.source === 'EPDK' && old.provinces.find(p => p.c === c) || { c, n, t: null, o: null, m: {} }]));
  const save = () => writeFileSync(OUT, `{"source":"EPDK","provinces":[\n${[...map.values()].map(p => JSON.stringify(p)).join(',\n')}\n]}\n`);
  const queue = REGIONS.filter(([c]) => !only.length || only.includes(c)).sort((a, b) => (FIRST.indexOf(b[0]) >= 0) - (FIRST.indexOf(a[0]) >= 0));
  const today = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric' }).format();
  let done = 0, fails = 0;
  for (const [i, [code, name]] of queue.entries()) {
    const t0 = Date.now();
    const [oil, gas] = await Promise.allSettled([ask('petrolPiyasasiIllereGoreAkaryakitFiyatlari', { ilPlakaKodu: code }), ask('lpgPiyasasiIllereGoreFiyatlari', { yururlulukTarihi: today, ilPlakakodu: code })]);
    if (oil.status === 'fulfilled') {
      const r = merge(map.get(code), region(code, name, oil.value, gas.value ?? []));
      map.set(code, r); save(); done++; fails = 0;
      console.log(`${i + 1}/${queue.length} ${name} ${r.t} ${r.o.join(' / ')}${gas.reason ? ' (LPG alınamadı: ' + gas.reason.message + ')' : ''}`);
    } else {
      console.error(`${name} alınamadı: ${oil.reason.message}`);
      if (++fails === 3) { console.error('Servis yanıt vermiyor, bırakıldı. Eldeki fiyatlar korundu.'); break; }
    }
    if (i < queue.length - 1) await wait(Math.max(3_000, gap - (Date.now() - t0)));
  }
  if (!done) process.exit(1);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2).map(Number));
