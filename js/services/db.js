// Stockage local IndexedDB minimal (clé → valeur par magasin). Tout reste sur l'appareil.

const DB_NAME = 'journal-de-bord';
const DB_VERSION = 1;
export const STORES = ['kv', 'cards', 'errors', 'log'];

let dbPromise;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of ['kv', 'cards', 'errors']) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s);
      if (!db.objectStoreNames.contains('log')) db.createObjectStore('log', { autoIncrement: true });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx(store, mode, fn) {
  return open().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    const out = fn(s);
    t.oncomplete = () => resolve(out?.result ?? out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  }));
}

export const get = (store, key) => tx(store, 'readonly', s => s.get(key));
export const put = (store, key, value) => tx(store, 'readwrite', s => (store === 'log' ? s.add(value) : s.put(value, key)));
export const del = (store, key) => tx(store, 'readwrite', s => s.delete(key));
export const clear = store => tx(store, 'readwrite', s => s.clear());

/** Écrit plusieurs paires [clé, valeur] dans une seule transaction. */
export const putMany = (store, entries) => tx(store, 'readwrite', s => { for (const [k, v] of entries) s.put(v, k); });

/** Lit tout un magasin sous forme d'objet { clé: valeur } (ou tableau pour le journal). */
export function getAll(store) {
  return open().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(store, 'readonly');
    const s = t.objectStore(store);
    const out = store === 'log' ? [] : {};
    const req = s.openCursor();
    req.onsuccess = () => {
      const c = req.result;
      if (!c) return resolve(out);
      if (Array.isArray(out)) out.push(c.value); else out[c.key] = c.value;
      c.continue();
    };
    req.onerror = () => reject(req.error);
  }));
}

/** Demande au navigateur de ne pas effacer les données (utile sur iOS). */
export async function persist() {
  try { return await navigator.storage?.persist?.(); } catch { return false; }
}
