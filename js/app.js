import * as db from './db.js';
import * as L from './logic.js';
import * as C from './care.js';
import { yearReview, years } from './year.js';
import { parseReceipt } from './receipt.js';
import { loadImage, readText, thumbnail } from './ocr.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const FUEL = { benzin: 'Benzin', motorin: 'Motorin', lpg: 'LPG' };
const CAMERA = '<svg viewBox="0 0 24 24"><path d="M3 8h4l2-3h6l2 3h4v11H3z"/><circle cx="12" cy="13" r="3.5"/></svg>';
const uid = () => crypto.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);
const fmt = (d, o) => new Intl.DateTimeFormat('tr-TR', o).format(d);

let cfg = { vehicles: [{ id: 'v1', name: 'Aracım', fuel: 'benzin' }], active: 'v1', city: 341, brand: '', backup: null };
let all = [], prices = null, tab = 'ozet', kind = 'ay', pick = null, demo = false, real = null, shown = 0;
const calm = matchMedia('(prefers-reduced-motion:reduce)');

const car = () => cfg.vehicles.find(v => v.id === cfg.active) ?? cfg.vehicles[0];
const own = () => all.filter(e => e.vid === car().id);
const mine = () => L.byDate(own().filter(e => !e.cat));          // yakıt dolumları
const costs = () => L.byDate(own().filter(e => e.cat));         // diğer giderler
const saveCfg = () => demo || db.set('settings', cfg);
const province = () => prices?.provinces.find(p => p.c === cfg.city);
const low = t => String(t ?? '').toLocaleLowerCase('tr').trim();
const brands = () => [...new Set((prices?.provinces ?? []).flatMap(p => Object.keys(p.m)))].sort((a, b) => a.localeCompare(b, 'tr'));
// Markanın EPDK'ya bildirdiği fiyat; marka yoksa ildeki bütün dağıtıcıların ortancası.
function priceOf(fuel, station = cfg.brand) {
  const p = province(), i = Object.keys(FUEL).indexOf(fuel), name = p && station && Object.keys(p.m).find(b => (low(station) + ' ').startsWith(low(b) + ' '));
  if (name && p.m[name][i]) return { v: p.m[name][i], brand: name };
  if (p?.o?.[i]) return { v: p.o[i] };
  const last = L.byDate(all).filter(e => e.fuel === fuel).at(-1);   // liste yoksa son kaydın fiyatı
  return last ? { v: last.price, own: true } : null;
}

let toastT;
function toast(msg, undo) {
  const t = $('#toast'); t.textContent = msg;
  if (undo) { const b = document.createElement('button'); b.textContent = 'Geri al'; b.onclick = () => { t.className = ''; undo(); }; t.append(b); }
  t.className = 'on'; clearTimeout(toastT); toastT = setTimeout(() => t.className = '', undo ? 6000 : 2800);
}
function ask(title, text, yes, bad) {
  const d = $('#ask');
  d.innerHTML = `<h2>${esc(title)}</h2><p>${esc(text)}</p><button class="btn ${bad ? 'bad' : 'go'}" value="1">${esc(yes)}</button><button class="btn" value="">Vazgeç</button>`;
  d.showModal();
  return new Promise(ok => { d.onclose = () => ok(d.returnValue === '1'); d.returnValue = ''; $$('button', d).forEach(b => b.onclick = () => shut(d, b.value)); });
}

/* ---------- Hareket ---------- */
// Pencereyi kapanış animasyonuyla kapatır.
async function shut(d, value) {
  if (!d.open || d.dataset.out) return;
  d.dataset.out = 1; d.inert = true;
  if (!calm.matches) await Promise.allSettled(d.getAnimations().map(a => a.finished));
  delete d.dataset.out; d.style.translate = ''; d.inert = false; d.close(value);
}
for (const d of $$('dialog')) d.addEventListener('cancel', e => { e.preventDefault(); shut(d, ''); });
{ // Sayfayı başlığından aşağı çekerek kapatma
  const d = $('#sheet'); let y0 = null, t0;
  d.addEventListener('pointerdown', e => { if (e.target.closest('header') && !e.target.closest('button')) { y0 = e.clientY; t0 = e.timeStamp; d.setPointerCapture(e.pointerId); d.dataset.drag = 1; } });
  d.addEventListener('pointermove', e => { if (y0 != null) d.style.translate = `0 ${Math.max(0, e.clientY - y0)}px`; });
  const end = e => {
    if (y0 == null) return;
    const dy = e.clientY - y0, fast = dy / Math.max(1, e.timeStamp - t0) > .6; y0 = null; delete d.dataset.drag;
    if (e.type === 'pointerup' && (dy > 130 || (fast && dy > 30))) shut(d); else d.style.translate = '';
  };
  d.addEventListener('pointerup', end); d.addEventListener('pointercancel', end);
}
// Ekran geçişi: ileri/geri kayma ya da yumuşak geçiş. enter: grafik ve sayaçlar baştan canlanır.
function go(change, dir = 'fade', enter = true) {
  const paint = () => { change(); render(enter); };
  if (!document.startViewTransition || calm.matches) return paint();
  document.documentElement.dataset.dir = dir; document.startViewTransition(paint);
}
function count(el, to) {
  const from = shown, t0 = performance.now(); shown = to;
  if (calm.matches || from === to) return;
  const step = t => { if (!el.isConnected) return; const k = Math.min(1, (t - t0) / 550), e = 1 - (1 - k) ** 4; el.firstChild.data = L.num(from + (to - from) * e); if (k < 1) requestAnimationFrame(step); };
  el.firstChild.data = L.num(from); requestAnimationFrame(step);
}

/* ---------- Özet ---------- */
function periodName(b, i, n) {
  const cur = i === n - 1;
  if (kind === 'hafta') return cur ? 'Bu hafta' : `${fmt(b.start, { day: 'numeric', month: 'short' })} – ${fmt(new Date(+b.end - 1), { day: 'numeric', month: 'short' })}`;
  if (kind === 'ay') return cur ? 'Bu ay' : fmt(b.start, { month: 'long', year: 'numeric' });
  return cur ? 'Bu yıl' : fmt(b.start, { year: 'numeric' });
}
const tick = b => kind === 'hafta' ? fmt(b.start, { day: 'numeric', month: 'numeric' }) : kind === 'ay' ? fmt(b.start, { month: 'narrow' }) : b.start.getFullYear();

function ozet() {
  const list = mine(), bs = L.buckets(kind, list), i = pick ?? bs.length - 1, b = bs[i], prev = bs[i - 1], max = Math.max(...bs.map(x => x.tl), 1);
  const { segs, approx } = L.segments(list), avg = L.rate(segs), km = list.filter(e => e.km != null).at(-1)?.km;
  const seg = `<div class="seg" role="group" aria-label="Dönem">${['hafta', 'ay', 'yil'].map(k => `<button data-kind="${k}" aria-pressed="${k === kind}">${{ hafta: 'Hafta', ay: 'Ay', yil: 'Yıl' }[k]}</button>`).join('')}</div>`;
  const cmp = !prev ? '' : prev.tl ? `Önceki ${{ hafta: 'hafta', ay: 'ay', yil: 'yıl' }[kind]} ${L.num(prev.tl)} ₺` : 'Önceki dönemde kayıt yok';
  const p = province();
  $('#view').innerHTML = `
  <div class="field"><div class="top">${vehiclePicker()}${seg}</div>
    <div class="head"><p>${periodName(b, i, bs.length)}${costs().length ? ', yakıt' : ''}</p><div class="big num" aria-label="${L.num(b.tl)} lira">${L.num(b.tl)}<small>₺</small></div><p>${list.length ? cmp : 'İlk dolumunu ekleyince burası dolmaya başlar'}</p></div>
    ${!list.length ? '' : `<div class="chart">${bs.map((x, j) => `<button data-b="${j}" style="--i:${j}" aria-pressed="${j === i}" aria-label="${esc(periodName(x, j, bs.length))}: ${L.num(x.tl)} lira"><i style="height:${(x.tl / max * 100).toFixed(1)}%"></i><span>${tick(x)}</span></button>`).join('')}</div>`}
  </div>
  ${notices(list)}
  ${list.length ? `<dl class="facts num">
    <div><dt>Alınan yakıt</dt><dd>${L.num(b.lt, 1)}<small>litre</small></dd></div>
    <div><dt>Gidilen yol</dt><dd>${b.km ? L.num(b.km) : '–'}<small>km</small></dd></div>
    <div><dt>Tüketim</dt><dd>${L.num(b.l100, 1)}<small>L/100 km</small></dd></div>
    <div><dt>Kilometre maliyeti</dt><dd>${L.num(b.tlkm, 2)}<small>₺/km</small></dd></div>
  </dl>` : `<div class="empty"><div class="two"><label>Şehir${citySelect()}</label><label>Yakıt${fuelSelect()}</label></div><button class="btn go" data-add="photo">${CAMERA}Fiş fotoğrafıyla başla</button><button class="btn" data-add>Elle gir</button>${demo ? '' : '<button class="btn" data-demo>Örnek verilerle gezin</button>'}</div>`}
  <section><div class="row"><h2>${esc(p?.n ?? 'Fiyatlar')}</h2></div>
    <div class="prices num">${Object.keys(FUEL).map(f => { const x = priceOf(f); return `<div class="${f === car().fuel ? 'on' : ''}"><span>${FUEL[f]}</span><b>${x ? L.num(x.v, 2) : '–'}</b></div>`; }).join('')}</div>
    <p class="note">${!p?.o ? 'Bu ilin fiyatı henüz alınmadı. Son kaydındaki fiyat kullanılır.' : `EPDK, ${fmt(new Date(p.t + 'T12:00'), { day: 'numeric', month: 'long' })}. ${cfg.brand && p.m[cfg.brand] ? esc(cfg.brand) + ' fiyatı' + (p.m[cfg.brand].some(x => !x) ? ', eksik yakıtlarda il ortancası.' : '.') : 'Dağıtıcı fiyatlarının il ortancası.'}`}</p></section>
  ${km != null ? `<section><h2>Kilometre</h2><div class="odo num" role="img" aria-label="${L.num(km)} kilometre">${String(km).padStart(6, '0').split('').map((c, k, a) => `<b class="${a.slice(0, k + 1).every(z => z === '0') ? 'off' : ''}" style="--d:${c}"><i>0<br>1<br>2<br>3<br>4<br>5<br>6<br>7<br>8<br>9</i></b>`).join('')}</div></section>` : ''}
  ${segs.length > 1 ? `<section><div class="row"><h2>Tüketim seyri</h2><b class="num">Ort. ${L.num(avg.l100, 1)} L/100 km</b></div>
    <svg class="trend" id="trend" role="img" aria-label="Son ${Math.min(12, segs.length)} aralıkta 100 kilometredeki litre"></svg>
    <p class="note" id="trend-note">${approx ? 'Yaklaşık değer. İki dolumda "depo doldu" işaretlenince kesinleşir.' : 'Dolu depodan dolu depoya hesaplanır.'}</p></section>` : ''}
  ${list.length ? `<section><h2>Son dolumlar</h2><ul class="list num">${list.slice(-3).reverse().map(item).join('')}</ul></section>` : ''}
  ${backupDue(list) ? '<section><button class="btn" data-go="ayar">Uzun süredir yedek almadın. Yedekle</button></section>' : ''}`;
  if (segs.length > 1) trend(segs.slice(-12));
  count($('.big'), b.tl);
}
// 15 Aralık - 31 Ocak arasında Özet'te yıl özeti kartı çıkar: aralıkta bir, yıl bitince bir kez daha
const yearMark = (y, open) => y * 2 + (open ? 0 : 1);
function yearCard() {
  const n = new Date(), y = n.getMonth() === 11 && n.getDate() >= 15 ? n.getFullYear() : n.getMonth() === 0 ? n.getFullYear() - 1 : null;
  if (!y || (cfg.yearSeen ?? 0) >= yearMark(y, y === n.getFullYear()) || !yearReview(own(), y, n)) return '';
  return `<section><button class="yearcard" data-year="${y}"><span><b>${y} özetin hazır</b><small>Toplam yol, en pahalı ay, en sık istasyon</small></span><svg viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></svg></button></section>`;
}
// Uyarı ve hatırlatma kartları
const WARN = '<svg viewBox="0 0 24 24"><path d="M12 4 2.8 20h18.4zM12 10v4.5M12 17.4v.1"/></svg>', BELL = '<svg viewBox="0 0 24 24"><path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15zM10 21.5h4"/></svg>';
function when(r) {
  if (r.key === 'yag' && r.left != null && r.left <= 0) return `${L.num(-r.left)} km geçti`;
  const d = r.days, t = d === 999 ? '' : d < 0 ? `${-d} gün geçti` : d === 0 ? 'Bugün' : d === 1 ? 'Yarın' : d < 60 ? `${d} gün` : `${Math.round(d / 30.4)} ay`;
  return r.est && d >= 0 && t ? `yaklaşık ${t.toLocaleLowerCase('tr')}` : t;
}
const detail = r => [r.due && fmt(C.dayOf(r.due), { day: 'numeric', month: 'long', year: 'numeric' }), r.km && `${L.num(r.km)} km${r.left > 0 ? ` (${L.num(r.left)} km kaldı)` : ''}`].filter(Boolean).join(' ya da ');
const careRow = r => `<li><button data-care="${r.key}" class="${r.state}"><span class="dot">${r.state === 'ok' ? BELL : WARN}</span><span><span class="t">${r.label}</span><small>${detail(r)}</small></span><span class="a">${when(r)}</span></button></li>`;
function notices(list) {
  const v = car(), a = C.anomaly(list), near = C.reminders(v.rem, list).filter(r => r.state !== 'ok');
  return `${a && v.seen !== a.end ? `<section><div class="alert">${WARN}<div><h2>Tüketim %${a.pct} arttı</h2><p>${a.twice ? 'Son iki dolumda ortalama' : 'Son dolumda'} ${L.num(a.now, 1)} L/100 km. Alışılmışın ${L.num(a.usual, 1)}. Önce lastik basıncına bak. Soğuk hava, kısa mesafe, klima ve ağır yük de artırabilir. Sonraki dolumda sürerse araca servis baksın.</p><button data-seen="${a.end}">Tamam, bakacağım</button></div></div></section>` : ''}
  ${near.length ? `<section><h2>Yaklaşanlar</h2><ul class="list care num">${near.map(careRow).join('')}</ul></section>` : ''}
  ${yearCard()}
  ${!v.rem && list.length && !v.later ? `<section><div class="alert calm">${BELL}<div><h2>Tarihleri unutma</h2><p>MTV, muayene, sigorta, kasko ve yağ bakımını bir kez gir. Günü yaklaşınca hatırlatalım.</p><button data-setup>Tarihleri gir</button><button data-later>Şimdi değil</button></div></div></section>` : ''}`;
}
const vehiclePicker = () => cfg.vehicles.length > 1 ? `<select id="car" aria-label="Araç">${cfg.vehicles.map(v => `<option value="${esc(v.id)}" ${v.id === cfg.active ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select>` : `<h1>${esc(car().name)}</h1>`;
const citySelect = () => `<select id="city">${(prices?.provinces ?? []).map(x => `<option value="${x.c}" ${x.c === cfg.city ? 'selected' : ''}>${esc(x.n)}</option>`).join('')}</select>`;
const fuelSelect = () => `<select id="cfuel">${Object.entries(FUEL).map(([k, n]) => `<option value="${k}" ${k === car().fuel ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
const backupDue = list => !demo && list.length > 9 && Date.now() - (cfg.backup ?? 0) > 60 * L.DAY;

function trend(segs) {
  const svg = $('#trend'), w = svg.clientWidth, h = 150, v = segs.map(s => s.lt / s.km * 100);
  const lo = Math.min(...v), hi = Math.max(...v), r = hi - lo || 1;
  const X = i => 18 + i * (w - 36) / (v.length - 1), Y = n => 112 - (n - lo) / r * 76, last = v.length - 1;
  const show = k => {
    const at = X(k), anchor = at < 40 ? 'start' : at > w - 40 ? 'end' : 'middle';
    svg.innerHTML = `<line x1="0" x2="${w}" y1="122" y2="122" stroke="var(--line)" stroke-width="1"/><polyline pathLength="1" points="${v.map((n, i) => `${X(i)},${Y(n)}`).join(' ')}" stroke="var(--key)"/>
    ${v.map((n, i) => `<circle cx="${X(i)}" cy="${Y(n)}" r="${i === k ? 6 : 4}" fill="var(--key)" stroke="var(--bg)"/>`).join('')}
    <text class="v" x="${at}" y="${Y(v[k]) - 13}" text-anchor="${anchor}">${L.num(v[k], 1)}</text><text x="${at}" y="142" text-anchor="${anchor}">${fmt(segs[k].end, { day: 'numeric', month: 'short' })}</text>`;
  };
  show(last);
  svg.onpointerdown = svg.onpointermove = e => show(Math.max(0, Math.min(last, Math.round((e.clientX - svg.getBoundingClientRect().left - 18) / (w - 36) * last))));
}
const item = e => { const d = new Date(e.date); return e.cat ? `<li><button data-cost="${esc(e.id)}"><span class="day"><b>${d.getDate()}</b><span>${fmt(d, { month: 'short' })}</span></span><span><span class="t">${esc(C.CATS[e.cat] ?? 'Diğer')}</span><small>${esc(e.note || 'Diğer gider')}</small></span><span class="a">${L.num(e.tl)} ₺</span></button></li>` : `<li><button data-edit="${esc(e.id)}"><span class="day"><b>${d.getDate()}</b><span>${fmt(d, { month: 'short' })}</span></span><span><span class="t">${esc(e.station || FUEL[e.fuel])}</span><small>${L.num(e.lt, 2)} L × ${L.num(e.price, 2)} ₺${e.full ? ', dolu' : ''}</small></span><span class="a">${L.num(e.tl)} ₺<small>${e.km != null ? L.num(e.km) + ' km' : 'km yok'}</small></span></button></li>`; };

/* ---------- Kayıtlar ---------- */
function gecmis() {
  const list = L.byDate(own()).reverse(), groups = new Map();
  const sum = g => { const t = f => L.num(g.filter(f).reduce((a, e) => a + e.tl, 0)), other = g.some(e => e.cat); return other ? `${t(e => !e.cat)} ₺ yakıt, ${t(e => e.cat)} ₺ diğer` : `${t(() => true)} ₺`; };
  for (const e of list) { const k = e.date.slice(0, 7); groups.set(k, [...groups.get(k) ?? [], e]); }
  $('#view').innerHTML = `<div class="field"><div class="top">${vehiclePicker()}<span class="num">${list.length} kayıt</span></div></div>` +
    (list.length ? `<section style="padding-top:0">${[...groups].map(([k, g]) => `<div class="mh num"><span>${fmt(new Date(k + '-15T12:00'), { month: 'long', year: 'numeric' })}</span><span>${sum(g)}</span></div><ul class="list num">${g.map(item).join('')}</ul>`).join('')}</section>`
      : '<div class="empty"><p>Henüz kayıt yok. Her dolumda tutarı ve kilometreyi gir, gerisini uygulama hesaplar.</p></div>');
}

/* ---------- Araç ve ayarlar ---------- */
function ayar() {
  const v = car(), rems = C.reminders(v.rem, mine()), year = new Date().getFullYear(), by = {};
  for (const e of own()) if (+e.date.slice(0, 4) === year) { const k = e.cat ? C.CATS[e.cat] ?? 'Diğer' : 'Yakıt'; by[k] = (by[k] ?? 0) + e.tl; }
  const rows = Object.entries(by).sort((a, b) => b[1] - a[1]), total = rows.reduce((a, x) => a + x[1], 0);
  $('#view').innerHTML = `<div class="field"><div class="top">${vehiclePicker()}<button id="newcar" style="min-height:44px;font-weight:600">Araç ekle</button></div></div>
  <section><div class="row"><h2>Hatırlatmalar</h2>${v.rem ? '<button class="link" data-setup>Düzenle</button>' : ''}</div>${rems.length ? `<ul class="list care num">${rems.map(careRow).join('')}</ul>
    <button class="btn ${v.cal === C.icsKey(v.rem) ? '' : 'go'}" id="cal" style="margin-top:14px">${BELL}${v.cal ? v.cal === C.icsKey(v.rem) ? 'Takvime yeniden ekle' : 'Takvimi yeni tarihlerle güncelle' : 'Alarmlı olarak takvime ekle'}</button><p class="note">Bildirimi telefonun takvimi gönderir, uygulama kapalıyken de çalışır. Kilometreye bağlı yağ bakımı yalnızca uygulamada görünür.</p>`
    : '<p class="note">MTV, muayene, sigorta, kasko ve yağ bakımı tarihlerini gir. Günü yaklaşınca hatırlatalım.</p><button class="btn go" data-setup style="margin-top:12px">Tarihleri gir</button>'}</section>
  <section><div class="row"><h2>${year} toplam gideri</h2><b class="num" style="font-size:20px">${L.num(total)} ₺</b></div><ul class="split num">${rows.map(([n, x]) => `<li><span>${n}</span><b>${L.num(x)} ₺</b><i style="width:${(x / rows[0][1] * 100).toFixed(1)}%"></i></li>`).join('')}</ul><button class="btn" data-newcost style="margin-top:14px">Diğer gider ekle</button>${years(own()).length ? `<button class="btn" data-year="${years(own()).at(-1)}" style="margin-top:8px">Yıl özetini aç</button>` : ''}</section>
  <section><h2>Araç</h2><div class="set"><label>Ad<input id="cname" value="${esc(v.name)}" maxlength="30" autocomplete="off"></label>
    <label>Yakıt${fuelSelect()}</label>
    ${cfg.vehicles.length > 1 ? '<button class="btn bad" id="delcar">Bu aracı sil</button>' : ''}</div></section>
  <section><h2>Fiyat konumu</h2><div class="set"><label>Şehir${citySelect()}</label>
    <label>Genelde aldığın istasyon<select id="brand"><option value="">Belirli değil</option>${brands().map(b => `<option ${b === cfg.brand ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select></label></div></section>
  <section><h2>Yedek</h2><p class="note">Kayıtlar yalnızca bu telefonda durur. ${cfg.backup ? `Son yedek ${fmt(cfg.backup, { day: 'numeric', month: 'long', year: 'numeric' })}.` : 'Henüz yedek alınmadı.'} Yedek dosyasını iCloud Drive ya da Google Drive\'a kaydet. Fiş fotoğrafları yedeğe girmez.</p>
    <div class="set"><button class="btn go" id="backup">Yedek al</button><button class="btn" id="csv">Excel için CSV aktar</button><button class="btn" id="restore">Yedekten geri yükle</button><input type="file" id="rfile" accept=".json,application/json" hidden></div></section>
  ${demo ? '<section><button class="btn bad" id="undemo">Örnek verilerden çık</button></section>' : ''}`;
  $('#cname').onchange = e => { v.name = e.target.value.trim() || 'Aracım'; saveCfg(); render(); };
  $('#brand').onchange = e => { cfg.brand = e.target.value; saveCfg(); };
  if ($('#cal')) $('#cal').onclick = async () => { if (await toCalendar(v)) { v.cal = C.icsKey(v.rem); saveCfg(); render(); } };
  $('#newcar').onclick = () => { const n = { id: uid(), name: `Araç ${cfg.vehicles.length + 1}`, fuel: 'benzin' }; cfg.vehicles.push(n); cfg.active = n.id; saveCfg(); render(); $('#cname').select(); };
  if ($('#delcar')) $('#delcar').onclick = async () => {
    const gone = own();
    if (!await ask(`${v.name} silinsin mi?`, `Araçla birlikte ${gone.length} kayıt da silinir. Bu işlem geri alınamaz.`, 'Aracı sil', true)) return;
    if (!demo) for (const e of gone) await db.removeEntry(e.id);
    all = all.filter(e => e.vid !== v.id); cfg.vehicles = cfg.vehicles.filter(x => x !== v); cfg.active = cfg.vehicles[0].id; saveCfg(); render();
  };
  $('#backup').onclick = async () => { if (await share(`yakit-yedek-${L.localISO().slice(0, 10)}.json`, JSON.stringify({ app: 'yakit-takip', v: 1, settings: cfg, entries: all }), 'application/json') && !demo) { cfg.backup = Date.now(); saveCfg(); render(); } };
  $('#csv').onclick = () => share(`yakit-${L.localISO().slice(0, 10)}.csv`, L.toCSV(L.byDate(all), cfg.vehicles), 'text/csv');
  $('#restore').onclick = () => $('#rfile').click();
  $('#rfile').onchange = async e => {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    let data; try { data = JSON.parse(await file.text()); } catch { /* aşağıda ele alınır */ }
    const good = data?.app === 'yakit-takip' && Array.isArray(data.entries) && data.settings?.vehicles?.length &&
      data.entries.every(x => x && typeof x.id === 'string' && !isNaN(new Date(x.date)) && x.tl > 0 && (x.cat || x.lt > 0) && (x.km == null || x.km >= 0));
    if (!good) return toast('Bu dosya geçerli bir yedek değil');
    if (!await ask('Yedek yüklensin mi?', `Telefondaki ${demo ? 'örnek' : all.length} kayıt silinir, yerine yedekteki ${data.entries.length} kayıt gelir.`, 'Yedeği yükle')) return;
    data.entries = data.entries.map(x => ({ ...x, tl: +x.tl, ...(x.cat ? {} : { lt: +x.lt, price: +x.price }), km: x.km == null ? null : +x.km, photo: false }));
    await db.replaceAll(data.entries, data.settings); if (demo) cfg = real; demo = false; cfg = { ...cfg, ...data.settings }; all = data.entries; render(); toast('Yedek yüklendi');
  };
  if ($('#undemo')) $('#undemo').onclick = async () => { demo = false; cfg = real; await load(); go(() => tab = 'ozet', 'back'); };
}
async function share(name, text, type) {
  const file = new File([text], name, { type });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return true; } catch (e) { if (e.name === 'AbortError') return false; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); return true;
}

// iPhone, text/calendar yanıtını doğrudan "Takvime Ekle" ekranıyla açar; dosyayı servis çalışanı sunar (sw.js).
async function toCalendar(v) {
  const body = C.ics(v, v.rem), ios = /iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);
  if (ios && navigator.serviceWorker?.controller) {
    try {
      await (await caches.open('takvim')).put(new URL('takvim.ics', document.baseURI).href, new Response(body, { headers: { 'content-type': 'text/calendar; charset=utf-8' } }));
      location.href = 'takvim.ics'; return true;
    } catch { /* paylaşıma düş */ }
  }
  return share('arac-hatirlatmalari.ics', body, 'text/calendar');
}

/* ---------- Hatırlatma ve gider formları ---------- */
function sheet(title, inner, button = 'Kaydet') {
  const d = $('#sheet');
  d.innerHTML = `<form novalidate><header><button type="button" id="x">Vazgeç</button><h2 id="sheet-title">${title}</h2><span style="min-width:44px"></span></header>${inner}<p class="err" id="err" role="alert"></p><button class="btn go">${button}</button></form>`;
  $('#x', d).onclick = () => shut(d); d.onclose = () => d.innerHTML = '';
  d.showModal(); d.scrollTop = 0;
  return { d, f: id => $('#' + id, d), err: m => $('#err', d).textContent = m, send: fn => $('form', d).onsubmit = e => { e.preventDefault(); fn(); } };
}
function setup() {
  const v = car(), m = v.rem ?? { mtv: { since: C.isoDay(new Date()), paid: [] } }, last = mine().filter(e => e.km != null).at(-1)?.km;
  const date = (id, n, val) => `<label>${n}<input type="date" id="${id}" value="${esc(val)}"></label>`;
  const { f, d, err, send } = sheet('Hatırlatmalar', `<p class="note" style="margin:0">Bilmediğini boş bırak, sonra eklersin.</p>
    <label class="check"><span>MTV<small>31 Ocak ve 31 Temmuz son ödeme günleri</small></span><input type="checkbox" id="r-mtv" ${m.mtv ? 'checked' : ''}></label>
    ${date('r-muayene', 'Muayene geçerlilik sonu', m.muayene)}${date('r-sigorta', 'Trafik sigortası bitişi', m.sigorta)}${date('r-kasko', 'Kasko bitişi', m.kasko)}
    <div class="two">${date('r-yag', 'Yağ bakımı tarihi', m.yag?.date)}<label>ya da kilometresi<input id="r-km" class="num" inputmode="numeric" autocomplete="off" placeholder="${last ? L.num(Math.ceil((last + C.OIL_STEP) / 1000) * 1000) : 'Örnek: 60000'}" value="${m.yag?.km ?? ''}"></label></div>
    <p class="note" style="margin-top:-6px">Yağ bakımında hangisi önce dolarsa o hatırlatılır.</p>`);
  send(() => {
    const val = id => f(id).value || null, km = f('r-km').value ? L.parseNum(f('r-km').value, false) : null;
    const n = { mtv: f('r-mtv').checked ? m.mtv ?? { since: C.isoDay(new Date()), paid: [] } : null, muayene: val('r-muayene'), sigorta: val('r-sigorta'), kasko: val('r-kasko'), yag: val('r-yag') || km ? { date: val('r-yag'), km } : null };
    if (!Object.values(n).some(Boolean)) return err('En az bir tarih gir ya da MTV\'yi aç.');
    v.rem = n; saveCfg(); shut(d); go(() => tab = 'ayar', 'fwd'); scrollTo(0, 0); toast('Kaydedildi. Bildirim için takvime ekle');
  });
}
function careDone(key) {
  const v = car(), r = C.reminders(v.rem, mine()).find(x => x.key === key); if (!r) return;
  const today = C.isoDay(new Date()), last = mine().filter(e => e.km != null).at(-1)?.km, step = C.DATED[key]?.next;
  // Erken yenilenen sigorta ve kaskoda yeni süre eski bitişten, muayene ve bakımda bugünden sayılır.
  const base = (key === 'sigorta' || key === 'kasko') && r.due > today ? r.due : today;
  const { f, d, err, send } = sheet(r.label, `<p class="note" style="margin:0">${detail(r)}</p>
    <label class="money" for="c-tl">Ödenen tutar (isteğe bağlı)<span><input id="c-tl" inputmode="decimal" placeholder="0" autocomplete="off">₺</span></label>
    ${step ? `<label>Yeni ${key === 'yag' ? 'bakım' : 'bitiş'} tarihi<input type="date" id="c-next" value="${C.addYears(base, step)}"></label>` : ''}
    ${key === 'yag' ? `<label>Yeni bakım kilometresi<input id="c-km" class="num" inputmode="numeric" autocomplete="off" value="${last ? last + C.OIL_STEP : ''}"></label>` : ''}
    ${key === 'muayene' ? '<p class="note" style="margin-top:-6px">Hususi otomobilde iki yılda birdir. Ticari araçta tarihi değiştir.</p>' : ''}`, key === 'mtv' ? 'Ödendi' : 'Yapıldı');
  send(async () => {
    const tl = L.parseNum(f('c-tl').value), next = f('c-next')?.value || null, km = f('c-km')?.value ? L.parseNum(f('c-km').value, false) : null;
    if (step && !next && !km) return err('Yeni tarihi gir.');
    d.inert = true;
    if (tl) { const e = { id: uid(), vid: v.id, cat: key, tl: L.round(tl), date: L.localISO(), note: key === 'mtv' ? r.label : '' }; try { if (!demo) await db.saveEntry(e); } catch { d.inert = false; return err('Kayıt telefona yazılamadı.'); } all.push(e); }
    if (key === 'mtv') v.rem.mtv.paid = [...v.rem.mtv.paid ?? [], r.id]; else v.rem[key] = key === 'yag' ? { date: next, km } : next;
    saveCfg(); shut(d); go(() => {}, 'fade', false); toast(key === 'mtv' ? 'Ödendi olarak işaretlendi' : 'Yeni tarih kaydedildi. Takvimi güncelle');
  });
}
function costForm(e) {
  const old = !!e; e ??= { id: uid(), vid: car().id, cat: 'servis', date: L.localISO() };
  const { f, d, err, send } = sheet(old ? 'Gideri düzenle' : 'Diğer gider', `<label class="money" for="c-tl">Tutar<span><input id="c-tl" inputmode="decimal" placeholder="0" autocomplete="off" value="${e.tl ? esc(show(e.tl)) : ''}">₺</span></label>
    <label>Tür<select id="c-cat">${Object.entries(C.CATS).map(([k, n]) => `<option value="${k}" ${k === e.cat ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label>Tarih<input type="date" id="c-date" value="${esc(e.date.slice(0, 10))}"></label><label>Not<input id="c-note" autocomplete="off" maxlength="120" value="${esc(e.note)}"></label>`);
  if (old) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn bad'; b.textContent = 'Kaydı sil'; $('form', d).append(b); b.onclick = () => drop(e, d); }
  else f('c-tl').focus();
  send(async () => {
    const tl = L.parseNum(f('c-tl').value), day = f('c-date').value; if (!tl) return err('Tutarı gir.'); if (!day) return err('Tarihi gir.');
    const n = { ...e, tl: L.round(tl), cat: f('c-cat').value, date: day + e.date.slice(10), note: f('c-note').value.trim() };
    try { if (!demo) await db.saveEntry(n); } catch { return err('Kayıt telefona yazılamadı.'); }
    all = all.filter(x => x.id !== n.id).concat(n); shut(d); go(() => {}, 'fade', false); toast('Kaydedildi');
  });
}
function review(y) {
  const d = $('#sheet'), ys = years(own()), i = ys.indexOf(y), r = yearReview(own(), y), max = Math.max(...r.months), month = m => fmt(new Date(2026, m, 15), { month: 'long' });
  const nav = (j, t, path) => ys[j] ? `<button type="button" data-y="${ys[j]}" aria-label="${ys[j]} özeti"><svg viewBox="0 0 24 24"><path d="${path}"/></svg></button>` : '<span></span>';
  const line = (big, unit, text) => `<li><b>${big}<small>${unit}</small></b><span>${text}</span></li>`;
  const round = r.km / 40075;                       // ekvatorun çevresi, km
  d.innerHTML = `<form class="year num"><header><button type="button" id="x">Kapat</button><h2 id="sheet-title">Yıl özeti</h2><span style="min-width:44px"></span></header>
  <div class="hero"><div class="ynav">${nav(i - 1, y, 'm15 5-7 7 7 7')}<span>${y}${r.open ? ', bugüne kadar' : ''}</span>${nav(i + 1, y, 'm9 5 7 7-7 7')}</div>
    <div class="big">${L.num(r.tl)}<small>₺</small></div><p>${r.count} dolumda ${L.num(r.lt)} litre yakıt${r.prev ? `. Geçen yıl${r.open ? ' bu tarihe kadar' : ''} ${L.num(r.prev.tl)} ₺` : ''}</p>
    <div class="chart" aria-hidden="true">${r.months.map((v, m) => `<div class="${m === r.top.month ? 'on' : ''}"><i style="--i:${m};height:${(v / max * 100).toFixed(1)}%"></i><span>${fmt(new Date(2026, m, 15), { month: 'narrow' })}</span></div>`).join('')}</div></div>
  <ul class="facts2">
    ${line(month(r.top.month), '', `En pahalı ay, ${L.num(r.top.tl)} ₺`)}
    ${r.km ? line(L.num(r.km), 'km', `Gidilen yol${round >= .05 ? `, dünya çevresinin ${round >= 1 ? L.num(round, 1) + ' katı' : '%' + L.num(round * 100) + ' kadarı'}` : ''}`) : ''}
    ${r.station ? line(esc(r.station.name), '', `En sık istasyon, ${r.station.n} dolum ve ${L.num(r.station.tl)} ₺`) : ''}
    ${r.l100 ? line(L.num(r.l100, 1), 'L/100 km', `${r.approx ? 'Yaklaşık' : 'Ortalama'} tüketim. Kilometresi ${L.num(r.tlkm, 2)} ₺`) : ''}
    ${r.price ? line(`${r.price.pct < 0 ? '-' : '+'}%${Math.abs(r.price.pct)}`, '', `Litre fiyatındaki değişim. İlk dolumda ${L.num(r.price.from, 2)} ₺, son dolumda ${L.num(r.price.to, 2)} ₺`) : ''}
    ${r.every ? line(r.every, 'gün', 'İki dolum arası ortalama süre') : ''}
    ${r.other ? line(L.num(r.tl + r.other), '₺', `Aracın toplam gideri, ${L.num(r.other)} ₺ yakıt dışı`) : ''}
  </ul></form>`;
  $('#x', d).onclick = () => shut(d); $$('[data-y]', d).forEach(b => b.onclick = () => { review(+b.dataset.y); d.scrollTop = 0; });
  d.onclose = () => { d.innerHTML = ''; if (tab === 'ozet') go(() => {}, 'fade', false); };
  if (!d.open) d.showModal(); d.scrollTop = 0;
  if (yearMark(y, r.open) > (cfg.yearSeen ?? 0)) { cfg.yearSeen = yearMark(y, r.open); saveCfg(); }
}
async function drop(e, d) {
  const blob = e.photo && !demo ? await db.photo(e.id) : null;
  if (!demo) await db.removeEntry(e.id);
  all = all.filter(x => x.id !== e.id); shut(d); go(() => {}, 'fade', false);
  toast('Kayıt silindi', async () => { if (!demo) await db.saveEntry(e, blob); all.push(e); go(() => {}, 'fade', false); });
}

/* ---------- Dolum formu ---------- */
function form(e, openCamera) {
  const d = $('#sheet'), old = !!e, v = car(), lastKm = mine().filter(x => x.km != null).at(-1)?.km;
  e ??= { id: uid(), vid: v.id, fuel: v.fuel, full: true, date: null, station: cfg.brand };
  let photo = null, touched = false, job = 0;
  d.innerHTML = `<form novalidate><header><button type="button" id="x">Vazgeç</button><h2 id="sheet-title">${old ? 'Kaydı düzenle' : 'Yakıt ekle'}</h2><span style="min-width:44px"></span></header>
  <button type="button" class="btn" id="cam">${CAMERA}${e.photo ? 'Fişi değiştir' : 'Fişi fotoğraftan oku'}</button><input type="file" id="pic" accept="image/*" hidden><div id="shot"></div>
  <label class="money" for="tl">Tutar<span><input id="tl" inputmode="decimal" placeholder="0" autocomplete="off" value="${e.tl ? esc(show(e.tl)) : ''}">₺</span></label>
  <div class="quick num">${[500, 1000, 1500, 2000].map(n => `<button type="button" data-q="${n}">${L.num(n)}</button>`).join('')}</div>
  <label>Kilometre göstergesi<input id="km" class="num" inputmode="numeric" autocomplete="off" placeholder="${lastKm != null ? 'Son kayıt ' + L.num(lastKm) : 'Örnek: 48250'}" value="${e.km ?? ''}"></label>
  <div class="two"><label>Litre fiyatı (₺)<input id="price" class="num" inputmode="decimal" autocomplete="off" value="${e.price ? esc(show(e.price)) : ''}"></label><label>Litre<input id="lt" class="num" inputmode="decimal" autocomplete="off" value="${e.lt ? esc(show(e.lt, 3)) : ''}"></label></div>
  <p class="note" id="hint" style="margin-top:-6px"></p>
  <label class="check"><span>Depo doldu<small>Tüketim hesabını kesinleştirir</small></span><input type="checkbox" id="full" ${e.full ? 'checked' : ''}></label>
  <div class="two"><label>Yakıt<select id="fuel">${Object.entries(FUEL).map(([k, n]) => `<option value="${k}" ${k === e.fuel ? 'selected' : ''}>${n}</option>`).join('')}</select></label><label>İstasyon<input id="station" list="stations" autocomplete="off" value="${esc(e.station)}" maxlength="40"></label></div>
  <datalist id="stations">${[...new Set([...all.map(x => x.station).filter(Boolean), ...brands()])].map(s => `<option>${esc(s)}</option>`).join('')}</datalist>
  <label>Tarih ve saat<input type="datetime-local" id="date" value="${e.date ?? L.localISO()}"></label>
  <label>Not<input id="note" autocomplete="off" value="${esc(e.note)}" maxlength="120"></label>
  <p class="err" id="err" role="alert"></p><button class="btn go">Kaydet</button>${old ? '<button type="button" class="btn bad" id="del">Kaydı sil</button>' : ''}</form>`;
  const f = id => $('#' + id, d), val = id => L.parseNum(f(id).value), put = (id, n, dig = 2) => f(id).value = !n ? '' : id === 'price' ? n.toFixed(2).replace('.', ',') : show(n, dig);
  let auto = !old;                                  // litre fiyatı hâlâ listeden mi geliyor
  const listed = () => priceOf(f('fuel').value, f('station').value);
  const hint = () => { const p = listed(); f('hint').textContent = !auto ? '' : !p ? 'Bu yakıt için liste fiyatı yok. Fişteki fiyatı yaz.' : p.own ? 'Fiyat son kaydından. Değiştiyse düzelt.' : `${p.brand ? p.brand + ' için EPDK fiyatı' : 'EPDK il ortancası'}. Fişte farklıysa düzelt.`; };
  const refill = () => { if (auto) put('price', listed()?.v); if (val('tl') && val('price')) put('lt', val('tl') / val('price')); hint(); };
  if (!old) refill();
  f('tl').oninput = () => { const t = val('tl'), p = val('price'); put('lt', t && p ? t / p : null); };
  f('price').oninput = () => { auto = false; hint(); const t = val('tl'), p = val('price'); if (t && p) put('lt', t / p); };
  f('lt').oninput = () => { const t = val('tl'), l = val('lt'), p = val('price'); auto = false; hint(); if (t && l) put('price', t / l); else if (l && p) put('tl', l * p); };
  f('fuel').onchange = refill; f('station').oninput = () => auto && refill();
  f('date').oninput = () => touched = true;
  $$('[data-q]', d).forEach(b => b.onclick = () => { f('tl').value = show(+b.dataset.q); f('tl').oninput(); });
  f('x').onclick = () => shut(d);
  d.onclose = () => { job = -1; d.innerHTML = ''; };
  f('cam').onclick = () => f('pic').click();
  const frame = (src, text, prog) => { f('shot').innerHTML = `<div class="shot"><img alt="Fiş" src="${src}"><div><span></span>${prog != null ? `<progress max="1" value="${prog}"></progress>` : ''}</div></div>`; $('span', f('shot')).textContent = text; };
  if (e.photo) db.photo(e.id).then(b => b && f('shot') && !photo && frame(URL.createObjectURL(b), 'Kayıtlı fiş'));

  f('pic').onchange = async ev => {
    const file = ev.target.files[0]; ev.target.value = ''; if (!file) return;
    const me = ++job; let src;
    try {
      const img = await loadImage(file); photo = await thumbnail(img); if (me !== job) return;
      src = URL.createObjectURL(photo); frame(src, 'Fiş okunuyor', 0);
      const text = await readText(img, p => { const b = me === job && $('progress', f('shot')); if (b) b.value = p; });
      if (me !== job) return;
      const guess = parseReceipt(text), kindOf = guess.fuel ?? f('fuel').value, r = parseReceipt(text, priceOf(kindOf, guess.station)?.v ?? null);
      if (r.fuel) f('fuel').value = r.fuel;
      if (r.station) f('station').value = r.station;
      if (r.tl) put('tl', r.tl);
      if (r.price) { auto = false; put('price', r.price); } 
      if (r.lt) put('lt', r.lt, 3); else if (r.tl) refill();
      if (r.km && !f('km').value) f('km').value = r.km;
      if (r.date) { f('date').value = L.localISO(r.date); touched = true; }
      hint();
      frame(src, r.sure ? 'Fiş okundu: litre × fiyat, tutarla uyuşuyor. Kilometreyi ekle.' : r.tl ? 'Tutar okundu ama litre ve fiyat doğrulanamadı. Fişle karşılaştır.' : 'Rakamlar okunamadı. Fişi düz ve yakından çek ya da elle gir. Fotoğraf kayda eklenecek.');
      if (r.tl && !f('km').value) f('km').focus();
    } catch (x) { if (me === job) src ? frame(src, 'Fiş okunamadı, elle girebilirsin. Fotoğraf kayda eklenecek.') : toast(x.message); }
  };

  let warned = null;
  $('form', d).onsubmit = async ev => {
    ev.preventDefault();
    const n = { ...e, tl: val('tl'), lt: val('lt'), price: val('price'), km: f('km').value.trim() ? L.parseNum(f('km').value, false) : null, full: f('full').checked, fuel: f('fuel').value,
      station: f('station').value.trim(), note: f('note').value.trim(), date: old || touched ? f('date').value : L.localISO(), photo: !!photo || !!e.photo };
    const err = (m, id) => { f('err').textContent = m; f(id)?.focus(); };
    if (!n.tl) return err('Tutarı gir.', 'tl');
    if (!n.lt || !n.price) return err('Litre fiyatını ya da litreyi gir.', 'price');
    if (!n.date || new Date(n.date) > Date.now() + L.DAY) return err('Tarih gelecekte olamaz.', 'date');
    n.tl = L.round(n.tl); n.lt = L.round(n.lt, 3); n.price = L.round(n.price);
    const km = L.kmProblem(mine(), n);
    if (km && (/olamaz/.test(km) || warned !== n.km)) { warned = n.km; return err(km + (/olamaz/.test(km) ? '' : ' Doğruysa yeniden Kaydet\'e bas.'), 'km'); }
    if (n.km == null && warned !== 'yok') { warned = 'yok'; return err('Kilometre boş. Tüketim hesabı için gerekli. Yine de kaydetmek için yeniden bas.', 'km'); }
    try { if (!demo) await db.saveEntry(n, photo); } catch { return err('Kayıt telefona yazılamadı. Depolama alanını kontrol et.'); }
    all = all.filter(x => x.id !== n.id).concat(n); shut(d); go(() => pick = null, 'fade');
    const a = C.anomaly(mine()); toast(a && car().seen !== a.end ? 'Kaydedildi. Tüketimde artış var, Özet\'e bak' : 'Kaydedildi');
    if (!demo) navigator.storage?.persist?.();
  };
  if (old) f('del').onclick = () => drop(e, d);
  d.showModal(); d.scrollTop = 0;
  if (openCamera) f('pic').click(); else if (!old) f('tl').focus();
}
const show = (n, d = 2) => String(L.round(n, d)).replace('.', ',');

/* ---------- Örnek veri ---------- */
function startDemo() {
  real = cfg; cfg = structuredClone(cfg); demo = true; all = []; const now = new Date(), names = ['Opet', 'Shell', 'Petrol Ofisi', 'BP'];
  let km = 41870, price = 55, r = 7; const rnd = () => (r = r * 16807 % 2147483647) / 2147483647;
  for (let day = 395; day >= 1; day -= 8 + Math.floor(rnd() * 5)) {
    const dt = new Date(+now - day * L.DAY); dt.setHours(9 + Math.floor(rnd() * 10), 15);
    const way = 420 + Math.round(rnd() * 190), p = L.round(price + (395 - day) / 395 * 19.5), lt = L.round(way * (6.7 + rnd() * 1.1 + (dt.getMonth() < 2 || dt.getMonth() > 10 ? .6 : 0)) / 100); km += way;
    all.push({ id: 'd' + day, vid: car().id, date: L.localISO(dt), tl: L.round(lt * p), lt, price: p, km, full: true, fuel: 'benzin', station: names[Math.floor(rnd() * 4)], note: '' });
  }
  const add = n => C.isoDay(new Date(+now + n * L.DAY)), cost = (cat, tl, day, note = '') => all.push({ id: 'g' + cat, vid: car().id, cat, tl, date: L.localISO(new Date(+now - day * L.DAY)), note });
  const top = L.byDate(all).at(-1); Object.assign(top, { lt: L.round(top.lt * 1.24), tl: L.round(top.tl * 1.24) });
  car().rem = { mtv: { since: C.isoDay(now), paid: [] }, muayene: add(212), sigorta: add(18), kasko: add(140), yag: { date: null, km: Math.ceil((km + 1400) / 100) * 100 } };
  cost('lastik', 14800, 41, '4 yaz lastiği'); cost('yag', 5200, 170); cost('otopark', 640, 9);
  go(() => {}, 'fade'); toast('Örnek veriler açık, kaydedilmez');
}

/* ---------- Kabuk ---------- */
function render(enter = false) {
  $('#view').classList.toggle('enter', enter);
  ({ ozet, gecmis, ayar })[tab]();
  $$('#tabs [data-tab]').forEach(b => b.toggleAttribute('aria-current', b.dataset.tab === tab));
  if ($('#cfuel')) $('#cfuel').onchange = e => { car().fuel = e.target.value; saveCfg(); render(); };
  if ($('#city')) $('#city').onchange = e => { cfg.city = +e.target.value; saveCfg(); render(); };
  if ($('#car')) $('#car').onchange = e => { cfg.active = e.target.value; pick = null; saveCfg(); render(); };
}
document.addEventListener('click', ev => {
  const b = ev.target.closest('button'); if (!b) return; const s = b.dataset;
  if (s.tab || s.go) { const to = s.tab ?? s.go, T = ['ozet', 'gecmis', 'ayar']; if (to !== tab) go(() => { tab = to; scrollTo(0, 0); }, T.indexOf(to) > T.indexOf(tab) ? 'fwd' : 'back'); else scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' }); }
  else if (b.id === 'add') form();
  else if ('add' in s) form(null, s.add === 'photo');
  else if (s.kind) { if (s.kind !== kind) go(() => { kind = s.kind; pick = null; }); }
  else if (s.b) go(() => pick = +s.b, 'fade', false);
  else if ('setup' in s) setup();
  else if ('later' in s) { car().later = true; saveCfg(); go(() => {}, 'fade', false); }
  else if (s.seen) { car().seen = +s.seen; saveCfg(); go(() => {}, 'fade', false); }
  else if (s.care) careDone(s.care);
  else if (s.year) review(+s.year);
  else if ('newcost' in s) costForm();
  else if (s.cost) costForm(all.find(e => e.id === s.cost));
  else if (s.edit) form(all.find(e => e.id === s.edit));
  else if ('demo' in s) startDemo();
});
addEventListener('resize', () => tab === 'ozet' && !$('#sheet').open && render());

async function loadPrices() {
  try {
    const r = await fetch('data/prices.json', { cache: 'no-cache' }); if (!r.ok) throw 0;
    prices = await r.json(); if (!demo) db.set('prices', prices);
  } catch { prices ??= await db.get('prices').catch(() => null); }
}
async function load() { cfg = { ...cfg, ...await db.get('settings') }; all = await db.entries(); }
document.addEventListener('visibilitychange', async () => { if (!document.hidden) { await loadPrices(); if (!$('#sheet').open && tab !== 'ayar') render(); } });

try { await load(); } catch { toast('Bu tarayıcı kayıt tutmaya izin vermiyor'); }
await loadPrices(); render(true);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
