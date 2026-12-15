// Service worker : l'application fonctionne entièrement hors ligne après la première visite.
// La liste SHELL et VERSION sont générées par tools/build-sw.mjs.
const VERSION = '35b490b261';
const SHELL = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "css/app.css",
  "js/app.js",
  "js/core/check.js",
  "js/core/exercises.js",
  "js/core/fsrs.js",
  "js/core/grammar.js",
  "js/core/progress.js",
  "js/core/session.js",
  "js/core/stats.js",
  "js/core/text.js",
  "js/services/content.js",
  "js/services/db.js",
  "js/services/speech.js",
  "js/services/state.js",
  "js/services/web.js",
  "js/ui/dom.js",
  "js/ui/flows.js",
  "js/ui/fx.js",
  "js/ui/icons.js",
  "js/ui/player.js",
  "js/ui/router.js",
  "js/ui/screens/grammar.js",
  "js/ui/screens/path.js",
  "js/ui/screens/practice.js",
  "js/ui/screens/profile.js",
  "js/ui/screens/today.js",
  "js/ui/screens/unit.js",
  "js/ui/screens/words.js",
  "icons/icon.svg",
  "icons/apple-touch-icon.png",
  "icons/icon-192.png",
  "data/curriculum.json",
  "data/units/a0.json",
  "data/units/a1.json",
  "data/units/index.json",
  "data/grammar/points.json",
  "data/lexicon/wordlists.json",
  "data/lexicon/forms.json"
];
const CACHE = `jdb-${VERSION}`;
const DATA = 'jdb-data-v1';   // phrases et phonétique, mises en cache au premier usage

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('jdb-') && k !== CACHE && k !== DATA).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;   // API et audio externes : réseau direct

  const isBigData = /\/data\/(sentences|lexicon\/ipa)/.test(url.pathname);
  if (isBigData) {
    // Cache d'abord (fichiers stables), réseau sinon.
    event.respondWith(caches.open(DATA).then(async c => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) c.put(req, res.clone());
      return res;
    }));
    return;
  }
  // Coquille : cache d'abord, avec mise à jour en arrière-plan (stale-while-revalidate).
  event.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(req, { ignoreSearch: true });
    const net = fetch(req).then(res => { if (res.ok) c.put(req, res.clone()); return res; }).catch(() => null);
    if (hit) { event.waitUntil(net); return hit; }
    const res = await net;
    if (res) return res;
    if (req.mode === 'navigate') return c.match('./');
    return new Response('Hors ligne', { status: 503 });
  }));
});
