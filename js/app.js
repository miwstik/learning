// Point d'entrée : chargement du contenu et de l'état, navigation, service worker.

import { html, mount, $, $$ } from './ui/dom.js';
import { icon } from './ui/icons.js';
import { route, fallback, start, current } from './ui/router.js';
import { bindSay } from './ui/player.js';
import { transition } from './ui/fx.js';
import * as C from './services/content.js';
import { loadState, tick, flushTime } from './services/state.js';
import { renderToday } from './ui/screens/today.js';
import { renderPath } from './ui/screens/path.js';
import { renderUnit, renderStep } from './ui/screens/unit.js';
import { renderWords } from './ui/screens/words.js';
import { renderPractice } from './ui/screens/practice.js';
import { renderProfile, applyLook } from './ui/screens/profile.js';
import { renderWhy, renderPoint } from './ui/screens/grammar.js';

const TABS = [
  ['#/', 'today', 'Aujourd’hui'],
  ['#/parcours', 'route', 'Parcours'],
  ['#/pratique', 'target', 'Pratique'],
  ['#/profil', 'user', 'Profil'],
];
// Écrans secondaires rattachés à un onglet.
const PARENT = { '#/unite': '#/parcours', '#/pourquoi': '#/parcours', '#/mots': '#/pratique' };

const view = () => $('#view');

function setTab(hash) {
  const base = '#/' + (hash.split('/')[1] ?? '');
  const active = PARENT[base] ?? base;
  const i = TABS.findIndex(([href]) => href === active);
  $('#tabs').style.setProperty('--i', String(Math.max(0, i)));
  $$('#tabs a').forEach(a => a.setAttribute('aria-current', a.getAttribute('href') === active ? 'page' : 'false'));
}

let first = true;
function screen(fn) {
  return params => {
    const draw = () => {
      window.scrollTo(0, 0);
      setTab('#' + current());
      const v = view();
      v.classList.remove('enter');
      void v.offsetWidth;
      v.classList.add('enter');
      const r = fn(v, params);
      bindSay(v);
      return r;
    };
    // Pas de transition au tout premier affichage ni quand un exercice est ouvert.
    if (first || document.body.classList.contains('in-player')) { first = false; return draw(); }
    transition(draw);
  };
}

async function boot() {
  mount($('#tabs'), html`${TABS.map(([href, ic, label]) => html`<a href="${href}">${icon(ic)}<span>${label}</span></a>`)}`);
  try {
    await Promise.all([C.loadCurriculum(), loadState()]);
    await Promise.all([C.loadAllLevels(), C.loadGrammar()]);
  } catch (e) {
    mount(view(), html`<section class="page boot-screen"><h1 class="h1">Chargement impossible</h1><p class="muted">Le contenu n'a pas pu être chargé (${e.message}). Vérifie ta connexion lors du premier lancement, puis recharge.</p></section>`);
    return;
  }
  applyLook();
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyLook);

  route('/', screen(v => renderToday(v)));
  route('/parcours', screen(v => renderPath(v)));
  route('/unite/:id', screen((v, p) => renderUnit(v, p.id)));
  route('/unite/:id/:step', screen((v, p) => renderStep(v, p.id, p.step)));
  route('/pourquoi', screen(v => renderWhy(v)));
  route('/pourquoi/:id', screen((v, p) => renderPoint(v, p.id)));
  route('/pratique', screen(v => renderPractice(v)));
  route('/mots', screen(v => renderWords(v)));
  route('/profil', screen(v => renderProfile(v)));
  // Anciennes adresses (favoris, écran d'accueil) : redirigées vers les nouveaux écrans.
  const moved = { '/carte': '#/parcours', '/atelier': '#/pratique', '/coffre': '#/mots', '/journal': '#/profil' };
  for (const [from, to] of Object.entries(moved)) route(from, () => location.replace(to));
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
