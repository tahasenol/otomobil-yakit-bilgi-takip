// Kayıtlar ve fiş fotoğrafları yalnızca bu telefonda, IndexedDB içinde durur.
const open = new Promise((ok, no) => {
  const r = indexedDB.open('yakit-takip', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('entries', { keyPath: 'id' }); r.result.createObjectStore('photos'); r.result.createObjectStore('kv'); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
async function tx(stores, mode, fn) {
  const t = (await open).transaction(stores, mode);
  const req = fn(t);
  return new Promise((ok, no) => { t.oncomplete = () => ok(req?.result); t.onerror = t.onabort = () => no(t.error); });
}
export const entries = () => tx('entries', 'readonly', t => t.objectStore('entries').getAll());
export const saveEntry = (e, photo) => tx(['entries', 'photos'], 'readwrite', t => {
  t.objectStore('entries').put(e);
  if (photo) t.objectStore('photos').put(photo, e.id); else if (!e.photo) t.objectStore('photos').delete(e.id);
});
export const removeEntry = id => tx(['entries', 'photos'], 'readwrite', t => { t.objectStore('entries').delete(id); t.objectStore('photos').delete(id); });
export const photo = id => tx('photos', 'readonly', t => t.objectStore('photos').get(id));
export const get = k => tx('kv', 'readonly', t => t.objectStore('kv').get(k));
export const set = (k, v) => tx('kv', 'readwrite', t => t.objectStore('kv').put(v, k));
export const replaceAll = (list, settings) => tx(['entries', 'photos', 'kv'], 'readwrite', t => {
  t.objectStore('entries').clear(); t.objectStore('photos').clear();
  list.forEach(e => t.objectStore('entries').put(e)); t.objectStore('kv').put(settings, 'settings');
});
