// Routeur par ancre (#/…) : fonctionne hors ligne et depuis n'importe quel hébergement statique.

const routes = [];
let notFound = () => {};

/** Déclare une route : motif « /unite/:id » → handler(params). */
export function route(pattern, handler) {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '/?$');
  routes.push({ re, keys, handler });
}
export const fallback = fn => { notFound = fn; };

export function current() {
  return location.hash.replace(/^#/, '') || '/';
}

export function dispatch() {
  const path = current();
  // Une feuille ouverte (fiche de mot…) ne doit pas survivre à un changement d'écran.
  document.querySelectorAll('.sheet-wrap').forEach(w => w.remove());
  for (const r of routes) {
    const m = path.match(r.re);
    if (m) return r.handler(Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])), path);
  }
  notFound(path);
}

export function go(hash) {
  if (location.hash === hash) dispatch();
  else location.hash = hash;
}

export function start() {
  addEventListener('hashchange', dispatch);
  dispatch();
}
