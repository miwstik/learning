// Pratique : entraînement libre en dehors du parcours (révisions, erreurs, écoute, oral,
// traduction, écriture libre, conversation avec Claude, immersion, mes mots).

import { html, mount, $, $$, sheet, toast, plural } from '../dom.js';
import { icon } from '../icons.js';
import { runPlayer, describe, answerOf } from '../player.js';
import { shuffle } from '../../core/exercises.js';
import { currentTarget } from '../../core/progress.js';
import * as C from '../../services/content.js';
import * as web from '../../services/web.js';
import { state, saveWriting, addMinutes, recordError } from '../../services/state.js';
import { dueCards, reefList, startReview, startReefs, startListening, startSpeaking, comprehensibleSentences } from '../flows.js';
import { renderMatches } from './unit.js';
import { go } from '../router.js';

const WRITING_PROMPTS = {
  a0: ['Présente-toi : nom, âge, nationalité, ville.', 'Décris 5 objets de ta chambre avec leur couleur.'],
  a1: ['Décris ta journée type.', 'Raconte ton dernier week-end en 5 phrases.', 'Écris un message à un ami pour l’inviter au café.'],
  a2: ['Raconte un voyage qui t’a marqué.', 'Écris un e-mail à un hôtel pour réserver une chambre.', 'Donne des conseils à quelqu’un qui veut apprendre ton métier.'],
  b1: ['Quels sont les avantages et inconvénients du télétravail ?', 'Raconte une erreur qui t’a appris quelque chose.', 'Écris une lettre de motivation courte pour le poste de tes rêves.'],
  b2: ['La technologie nous rend-elle plus seuls ? Argumente.', 'Rédige un e-mail formel pour signaler un problème à un fournisseur.', 'Si tu avais fait d’autres études, que serais-tu devenu ?'],
  c1: ['Rédige une critique nuancée d’un film ou d’un livre.', 'Écris un feedback constructif à un collègue.', 'Explique un concept de ton domaine à un non-spécialiste.'],
  c2: ['Écris une tribune de 300 mots sur un sujet qui te tient à cœur.', 'Réécris un paragraphe en trois registres : soutenu, neutre, familier.', 'Rédige un discours de 2 minutes pour un mariage ou un départ en retraite.'],
};

const ROLEPLAYS = [
  { lv: 'a0', topic: 'Rencontrer quelqu’un à une fête', g: 'be, présentations' },
  { lv: 'a1', topic: 'Commander dans un café à Londres', g: "I'd like, Can I have" },
  { lv: 'a1', topic: 'Demander son chemin à New York', g: 'impératif, prépositions' },
  { lv: 'a2', topic: 'Check-in à l’hôtel avec un problème de chambre', g: 'questions polies, could' },
  { lv: 'a2', topic: 'Chez le médecin', g: 'should, have to, present perfect' },
  { lv: 'b1', topic: 'Entretien d’embauche pour un poste dans ton domaine', g: 'present perfect, past simple' },
  { lv: 'b1', topic: 'Débat amical : vivre en ville ou à la campagne', g: 'opinion, accord, désaccord' },
  { lv: 'b2', topic: 'Négocier un salaire ou un délai', g: 'conditionnels, propositions' },
  { lv: 'b2', topic: 'Réunion d’équipe : un projet en retard', g: 'modaux au passé, hedging' },
  { lv: 'c1', topic: 'Donner un feedback difficile à un collègue', g: 'diplomatie, adoucisseurs' },
  { lv: 'c2', topic: 'Débat contradictoire sur un sujet de société', g: 'rhétorique, nuance' },
];

function reachedLevel() {
  const t = currentTarget(C.getCurriculum(), state.progress, C.isAvailable);
  return t.level ?? 'c2';
}

export function renderPractice(view) {
  const due = dueCards().length;
  const reefs = reefList();
  const lv = reachedLevel();
  const words = Object.keys(state.cards).filter(id => id.startsWith('v:')).length;
  const tiles = [
    ['why', 'help', '', 'Pourquoi ?', 'Fais expliquer une phrase'],
    ['reefs', 'refresh', 'pop', 'Mes erreurs', reefs.length ? plural(reefs.length, 'erreur') + ' à reprendre' : 'Aucune en attente'],
    ['listen', 'headphones', '', 'Dictées', 'Phrases de natifs'],
    ['speak', 'mic', 'pop', 'Répéter', 'Accent et rythme'],
    ['translate', 'translate', '', 'Traduire', 'Du français vers l’anglais'],
    ['pairs', 'ear', 'pop', 'Paires de sons', 'Muscler l’oreille'],
    ['write', 'pen', '', 'Écrire', 'Texte libre corrigé'],
    ['talk', 'chat', 'pop', 'Conversation', 'Jeux de rôle avec Claude'],
    ['words', 'book', '', 'Mes mots', plural(words, 'mot')],
    ['immersion', 'globe', 'pop', 'Immersion', 'Ressources gratuites'],
  ];
  mount(view, html`
    <section class="page practice">
      <header class="head">
        <p class="eyebrow">Entretenir</p>
        <h1 class="h1">Pratique</h1>
      </header>
      <button class="card review-card" data-go="review">
        <span class="eyebrow">Révisions</span>
        <span class="go">${icon('play')}</span>
        <span><span class="n">${due}</span> <span class="muted">${due ? (due > 1 ? 'cartes à revoir' : 'carte à revoir') : 'à jour'}</span></span>
        <span class="small muted">${due ? `Environ ${Math.max(1, Math.round(due * 0.25))} min` : 'Révision anticipée possible'}</span>
      </button>
      <div class="tiles-grid">${tiles.map(([k, ic, tone, t, d]) => html`<button class="tile-card" data-go="${k}"><span class="ico ${tone}">${icon(ic)}</span><span><b>${t}</b><small>${d}</small></span></button>`)}</div>
      ${reefs.length ? html`<div class="section-title"><h2>Erreurs récentes</h2><button data-go="reefs">Reprendre</button></div>
        <ul class="card list">${reefs.slice(0, 6).map(e => html`<li><div class="item"><span class="t"><b>${describe(e.item)}</b><small>→ <span lang="en">${answerOf(e.item)}</span></small></span>${e.count > 1 ? html`<span class="streak" style="height:28px;font-size:.78rem">×${e.count}</span>` : ''}</div></li>`)}</ul>` : ''}
    </section>`);
  const back = () => renderPractice(view);
  const actions = {
    review: () => startReview({ count: 30, ahead: true, done: back }),
    reefs: () => startReefs({ count: 12, done: back }),
    listen: () => startListening({ count: 10, done: back }),
    speak: () => startSpeaking({ count: 6, done: back }),
    translate: () => translateDrill(back),
    pairs: () => pairsDrill(back),
    why: () => whySheet(),
    write: () => writeSheet(lv),
    talk: () => talkSheet(lv),
    immersion: () => immersionSheet(lv),
    words: () => go('#/mots'),
  };
  $$('[data-go]', view).forEach(b => b.onclick = () => actions[b.dataset.go]());
}

async function translateDrill(back) {
  const list = (await comprehensibleSentences(10)).filter(s => s.f);
  if (!list.length) return toast('Termine le vocabulaire d’une unité pour débloquer le thème.');
  runPlayer({
    title: 'Thème', mode: 'free', onDone: back,
    items: list.map(s => ({ id: `tr:${s.e}`, t: 'type', instr: 'Traduis en anglais (plusieurs réponses sont possibles : si la tienne est juste, dis-le).', q: s.f, a: [s.e], lang: 'en' })),
  });
}

function pairsDrill(back) {
  const opened = C.allUnits().filter(u => state.progress.units[u.id]?.steps?.pron);
  const pairs = opened.flatMap(u => u.pron?.pairs ?? []);
  if (!pairs.length) return toast('Fais l’étape Prononciation d’une unité pour débloquer ce jeu.');
  const items = shuffle(pairs).slice(0, 12).map(([a, b], k) => {
    const target = Math.random() < 0.5 ? a : b;
    const opts = shuffle([a, b]);
    return { id: `pair:${a}/${b}`, t: 'mcq', instr: 'Quel mot entends-tu ?', q: null, audio: target, autoplay: true, opts, a: opts.indexOf(target) };
  });
  runPlayer({ title: 'Paires minimales', items, mode: 'free', onDone: back });
}

/** Applique la première suggestion de chaque erreur détectée. */
function corrected(text, matches) {
  let out = text;
  for (const m of [...matches].sort((a, b) => b.offset - a.offset)) {
    if (m.replacements[0] != null) out = out.slice(0, m.offset) + m.replacements[0] + out.slice(m.offset + m.length);
  }
  return out;
}

function whySheet() {
  const variant = state.settings.accent === 'uk' ? 'en-GB' : 'en-US';
  const s = sheet(html`
    <h2 class="card-title">Pourquoi ?</h2>
    <p class="small muted">Écris une phrase dont tu doutes, ou une phrase que tu sens juste sans savoir l'expliquer.</p>
    <textarea class="writing" rows="4" lang="en" spellcheck="false" placeholder="I live here since three years."></textarea>
    <input class="field" type="text" placeholder="Ton doute (facultatif) : since ou for ? I did ou I have done ?">
    <div class="row wrap">
      <button class="btn small" data-check>${icon('check')} Vérifier</button>
      <button class="btn ghost small" data-claude>${icon('copy')} Le pourquoi par Claude</button>
    </div>
    <div class="lt-out"></div>`, { wide: true });
  const el = s.el;
  const area = $('.writing', el);
  const doubt = $('.field', el);
  $('[data-check]', el).onclick = async () => {
    const text = area.value.trim();
    const out = $('.lt-out', el);
    if (!text) return area.focus();
    mount(out, html`<p class="muted">Vérification…</p>`);
    try {
      const matches = await web.grammarCheck(text, variant);
      const grammarIssues = matches.filter(m => m.replacements.length);
      mount(out, html`${renderMatches(text, matches)}
        ${matches.length ? html`<p class="small">Version proposée : <b lang="en">${corrected(text, matches)}</b></p>` : ''}
        <p class="small muted">LanguageTool signale les erreurs, mais n'explique pas toujours la logique et ne voit pas les tournures peu naturelles. Pour le vrai « pourquoi », demande à Claude.</p>`);
      if (grammarIssues.length) {
        // L'erreur rejoint « Mes erreurs » : il faudra retrouver la phrase correcte plus tard.
        await recordError({
          id: `why:${text.toLowerCase().replace(/\s+/g, ' ').slice(0, 80)}`, t: 'type', instr: 'Corrige cette phrase.',
          q: text, a: [corrected(text, matches)], lang: 'en', why: grammarIssues.map(m => m.message).join(' '),
        }, text);
        toast('Phrase ajoutée à tes erreurs : tu la recorrigeras plus tard.');
      }
    } catch (e) { mount(out, html`<p class="warn small">${e.message}</p>`); }
  };
  $('[data-claude]', el).onclick = async () => {
    const text = area.value.trim();
    if (!text) return area.focus();
    const ok = await web.askClaude(web.whyPrompt({ text, doubt: doubt.value.trim() }));
    toast(ok ? 'Prompt copié : colle-le dans Claude.' : 'Copie impossible.');
  };
}

function writeSheet(lv) {
  const prompts = Object.entries(WRITING_PROMPTS).filter(([k]) => k <= lv).flatMap(([, p]) => p).slice(-6);
  const variant = state.settings.accent === 'uk' ? 'en-GB' : 'en-US';
  const s = sheet(html`
    <h2 class="card-title">Écriture libre</h2>
    <p class="small muted">Idées de sujets (touche pour choisir) :</p>
    <div class="chips wrap">${prompts.map(p => html`<button class="chip" data-p="${p}">${p}</button>`)}</div>
    <p class="topic small"></p>
    <textarea class="writing" rows="9" lang="en" spellcheck="false" placeholder="Écris en anglais…"></textarea>
    <div class="row wrap">
      <button class="btn small" data-check>${icon('check')} Vérifier</button>
      <button class="btn ghost small" data-claude>${icon('copy')} Correction par Claude</button>
      <button class="btn ghost small" data-save>Enregistrer</button>
    </div>
    <div class="lt-out"></div>
    ${state.writings.length ? html`<details class="card"><summary>Mes écrits (${state.writings.length})</summary>
      <ul class="writings">${state.writings.slice(0, 30).map(w => html`<li><small class="muted">${new Date(w.t).toLocaleDateString('fr-FR')} · ${w.task ?? ''}</small><p lang="en">${w.text}</p></li>`)}</ul></details>` : ''}`, { wide: true });
  const el = s.el;
  let topic = '';
  const area = $('.writing', el);
  area.value = localStorage.getItem('draft:free') ?? '';
  area.oninput = () => localStorage.setItem('draft:free', area.value);
  $$('[data-p]', el).forEach(b => b.onclick = () => { topic = b.dataset.p; mount($('.topic', el), html`Sujet : <b>${topic}</b>`); });
  $('[data-check]', el).onclick = async () => {
    const out = $('.lt-out', el);
    if (!area.value.trim()) return;
    mount(out, html`<p class="muted">Vérification…</p>`);
    try { mount(out, renderMatches(area.value, await web.grammarCheck(area.value, variant))); }
    catch (e) { mount(out, html`<p class="warn small">${e.message}</p>`); }
  };
  $('[data-claude]', el).onclick = async () => {
    if (!area.value.trim()) return;
    const ok = await web.askClaude(web.correctionPrompt({ text: area.value, level: lv, task: topic, variant: state.settings.accent }));
    toast(ok ? 'Prompt copié : colle-le dans Claude.' : 'Copie impossible.');
  };
  $('[data-save]', el).onclick = async () => {
    if (!area.value.trim()) return;
    await saveWriting({ task: topic || 'Écriture libre', text: area.value.trim() });
    localStorage.removeItem('draft:free');
    toast('Texte enregistré.', 'good');
    s.close();
  };
}

function talkSheet(lv) {
  const list = ROLEPLAYS.filter(r => r.lv <= lv);
  const s = sheet(html`
    <h2 class="card-title">Conversation avec Claude</h2>
    <p class="small muted">Le prompt est copié : colle-le dans Claude. Avec l'appli Claude, tu peux même parler à voix haute en mode vocal.</p>
    <ul class="roleplays">${list.map((r, k) => html`<li><button class="btn ghost grow block" data-k="${k}">${icon('chat')} <span class="grow">${r.topic}</span> <small class="tag">${r.lv.toUpperCase()}</small></button></li>`)}</ul>`);
  $$('[data-k]', s.el).forEach(b => b.onclick = async () => {
    const r = list[Number(b.dataset.k)];
    const ok = await web.askClaude(web.roleplayPrompt({ level: lv, topic: r.topic, grammar: r.g }));
    toast(ok ? 'Prompt copié : colle-le dans Claude.' : 'Copie impossible.');
  });
}

function immersionSheet(lv) {
  const levels = C.getCurriculum().levels;
  const idx = levels.findIndex(l => l.id === lv);
  const res = levels.slice(Math.max(0, idx - 1), idx + 2).flatMap(l => l.resources.map(r => ({ ...r, cefr: l.cefr })));
  const s = sheet(html`
    <h2 class="card-title">Immersion</h2>
    <p class="small muted">Écouter et lire de vrais contenus est indispensable pour devenir bilingue. Choisis ce que tu comprends à 80 % environ.</p>
    <ul class="resources">${res.map(r => html`<li><a href="${r.u}" target="_blank" rel="noopener">${r.t}</a> <span class="tag">${r.cefr} · ${r.k}</span><br><small class="muted">${r.d}</small></li>`)}</ul>
    <h3>${icon('clock')} Noter du temps d'immersion</h3>
    <form class="form row wrap" data-form>
      <input name="min" type="number" min="1" max="600" value="15" inputmode="numeric" aria-label="Minutes" style="width:6rem">
      <input name="note" placeholder="Quoi ? (podcast, série…)" aria-label="Description">
      <button class="btn small" type="submit">Ajouter</button>
    </form>`, { wide: true });
  $('[data-form]', s.el).onsubmit = e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const min = Math.max(1, Math.min(600, Number(f.min) || 0));
    addMinutes(min, f.note || 'immersion');
    toast(`${min} min ajoutées.`, 'good');
    s.close();
  };
}
