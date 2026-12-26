// Çevrimdışı çalışma: uygulama dosyaları önbellekten, fiyat listesi önce ağdan gelir.
// Aynı adreste başka uygulamalar da durur: yalnız bu uygulamanın eski önbellekleri silinir
const V = 'yakit-v3';
const CORE = ['./', 'app.css', 'manifest.webmanifest', 'data/prices.json', 'icons/icon-192.png', 'icons/apple-180.png',
  ...['app', 'backup', 'care', 'db', 'logic', 'ocr', 'receipt', 'year'].map(n => `js/${n}.js`),
  ...[500, 600, 700].flatMap(w => [`fonts/barlow-latin-${w}-normal.woff2`, `fonts/barlow-latin-ext-${w}-normal.woff2`])];
const OCR = ['tesseract.min.js', 'worker.min.js', 'tesseract-core-simd-lstm.wasm.js', 'tur.traineddata.gz'].map(n => 'vendor/' + n);
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(V).then(async c => { await c.addAll(CORE.map(u => new Request(u, { cache: 'reload' }))); c.addAll(OCR).catch(() => {}); })); });
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith('yakit-') && k !== V) await caches.delete(k); await clients.claim(); })()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const net = async c => { const r = await fetch(e.request); if (r.ok) c.put(e.request, r.clone()); return r; };
  if (u.pathname.endsWith('/takvim.ics')) return e.respondWith(caches.match(e.request, { cacheName: 'takvim' }).then(r => r ?? Response.error()));
  e.respondWith(caches.open(V).then(async c => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    if (/\/(vendor|fonts)\//.test(u.pathname)) return hit ?? net(c);
    const fresh = net(c); fresh.catch(() => {});
    // Fiyatlar: ağa 4 sn tanı. Diğer dosyalar: hemen önbellekten aç, arkada tazele.
    if (u.pathname.endsWith('prices.json') && hit) return Promise.race([fresh, new Promise(r => setTimeout(r, 4000, hit))]).catch(() => hit);
    if (hit) { e.waitUntil(fresh.catch(() => {})); return hit; }
    return fresh.catch(() => c.match('./'));
  }));
});
