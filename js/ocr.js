// Fiş okuma tamamen telefonda çalışır; fotoğraf hiçbir sunucuya gönderilmez.
let worker;
const url = p => new URL(p, document.baseURI).href;
const script = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('Okuma motoru yüklenemedi')); document.head.append(s); });

export async function loadImage(file) {
  const img = new Image(); img.src = URL.createObjectURL(file);
  try { await img.decode(); } catch { throw new Error('Bu görsel açılamadı'); } finally { setTimeout(() => URL.revokeObjectURL(img.src), 1e4); }
  return img;
}
const draw = (img, side) => {
  const k = side / Math.max(img.naturalWidth, img.naturalHeight), c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  c.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0, c.width, c.height);
  return c;
};
export const thumbnail = img => new Promise(ok => draw(img, Math.min(1280, Math.max(img.naturalWidth, img.naturalHeight))).toBlob(ok, 'image/jpeg', .72));

// Yerel eşikleme: gölgeli ve soluk termal kâğıtta yazıyı zeminden ayırır.
function binarize(c) {
  const g = c.getContext('2d'), { width: w, height: h } = c, im = g.getImageData(0, 0, w, h), d = im.data;
  const L = new Float32Array(w * h), I = new Float64Array((w + 1) * (h + 1));
  for (let i = 0; i < w * h; i++) L[i] = d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11;
  for (let y = 0; y < h; y++) for (let x = 0, r = 0; x < w; x++) { r += L[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + r; }
  const R = Math.round(Math.max(w, h) / 60);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = Math.max(0, x - R), b = Math.min(w, x + R + 1), t = Math.max(0, y - R), u = Math.min(h, y + R + 1), W = w + 1;
    const m = (I[u * W + b] - I[t * W + b] - I[u * W + a] + I[t * W + a]) / ((b - a) * (u - t));
    const v = Math.max(0, Math.min(255, 255 + (L[y * w + x] - m * .93) * 5)), i = (y * w + x) * 4;
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  g.putImageData(im, 0, 0); return c;
}

export async function readText(img, onProgress) {
  if (!worker) {
    if (!window.Tesseract) await script(url('vendor/tesseract.min.js'));
    worker = await window.Tesseract.createWorker('tur', 1, {
      workerPath: url('vendor/worker.min.js'), corePath: url('vendor/tesseract-core-simd-lstm.wasm.js'), langPath: url('vendor').replace(/\/$/, ''),
      workerBlobURL: false, logger: m => m.status === 'recognizing text' && onProgress?.(m.progress),
    });
    await worker.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' });
  }
  const { data } = await worker.recognize(binarize(draw(img, 2000)));
  return data.text;
}
