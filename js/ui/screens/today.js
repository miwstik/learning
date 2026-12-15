// « Cap du jour » : la séance quotidienne composée selon le temps disponible.

import { html, raw, mount, $, $$, plural } from '../dom.js';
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
  'Les erreurs sont précieuses : elles vont dans les Récifs pour être retravaillées au bon moment.',
  'À partir du niveau A2, passe ton téléphone en anglais : c’est de l’immersion gratuite.',
  'Écoute des contenus que tu comprends à 80-90 % : c’est la zone où l’on progresse le plus vite.',
  'Pense en anglais : décris ce que tu fais pendant une minute (I’m making coffee, I’m tired…).',
  'Sur iPhone, télécharge les voix « améliorées » : Réglages › Accessibilité › Contenu énoncé › Voix › Anglais.',
  'Le shadowing (répéter juste après l’audio, avec la même mélodie) transforme ton rythme et ton accent.',
  'Relis à voix haute ce que tu écris : l’oreille repère des erreurs que l’œil laisse passer.',
  'Un mot n’est vraiment acquis que si tu sais le dire, l’écrire et le reconnaître à l’oral.',
  'Garde un carnet de phrases entendues dans les séries ou podcasts : ajoute-les à ton Coffre.',
];

const KIND = {
  review: { icon: 'chest', label: b => `Révisions · ${plural(b.count, 'carte')}` },
  reefs: { icon: 'reef', label: b => `Récifs · ${plural(b.count, 'erreur')} à retravailler` },
  step: { icon: 'anchor', label: b => `${C.outline(b.unit)?.en} · ${stepLabel(b.step)}` },
  grammar: { icon: 'key', label: b => `Le pourquoi · ${C.getPoint(b.point)?.title ?? ''}` },
  exam: { icon: 'seal', label: b => `Examen de fin de niveau ${b.level.toUpperCase()}` },
  listen: { icon: 'ear', label: () => 'Dictées de phrases natives' },
  speak: { icon: 'mic', label: () => 'Shadowing : répéter à voix haute' },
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

  mount(view, html`
    <section class="page today">
      <header class="screen-head">
        <p class="kicker">${date}</p>
        <h1 class="display">Cap du jour</h1>
      </header>

      <div class="log-strip">
        <div class="ring" style="--p:${ratio}" title="Objectif du jour">
          <svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15.5"/><circle class="fill" cx="18" cy="18" r="15.5" pathLength="100" stroke-dasharray="${(ratio * 100).toFixed(1)} 100"/></svg>
          <span><b>${Math.round(today)}</b><small>/${goal} min</small></span>
        </div>
        <div class="strip-item">${icon('flame')}<b>${s.days}</b><small>jour${s.days > 1 ? 's' : ''} de suite</small>${s.buoysLeft ? html`<small class="muted">${icon('buoy')} ${s.buoysLeft} bouée${s.buoysLeft > 1 ? 's' : ''}</small>` : ''}</div>
        <div class="strip-item">${icon('chest')}<b>${sum.due}</b><small>à réviser</small></div>
        <div class="strip-item">${icon('reef')}<b>${reefs}</b><small>récifs</small></div>
      </div>

      ${state.grammar.diagDone ? '' : diagCard()}
      ${first ? welcome() : ''}
      ${session.blocks.length ? running() : chooser()}

      ${needBackup ? html`<a class="paper-card warn-card" href="#/journal">${icon('download')} Pense à sauvegarder ton journal : tes données ne sont que sur cet appareil.</a>` : ''}

      <aside class="tip-card">
        <span class="hand">Conseil du maître d'équipage</span>
        <p>${tip}</p>
      </aside>

      ${target.type === 'planned' ? html`<div class="paper-card">${icon('hourglass')} Tu es arrivé au bout du contenu rédigé (${C.outline(target.unit)?.en}). Continue tes révisions et l'Atelier en attendant la suite !</div>` : ''}
      ${target.type === 'finished' ? html`<div class="paper-card"><h3>Tu as atteint le Cap de la Maîtrise.</h3><p>Continue de réviser et d'écrire : la maîtrise s'entretient.</p></div>` : ''}
    </section>`);

  if (!session.blocks.length) bindChooser(view);
  else bindRunning(view);
  const d = $('[data-diag]', view);
  if (d) d.onclick = () => startDiagnostic(() => (state.grammar.diagDone ? go('#/pourquoi') : renderToday(view)));
}

function diagCard() {
  const total = diagnosticSize();
  const left = pendingDiagnostic().length;
  return html`<div class="paper-card diag-card">
    <h2 class="hand-title">Tu as déjà des bases ?</h2>
    <p>Le <b>diagnostic</b> repère, point de grammaire par point, ce que tu maîtrises, ce que tu fais bien <b>sans savoir pourquoi</b>, et les erreurs ancrées. Ta séance du jour commencera ensuite par ce qui compte le plus pour toi.</p>
    ${left < total ? html`<p class="small muted">Il te reste ${left} questions sur ${total}.</p>` : html`<p class="small muted">${total} questions, 15 à 20 minutes, reprise possible.</p>`}
    <div class="row"><button class="btn grow" data-diag>${left < total ? 'Reprendre' : 'Faire le diagnostic'} ${icon('next')}</button><a class="btn ghost small" href="#/pourquoi">En savoir plus</a></div>
  </div>`;
}

function welcome() {
  return html`<div class="paper-card welcome">
    <h2 class="hand-title">Bienvenue à bord</h2>
    <p>Deux routes se complètent. <b>Les îles</b> mènent de zéro au C2, unité après unité ; <b>le pourquoi</b> explique la grammaire point par point. Si tu as déjà des bases, commence par le diagnostic ci-dessus. Chaque unité suit le même cap :</p>
    <ol class="small">
      <li><b>Vocabulaire</b> avec la prononciation US et UK,</li>
      <li><b>leçon</b> en français avec les pièges des francophones,</li>
      <li><b>dialogue</b> à écouter puis répéter,</li>
      <li><b>exercices</b>, <b>prononciation</b>, <b>expression</b>, puis une <b>épreuve</b> (80 % pour avancer).</li>
    </ol>
    <p class="small">Chaque mot appris revient en révision au moment où tu allais l'oublier (algorithme FSRS). Fais-en un peu chaque jour.</p>
    <p class="small muted">Sur iPhone : touche ${icon('upload')} Partager › « Sur l'écran d'accueil » pour installer l'appli. Elle marche ensuite hors ligne.</p>
  </div>`;
}

function chooser() {
  const minutes = state.settings.duration;
  const blocks = plan(minutes);
  return html`<div class="paper-card session-card">
    <h2 class="hand-title">Combien de temps aujourd'hui ?</h2>
    <div class="chips" role="radiogroup">${DURATIONS.map(d => html`<button class="chip ${d === minutes ? 'on' : ''}" data-min="${d ?? 'libre'}" role="radio" aria-checked="${d === minutes}">${d ? `${d} min` : 'Libre'}</button>`)}</div>
    <ol class="plan">${blocks.map(b => html`<li>${icon(KIND[b.kind].icon)}<span>${KIND[b.kind].label(b)}</span><small>${b.min} min</small></li>`)}</ol>
    <p class="small muted">Durée estimée : ${sessionMinutes(blocks)} min.</p>
    <button class="btn big grow" data-start>Larguer les amarres ${icon('next')}</button>
  </div>`;
}

function bindChooser(view) {
  $$('[data-min]', view).forEach(b => b.onclick = async () => {
    const v = b.dataset.min === 'libre' ? null : Number(b.dataset.min);
    await setSettings({ duration: v });
    renderToday(view);
  });
  $('[data-start]', view).onclick = () => {
    setSession(plan(state.settings.duration));
    renderToday(view);
    launch(0, view);
  };
}

function running() {
  const k = nextBlockIndex();
  return html`<div class="paper-card session-card">
    <h2 class="hand-title">${k < 0 ? 'Séance terminée !' : 'Séance en cours'}</h2>
    <ol class="plan">${session.blocks.map((b, i) => html`<li class="${session.done.has(i) ? 'done' : i === k ? 'current' : ''}">
      ${session.done.has(i) ? icon('check') : icon(KIND[b.kind].icon)}<span>${KIND[b.kind].label(b)}</span>
      ${session.done.has(i) ? '' : html`<button class="btn small ghost" data-run="${i}">${i === k ? 'Go' : 'Faire'}</button>`}</li>`)}</ol>
    ${k >= 0 ? html`<button class="btn big grow" data-run="${k}">Continuer ${icon('next')}</button>` : html`
      <p>Bravo, cap tenu pour aujourd'hui. Tu peux continuer librement dans l'Atelier, ou recomposer une séance.</p>`}
    <button class="btn ghost small" data-reset>Recomposer la séance</button>
  </div>`;
}

function bindRunning(view) {
  $$('[data-run]', view).forEach(b => b.onclick = () => launch(Number(b.dataset.run), view));
  $('[data-reset]', view).onclick = () => { setSession([]); renderToday(view); };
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
