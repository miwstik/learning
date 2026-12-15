// Point d'entrée : chargement du contenu et de l'état, navigation, service worker.

import { html, mount, $, $$ } from './ui/dom.js';
import { icon } from './ui/icons.js';
import { route, fallback, start, current } from './ui/router.js';
import { bindSay } from './ui/player.js';
import * as C from './services/content.js';
import { loadState, tick, flushTime } from './services/state.js';
import { renderToday } from './ui/screens/today.js';
import { renderMap } from './ui/screens/map.js';
import { renderUnit, renderStep } from './ui/screens/unit.js';
import { renderChest } from './ui/screens/chest.js';
import { renderAtelier } from './ui/screens/atelier.js';
import { renderJournal, applyLook } from './ui/screens/journal.js';
import { renderWhy, renderPoint } from './ui/screens/grammar.js';

const TABS = [
  ['#/', 'compass', 'Cap'],
  ['#/carte', 'map', 'Carte'],
  ['#/coffre', 'chest', 'Coffre'],
  ['#/atelier', 'anchor', 'Atelier'],
  ['#/journal', 'book', 'Journal'],
];

const view = () => $('#view');

function setTab(hash) {
  const base = '#/' + (hash.split('/')[1] ?? '');
  const active = base === '#/unite' || base === '#/pourquoi' ? '#/carte' : base;
  $$('#tabs a').forEach(a => a.setAttribute('aria-current', a.getAttribute('href') === active ? 'page' : 'false'));
}

function screen(fn) {
  return params => {
    window.scrollTo(0, 0);
    setTab('#' + current());
    const v = view();
    v.classList.remove('enter');
    void v.offsetWidth;
    v.classList.add('enter');
    fn(v, params);
    bindSay(v);
  };
}

async function boot() {
  mount($('#tabs'), html`${TABS.map(([href, ic, label]) => html`<a href="${href}">${icon(ic)}<span>${label}</span></a>`)}`);
  try {
    await Promise.all([C.loadCurriculum(), loadState()]);
    await Promise.all([C.loadAllLevels(), C.loadGrammar()]);
  } catch (e) {
    mount(view(), html`<section class="page"><h1 class="display">Avarie !</h1><p>Le contenu n'a pas pu être chargé (${e.message}). Vérifie ta connexion lors du premier lancement, puis recharge.</p></section>`);
    return;
  }
  applyLook();
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyLook);

  route('/', screen(v => renderToday(v)));
  route('/carte', screen(v => renderMap(v)));
  route('/unite/:id', screen((v, p) => renderUnit(v, p.id)));
  route('/unite/:id/:step', screen((v, p) => renderStep(v, p.id, p.step)));
  route('/pourquoi', screen(v => renderWhy(v)));
  route('/pourquoi/:id', screen((v, p) => renderPoint(v, p.id)));
  route('/coffre', screen(v => renderChest(v)));
  route('/atelier', screen(v => renderAtelier(v)));
  route('/journal', screen(v => renderJournal(v)));
  fallback(() => { location.hash = '#/'; });
  start();
  document.body.classList.remove('booting');

  // Temps de pratique : on compte les interactions réelles.
  for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => tick(), { passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) flushTime(); });

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(err => console.warn('Service worker :', err));
  }
}

boot();
