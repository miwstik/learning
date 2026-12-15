// Mes mots : tout le vocabulaire appris, sa solidité en mémoire, et une fiche par mot
// (prononciations, exemples natifs, définitions anglaises, liens utiles).

import { html, raw, mount, $, $$, sheet, toast, confirmBox } from '../dom.js';
import { icon, flag } from '../icons.js';
import { bindSay } from '../player.js';
import { DAY, isMature } from '../../core/fsrs.js';
import { tokenize } from '../../core/text.js';
import * as C from '../../services/content.js';
import * as speech from '../../services/speech.js';
import * as web from '../../services/web.js';
import { state, addCustomWord, removeCard } from '../../services/state.js';
import { startReview } from '../flows.js';

let filter = 'all';
let query = '';

function strength(c) {
  // Stabilité de 0 à ~180 jours ramenée sur 5 crans (échelle logarithmique).
  const s = c.s ?? 0;
  return Math.max(0, Math.min(5, Math.round(Math.log2(1 + s) * 0.75)));
}
function dueText(c) {
  const d = Math.round((c.due - Date.now()) / DAY);
  if (c.due <= Date.now()) return 'à réviser';
  if (d <= 0) return 'aujourd’hui';
  if (d === 1) return 'demain';
  if (d < 31) return `dans ${d} j`;
  return `dans ${Math.round(d / 30)} mois`;
}

function entries() {
  return Object.values(state.cards)
    .filter(c => c.id.startsWith('v:'))
    .map(c => ({ c, v: C.itemForCard(c.id, state.custom) }))
    .filter(x => x.v);
}

export function renderWords(view) {
  const all = entries();
  const mature = all.filter(x => isMature(x.c)).length;
  const grammar = Object.keys(state.cards).filter(id => id.startsWith('g:')).length;
  mount(view, html`
    <a class="back" href="#/pratique">${icon('back')} Pratique</a>
    <section class="page words">
      <header class="head">
        <div class="head-row"><h1 class="h1">Mes mots</h1><button class="btn small ghost" data-add>${icon('plus')} Ajouter</button></div>
        <p class="muted small" style="margin-top:.4rem">${all.length} mots et expressions · ${mature} bien ancrés · ${grammar} phrases de grammaire en révision</p>
      </header>
      <div class="search">
        ${icon('search')}<input type="search" placeholder="Chercher en anglais ou en français" value="${query}" lang="en" autocapitalize="off" autocorrect="off">
      </div>
      <div class="chips">${[['all', 'Tous'], ['due', 'À réviser'], ['weak', 'Fragiles'], ['strong', 'Ancrés']].map(([k, l]) => html`<button class="chip ${filter === k ? 'on' : ''}" data-f="${k}">${l}</button>`)}</div>
      <button class="btn block" data-review>${icon('cards')} Réviser maintenant</button>
      <p class="lookup-row"></p>
      <ul class="card list word-list"></ul>
    </section>`);
  const list = $('.word-list', view);
  const draw = () => {
    const q = query.trim().toLowerCase();
    let rows = all;
    if (filter === 'due') rows = rows.filter(x => x.c.due <= Date.now());
    if (filter === 'weak') rows = rows.filter(x => (x.c.s ?? 0) < 7);
    if (filter === 'strong') rows = rows.filter(x => isMature(x.c));
    if (q) rows = rows.filter(x => x.v.en.toLowerCase().includes(q) || x.v.fr.toLowerCase().includes(q));
    rows.sort((a, b) => a.v.en.localeCompare(b.v.en));
    mount(list, rows.length ? html`${rows.map(({ c, v }) => html`<li><button class="word-row" data-id="${c.id}">
        <span class="wr-main"><b lang="en">${v.en}</b><small>${v.fr}</small></span>
        <span class="wr-side"><span class="pips" title="Solidité en mémoire">${[1, 2, 3, 4, 5].map(k => html`<i class="${k <= strength(c) ? 'on' : ''}"></i>`)}</span><small>${dueText(c)}</small></span>
      </button></li>`)}` : html`<li class="empty muted">${all.length ? 'Aucun mot ne correspond.' : 'Aucun mot pour l’instant : termine l’étape Vocabulaire d’une unité pour commencer ta liste.'}</li>`);
    $$('[data-id]', list).forEach(b => b.onclick = () => wordSheet(b.dataset.id, () => renderWords(view)));
    const lk = $('.lookup-row', view);
    mount(lk, q && /^[a-z' -]+$/i.test(q) ? html`<button class="btn ghost small block" data-lookup>${icon('book')} « ${q} » dans le dictionnaire anglais</button>` : '');
    const lb = $('[data-lookup]', lk);
    if (lb) lb.onclick = () => lookupSheet(q);
  };
  const input = $('input', view);
  input.oninput = () => { query = input.value; draw(); };
  $$('[data-f]', view).forEach(b => b.onclick = () => { filter = b.dataset.f; renderWords(view); });
  $('[data-review]', view).onclick = () => startReview({ count: 30, ahead: true, done: () => renderWords(view) });
  $('[data-add]', view).onclick = () => addSheet(() => renderWords(view));
  draw();
}

/** Fiche détaillée d'un mot. */
export function wordSheet(id, onChange) {
  const v = C.itemForCard(id, state.custom);
  const c = state.cards[id];
  const s = sheet(html`
    <p class="word" lang="en">${v.en}</p>
    <p class="ipa"></p>
    <div class="audio-row">
      <button class="btn round" data-acc="us">${flag('us')}</button>
      <button class="btn round big" data-acc="">${icon('speaker')}</button>
      <button class="btn round" data-acc="uk">${flag('uk')}</button>
    </div>
    <p class="meaning">${v.fr}</p>
    ${v.note ? html`<p class="note">${v.note}</p>` : ''}
    ${v.ex ? html`<div class="example"><button class="say-line" data-line="${v.ex}">${icon('speaker')}</button><div><p lang="en">${v.ex}</p><p class="small muted">${v.exFr ?? ''}</p></div></div>` : ''}
    <h3>${icon('headphones')} Phrases de natifs</h3><ul class="examples native-ex"><li class="muted small">Recherche…</li></ul>
    <h3>${icon('book')} Dictionnaire anglais</h3><div class="dict"><button class="btn ghost small" data-dict>Voir les définitions (en ligne)</button></div>
    <p class="links small">
      <a href="https://youglish.com/search/${encodeURIComponent(v.en)}/english" target="_blank" rel="noopener">YouGlish</a>
      <a href="https://dictionary.cambridge.org/dictionary/english-french/${encodeURIComponent(v.en.replace(/ /g, '-'))}" target="_blank" rel="noopener">Cambridge</a>
      <a href="https://tatoeba.org/eng/sentences/search?query=${encodeURIComponent(v.en)}&from=eng&to=fra" target="_blank" rel="noopener">Tatoeba</a>
    </p>
    ${c ? html`<p class="small muted">Révisé ${c.reps} fois · ${c.lapses} oubli${c.lapses > 1 ? 's' : ''} · stabilité ${c.s ? c.s.toFixed(1) : 0} j · prochaine révision ${dueText(c)}.</p>` : ''}
    ${v.custom ? html`<button class="btn ghost small danger" data-del>Retirer ce mot</button>` : ''}
  `);
  const el = s.el;
  $$('[data-acc]', el).forEach(b => b.onclick = () => speech.speak(v.en, { accent: b.dataset.acc || undefined }));
  $$('[data-line]', el).forEach(b => b.onclick = () => speech.speak(b.dataset.line));
  speech.speak(v.en);
  C.ipaFor(v.en).then(ipa => { if (ipa) mount($('.ipa', el), ipa.us === ipa.uk ? html`${ipa.us}` : html`${flag('us')} ${ipa.us} ${flag('uk')} ${ipa.uk}`); }).catch(() => {});
  nativeExamples(v.en).then(list => {
    mount($('.native-ex', el), list.length ? html`${list.map(x => html`<li><button class="say-line" data-native="${x.i}">${icon('speaker')}</button><div><p lang="en">${x.e}</p><p class="small muted">${x.f}</p></div></li>`)}`
      : html`<li class="muted small">Aucune phrase trouvée à ton niveau.</li>`);
    $$('[data-native]', el).forEach(b => b.onclick = () => speech.playNative(list.find(x => String(x.i) === b.dataset.native)));
  });
  $('[data-dict]', el).onclick = () => showDict(v.en, $('.dict', el));
  const del = $('[data-del]', el);
  if (del) del.onclick = async () => {
    if (!(await confirmBox(`Retirer « ${v.en} » de tes mots ?`, { ok: 'Retirer', danger: true }))) return;
    await removeCard(id);
    s.close();
    onChange?.();
  };
  bindSay(el);
}

/** Phrases Tatoeba (audio natif) contenant le mot, dans les niveaux déjà atteints. */
async function nativeExamples(word) {
  const target = tokenize(word);
  const out = [];
  for (const l of C.getCurriculum().levels) {
    try {
      const list = await C.loadSentences(l.id);
      for (const s of list) {
        const toks = tokenize(s.e);
        if (target.every(t => toks.includes(t))) out.push(s);
        if (out.length >= 4) return out;
      }
    } catch { /* fichier pas encore en cache hors ligne */ }
    if (!state.progress.levels[l.id]?.done) break;
  }
  return out;
}

async function showDict(word, box) {
  mount(box, html`<p class="muted small">Recherche…</p>`);
  try {
    const d = await web.lookup(word);
    if (!d) return mount(box, html`<p class="small muted">Pas d'entrée pour « ${word} ».</p>`);
    mount(box, html`
      ${d.audio.length ? html`<div class="row wrap">${d.audio.map(a => html`<button class="btn ghost small" data-url="${a.url}">${icon('speaker')} ${a.uk ? 'UK' : a.us ? 'US' : 'natif'}</button>`)}</div>` : ''}
      ${d.meanings.map(m => html`<div class="dict-m"><i>${m.pos}</i><ol>${m.defs.map(x => html`<li lang="en">${x.def}${x.ex ? html`<br><small class="muted">“${x.ex}”</small>` : ''}</li>`)}</ol>
        ${m.syn.length ? html`<p class="small">Synonymes : <span lang="en">${m.syn.join(', ')}</span></p>` : ''}</div>`)}
      <p class="small muted">Source : Wiktionary via Free Dictionary API (CC BY-SA).</p>`);
    $$('[data-url]', box).forEach(b => b.onclick = () => speech.playUrl(b.dataset.url));
  } catch (e) { mount(box, html`<p class="small warn">${e.message}</p>`); }
}

function lookupSheet(word) {
  const s = sheet(html`<p class="word" lang="en">${word}</p><div class="dict"></div>
    <button class="btn ghost small" data-add>${icon('plus')} Ajouter à mes mots</button>`);
  showDict(word, $('.dict', s.el));
  $('[data-add]', s.el).onclick = () => { s.close(); addSheet(null, word); };
}

function addSheet(onDone, en = '') {
  const s = sheet(html`<h2 class="card-title">Nouveau mot</h2>
    <form class="form" data-form>
      <label>Anglais<input name="en" required lang="en" value="${en}" autocapitalize="off" autocorrect="off"></label>
      <label>Français<input name="fr" required></label>
      <label>Exemple (anglais, facultatif)<input name="ex" lang="en"></label>
      <label>Traduction de l'exemple (facultatif)<input name="exFr"></label>
      <button class="btn big block" type="submit">Ajouter</button>
    </form>`);
  $('[data-form]', s.el).onsubmit = async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const id = `v:${f.en.trim().toLowerCase()}`;
    if (state.cards[id]) { toast('Ce mot est déjà dans ta liste.'); return; }
    await addCustomWord({ en: f.en.trim(), fr: f.fr.trim(), ex: f.ex.trim() || null, exFr: f.exFr.trim() || null, note: 'ajouté par toi' });
    toast('Mot ajouté : il reviendra en révision.', 'good');
    s.close();
    onDone?.();
  };
}
