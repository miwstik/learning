// « Aujourd'hui » : la séance quotidienne composée selon le temps disponible.

import { html, mount, $, $$, plural } from '../dom.js';
import { icon } from '../icons.js';
import { buildSession, sessionMinutes } from '../../core/session.js';
import { currentTarget, nextStep } from '../../core/progress.js';
import { streak, dayKey, summary } from '../../core/stats.js';
import { DAY } from '../../core/fsrs.js';
import * as C from '../../services/content.js';
import { state, setSettings } from '../../services/state.js';
import { session, setSession, nextBlockIndex, dueCards, reefList, startReview, startReefs, startListening, startSpeaking, startExam, stepLabel, startDiagnostic, pendingDiagnostic, diagnosticSize } from '../flows.js';
import { studyQueue } from '../../core/grammar.js';
import { go } from '../router.js';

const DURATIONS = [10, 20, 30, 45, null];

const TIPS = [
  'Mieux vaut 15 minutes chaque jour que 2 heures le dimanche : la mémoire se construit par rappels espacés.',
  'Dis les phrases à voix haute, même seul : parler active une autre mémoire que lire.',
  'Avant de retourner une carte, force-toi à chercher la réponse : c’est cet effort qui ancre le mot.',
  'Tes erreurs reviennent d’elles-mêmes au bon moment : c’est là que tu progresses le plus.',
  'À partir du niveau A2, passe ton téléphone en anglais : c’est de l’immersion gratuite.',
  'Écoute des contenus que tu comprends à 80-90 % : c’est la zone où l’on progresse le plus vite.',
  'Pense en anglais : décris ce que tu fais pendant une minute (I’m making coffee, I’m tired…).',
  'Sur iPhone, télécharge les voix « améliorées » : Réglages › Accessibilité › Contenu énoncé › Voix › Anglais.',
  'Le shadowing (répéter juste après l’audio, avec la même mélodie) transforme ton rythme et ton accent.',
  'Relis à voix haute ce que tu écris : l’oreille repère des erreurs que l’œil laisse passer.',
  'Un mot n’est vraiment acquis que si tu sais le dire, l’écrire et le reconnaître à l’oral.',
  'Note les phrases entendues dans les séries ou podcasts : ajoute-les à tes mots depuis Pratique.',
];

const KIND = {
  review: { icon: 'cards', title: () => 'Révisions', sub: b => plural(b.count, 'carte') },
  reefs: { icon: 'refresh', title: () => 'Erreurs à reprendre', sub: b => plural(b.count, 'erreur') },
  step: { icon: 'book', title: b => C.outline(b.unit)?.en ?? '', sub: b => stepLabel(b.step) },
  grammar: { icon: 'help', title: b => C.getPoint(b.point)?.title ?? '', sub: () => 'Le pourquoi' },
  exam: { icon: 'medal', title: b => `Examen ${b.level.toUpperCase()}`, sub: () => 'Fin de niveau' },
  listen: { icon: 'headphones', title: () => 'Dictées', sub: () => 'Phrases enregistrées par des natifs' },
  speak: { icon: 'mic', title: () => 'Répéter à voix haute', sub: () => 'Shadowing' },
};

function plan(minutes) {
  const cur = C.getCurriculum();
  const target = currentTarget(cur, state.progress, C.isAvailable);
  const step = target.type === 'unit' ? nextStep(state.progress, target.unit) : null;
  const reefs = reefList().filter(e => Date.now() - e.last > 2 * 3600_000).length;
  const listening = Object.keys(state.cards).length > 0;
  const grammar = state.grammar.diagDone ? studyQueue(C.getGrammar(), state.grammar.points)[0]?.point.id ?? null : null;
  return buildSession({ minutes, due: dueCards().length, reefs, target, step, listening, grammar });
}

export function renderToday(view) {
  if (session.day !== new Date().toDateString()) setSession([]);
  const cur = C.getCurriculum();
  const target = currentTarget(cur, state.progress, C.isAvailable);
  const sum = summary(state.cards);
  const s = streak(state.days);
  const today = state.days[dayKey()]?.min ?? 0;
  const goal = state.settings.goal;
  const ratio = Math.min(1, today / goal);
  const first = !Object.keys(state.cards).length && !Object.keys(state.progress.units).length;
  const reefs = reefList().length;
  const tip = TIPS[Math.floor(Date.now() / DAY) % TIPS.length];
  const needBackup = sum.total > 30 && Date.now() - (state.settings.lastBackup || state.started) > 14 * DAY;
  const date = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const running = session.blocks.length > 0;
  const blocks = running ? session.blocks : plan(state.settings.duration);

  mount(view, html`
    <section class="page today">
      <header class="head">
        <p class="eyebrow">${date}</p>
        <div class="head-row">
          <h1 class="h1">Aujourd’hui</h1>
          <span class="streak ${s.days ? '' : 'off'}" title="${s.days} jour${s.days > 1 ? 's' : ''} de suite${s.buoysLeft ? ` · ${s.buoysLeft} jour${s.buoysLeft > 1 ? 's' : ''} de joker` : ''}">${icon('flame')}${s.days}</span>
        </div>
      </header>

      ${state.grammar.diagDone ? '' : diagCard()}
      ${hero(blocks, running)}

      <section class="card goal-card">
        <div class="ring ${ratio >= 1 ? 'full' : ''}" title="Objectif du jour">
          <svg viewBox="0 0 70 70"><circle class="track" cx="35" cy="35" r="30" pathLength="100"/><circle class="val" cx="35" cy="35" r="30" pathLength="100" style="stroke-dasharray:${(ratio * 100).toFixed(1)} 100"/></svg>
          <span><b>${Math.round(today)}</b><small>/${goal} min</small></span>
        </div>
        <div class="minis">
          <div class="mini"><b>${sum.due}</b><small>à réviser</small></div>
          <div class="mini"><b>${reefs}</b><small>erreurs</small></div>
          <div class="mini"><b>${sum.words}</b><small>mots</small></div>
        </div>
      </section>

      ${planCard(blocks, running)}
      ${first ? welcome() : ''}
      ${needBackup ? html`<a class="card warn-card" href="#/profil">${icon('download')}<span>Pense à sauvegarder : tes progrès ne sont que sur cet appareil.</span></a>` : ''}
      ${target.type === 'planned' ? html`<div class="card"><p>Tu es arrivé au bout du contenu rédigé (${C.outline(target.unit)?.en}). Continue tes révisions et la pratique en attendant la suite.</p></div>` : ''}
      ${target.type === 'finished' ? html`<div class="card"><h3>Niveau C2 atteint</h3><p>Continue de réviser et d'écrire : la maîtrise s'entretient.</p></div>` : ''}
      <aside class="tip">${icon('bulb')}<p>${tip}</p></aside>
    </section>`);

  bind(view, blocks, running);
}

function hero(blocks, running) {
  const k = running ? nextBlockIndex() : 0;
  const total = sessionMinutes(blocks);
  if (running && k < 0) {
    return html`<section class="hero">
      <p class="eyebrow">Séance terminée</p>
      <h2>C’est fait pour aujourd’hui</h2>
      <p>Bravo. Tu peux continuer librement dans Pratique.</p>
      <div class="steps">${blocks.map(() => html`<i class="done"></i>`)}</div>
      <a class="btn white big" href="#/pratique">Pratiquer encore ${icon('arrow')}</a>
      <button class="reset" data-reset>Composer une nouvelle séance</button>
    </section>`;
  }
  const b = blocks[k];
  if (!b) return '';
  return html`<section class="hero">
    <p class="eyebrow">${running ? `Étape ${k + 1} sur ${blocks.length}` : `Séance du jour · ${total} min`}</p>
    <h2 ${b.kind === 'step' ? html`lang="en"` : ''}>${KIND[b.kind].title(b)}</h2>
    <p>${KIND[b.kind].sub(b)}${!running && blocks.length > 1 ? ` · puis ${plural(blocks.length - 1, 'activité')}` : ''}</p>
    <div class="steps">${blocks.map((_, i) => html`<i class="${running && session.done.has(i) ? 'done' : ''}"></i>`)}</div>
    <button class="btn white big" data-go="${k}">${running ? 'Continuer' : 'Commencer'} ${icon('arrow')}</button>
    ${running ? html`<button class="reset" data-reset>Recomposer la séance</button>` : ''}
  </section>`;
}

function planCard(blocks, running) {
  const minutes = state.settings.duration;
  const k = running ? nextBlockIndex() : -1;
  return html`<section class="card list">
    <div class="plan-head">
      <h3 style="margin:0">Au programme</h3>
      ${running ? '' : html`<div class="chips" role="radiogroup" aria-label="Durée">${DURATIONS.map(d => html`<button class="chip ${d === minutes ? 'on' : ''}" data-min="${d ?? 'libre'}" role="radio" aria-checked="${d === minutes}">${d ? `${d} min` : 'Libre'}</button>`)}</div>`}
    </div>
    <ol class="plan">${blocks.map((b, i) => {
      const done = running && session.done.has(i);
      return html`<li><button class="item ${done ? 'done' : ''} ${i === k ? 'current' : ''}" data-go="${i}">
        <span class="ico">${icon(done ? 'check' : KIND[b.kind].icon)}</span>
        <span class="t"><b>${KIND[b.kind].title(b)}</b><small>${KIND[b.kind].sub(b)}</small></span>
        <span class="side">${done ? 'Fait' : `${b.min} min`}</span>
      </button></li>`;
    })}</ol>
  </section>`;
}

function diagCard() {
  const total = diagnosticSize();
  const left = pendingDiagnostic().length;
  const started = left < total;
  return html`<section class="card tinted">
    <div class="row" style="margin:0 0 .5rem;align-items:flex-start">
      <span class="ico">${icon('help')}</span>
      <div class="grow"><h3 style="margin:.1rem 0 .2rem">Tu as déjà des bases ?</h3>
        <p class="small muted" style="margin:0">Le diagnostic repère ce que tu maîtrises, ce que tu fais bien <b>sans savoir pourquoi</b>, et tes erreurs ancrées. ${started ? `Il reste ${left} questions.` : `${total} questions, 15 à 20 min.`}</p></div>
    </div>
    <button class="btn block" data-diag>${started ? 'Reprendre le diagnostic' : 'Faire le diagnostic'}</button>
  </section>`;
}

function welcome() {
  return html`<details class="card welcome">
    <summary>Comment ça marche ?</summary>
    <p class="small">Deux chemins se complètent : <b>les niveaux</b>, de zéro au C2, unité après unité, et <b>le pourquoi</b>, qui explique la grammaire point par point. Chaque unité suit le même ordre :</p>
    <ol class="small">
      <li>vocabulaire avec la prononciation US et UK,</li>
      <li>leçon en français avec les pièges des francophones,</li>
      <li>dialogue à écouter puis répéter,</li>
      <li>exercices, prononciation, expression, puis une épreuve (80 % pour avancer).</li>
    </ol>
    <p class="small">Chaque mot revient en révision juste avant que tu l'oublies. Un peu chaque jour suffit.</p>
    <p class="small muted">Sur iPhone : Partager › « Sur l'écran d'accueil » pour installer l'appli. Elle marche ensuite hors ligne.</p>
  </details>`;
}

function bind(view, blocks, running) {
  $$('[data-min]', view).forEach(b => b.onclick = async () => {
    const v = b.dataset.min === 'libre' ? null : Number(b.dataset.min);
    await setSettings({ duration: v });
    renderToday(view);
  });
  $$('[data-go]', view).forEach(b => b.onclick = () => {
    const i = Number(b.dataset.go);
    if (!running) setSession(blocks);
    else if (session.done.has(i)) return;
    launch(i, view);
  });
  $$('[data-reset]', view).forEach(b => b.onclick = () => { setSession([]); renderToday(view); });
  const d = $('[data-diag]', view);
  if (d) d.onclick = () => startDiagnostic(() => (state.grammar.diagDone ? go('#/pourquoi') : renderToday(view)));
}

function launch(i, view) {
  const b = session.blocks[i];
  if (!b) return;
  const back = () => { if (location.hash === '' || location.hash === '#/') renderToday(view); else go('#/'); };
  const skip = () => { session.done.add(i); back(); };
  if (b.kind === 'review') { if (!startReview({ count: b.count, done: back })) skip(); }
  else if (b.kind === 'reefs') { if (!startReefs({ count: b.count, done: back })) skip(); }
  else if (b.kind === 'listen') startListening({ count: b.count, done: back }).then(r => { if (!r) skip(); });
  else if (b.kind === 'speak') startSpeaking({ count: b.count, done: back }).then(r => { if (!r) skip(); });
  else if (b.kind === 'exam') startExam(b.level, back);
  else if (b.kind === 'grammar') {
    session.returnTo = `why/${b.point}`;
    go(`#/pourquoi/${b.point}`);
  }
  else if (b.kind === 'step') {
    session.returnTo = `${b.unit}/${b.step}`;
    go(`#/unite/${b.unit}/${b.step}`);
  }
}
