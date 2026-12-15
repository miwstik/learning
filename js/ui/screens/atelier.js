// L'Atelier : pratique libre en dehors du parcours (révisions, récifs, écoute, oral,
// traduction, écriture libre, conversation avec Claude, immersion).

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

export function renderAtelier(view) {
  const due = dueCards().length;
  const reefs = reefList().length;
  const lv = reachedLevel();
  const tiles = [
    ['why', 'key', 'Pourquoi ?', 'fais expliquer une phrase'],
    ['review', 'chest', 'Révisions', due ? `${plural(due, 'carte')} à revoir` : 'à jour : révision anticipée'],
    ['reefs', 'reef', 'Récifs', reefs ? `${plural(reefs, 'erreur')} à contourner` : 'aucune erreur en attente'],
    ['listen', 'ear', 'Dictées natives', 'phrases enregistrées par des natifs'],
    ['speak', 'mic', 'Shadowing', 'répéter pour l’accent et le rythme'],
    ['translate', 'quill', 'Thème', 'traduire du français vers l’anglais'],
    ['pairs', 'shell', 'Paires minimales', 'muscler l’oreille'],
    ['write', 'bottle', 'Écriture libre', 'corrigée par LanguageTool'],
    ['talk', 'parrot', 'Conversation', 'jeux de rôle avec Claude'],
    ['immersion', 'globe', 'Immersion', 'ressources gratuites et temps d’écoute'],
  ];
  mount(view, html`
    <section class="page atelier">
      <header class="screen-head">
        <h1 class="display">L'Atelier</h1>
        <p class="muted">Pour pratiquer à ta guise, en plus du parcours.</p>
      </header>
      <div class="tiles-grid">${tiles.map(([k, ic, t, d]) => html`<button class="tile-card" data-go="${k}">${icon(ic)}<b>${t}</b><small>${d}</small></button>`)}</div>
      ${reefs ? html`<details class="paper-card"><summary>${icon('reef')} Voir mes récifs</summary>
        <ul class="err-list">${reefList().slice(0, 40).map(e => html`<li>${describe(e.item)} → <b lang="en">${answerOf(e.item)}</b> <small class="muted">×${e.count}</small></li>`)}</ul></details>` : ''}
    </section>`);
  const back = () => renderAtelier(view);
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
    <h2 class="hand-title">Pourquoi ?</h2>
    <p class="small">Écris une phrase (ou quelques-unes) dont tu veux comprendre la grammaire : une phrase dont tu doutes, ou une phrase « que tu sens juste » sans savoir l'expliquer.</p>
    <textarea class="writing" rows="4" lang="en" spellcheck="false" placeholder="I live here since three years."></textarea>
    <input class="field" type="text" placeholder="Ton doute (facultatif) : since ou for ? I did ou I have done ?">
    <div class="row wrap">
      <button class="btn" data-check>Vérifier</button>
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
        // L'erreur devient un récif : il faudra retrouver la phrase correcte plus tard.
        await recordError({
          id: `why:${text.toLowerCase().replace(/\s+/g, ' ').slice(0, 80)}`, t: 'type', instr: 'Corrige cette phrase.',
          q: text, a: [corrected(text, matches)], lang: 'en', why: grammarIssues.map(m => m.message).join(' '),
        }, text);
        toast('Phrase ajoutée à tes Récifs : tu la recorrigeras plus tard.');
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
    <h2 class="hand-title">Écriture libre</h2>
    <p class="small muted">Idées de sujets (touche pour choisir) :</p>
    <div class="chips wrap">${prompts.map(p => html`<button class="chip" data-p="${p}">${p}</button>`)}</div>
    <p class="topic small"></p>
    <textarea class="writing" rows="9" lang="en" spellcheck="false" placeholder="Écris en anglais…"></textarea>
    <div class="row wrap">
      <button class="btn" data-check>Vérifier (LanguageTool)</button>
      <button class="btn ghost small" data-claude>${icon('copy')} Correction par Claude</button>
      <button class="btn ghost small" data-save>Enregistrer</button>
    </div>
    <div class="lt-out"></div>
    ${state.writings.length ? html`<details><summary>Mes écrits (${state.writings.length})</summary>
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
    toast('Texte rangé dans ton journal.', 'good');
    s.close();
  };
}

function talkSheet(lv) {
  const list = ROLEPLAYS.filter(r => r.lv <= lv);
  const s = sheet(html`
    <h2 class="hand-title">Conversation avec Claude</h2>
    <p class="small">Le prompt est copié ; colle-le dans Claude (appli ou site). Avec l'appli Claude, tu peux même parler à voix haute en mode vocal. Aucun coût en plus de ton abonnement.</p>
    <ul class="roleplays">${list.map((r, k) => html`<li><button class="btn ghost grow" data-k="${k}">${icon('parrot')} ${r.topic} <small class="tag">${r.lv.toUpperCase()}</small></button></li>`)}</ul>`);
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
    <h2 class="hand-title">Immersion</h2>
    <p class="small">Écouter et lire de vrais contenus est indispensable pour devenir bilingue. Choisis ce que tu comprends à 80 % environ.</p>
    <ul class="resources">${res.map(r => html`<li><a href="${r.u}" target="_blank" rel="noopener">${r.t}</a> <span class="tag">${r.cefr} · ${r.k}</span><br><small class="muted">${r.d}</small></li>`)}</ul>
    <h3>Noter du temps d'immersion</h3>
    <form class="form row wrap" data-form>
      <input name="min" type="number" min="1" max="600" value="15" inputmode="numeric" aria-label="Minutes" style="width:6rem">
      <input name="note" placeholder="Quoi ? (podcast, série…)" aria-label="Description">
      <button class="btn" type="submit">Ajouter</button>
    </form>`, { wide: true });
  $('[data-form]', s.el).onsubmit = e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const min = Math.max(1, Math.min(600, Number(f.min) || 0));
    addMinutes(min, f.note || 'immersion');
    toast(`${min} min ajoutées à ton journal.`, 'good');
    s.close();
  };
}
