// « Le pourquoi » : diagnostic par point de grammaire et fiches qui expliquent la logique
// des choix (pour qui se fait comprendre mais veut savoir pourquoi c'est juste).

import { html, mount, $, $$, rich, toast, confirmBox, plural } from '../dom.js';
import { icon } from '../icons.js';
import { STATUS, STATUS_ORDER, currentStatus, studyQueue, validatableUnits, POINT_PASS } from '../../core/grammar.js';
import { completeStep, STEPS } from '../../core/progress.js';
import * as C from '../../services/content.js';
import * as web from '../../services/web.js';
import { speak } from '../../services/speech.js';
import { state, setProgress, resetDiagnostic } from '../../services/state.js';
import { session, startDiagnostic, startPointDrill, pendingDiagnostic, diagnosticSize } from '../flows.js';
import { go } from '../router.js';

const LEVEL_LABEL = { a0: 'A0', a1: 'A1', a2: 'A2', b1: 'B1', b2: 'B2', c1: 'C1', c2: 'C2' };

/** Bascule Îles / Le pourquoi, en tête de la Carte et du parcours grammatical. */
export function pathSwitch(active) {
  return html`<nav class="seg" aria-label="Parcours">
    <a href="#/carte" class="${active === 'map' ? 'on' : ''}" aria-current="${active === 'map' ? 'page' : 'false'}">${icon('map')} Les îles</a>
    <a href="#/pourquoi" class="${active === 'why' ? 'on' : ''}" aria-current="${active === 'why' ? 'page' : 'false'}">${icon('key')} Le pourquoi</a>
  </nav>`;
}

const badge = s => s ? html`<span class="st st-${s}">${STATUS[s].label}</span>` : html`<span class="st st-none">Non évalué</span>`;

// ---------- Vue d'ensemble ----------
export function renderWhy(view) {
  const points = C.getGrammar();
  const rec = state.grammar.points;
  const done = !!state.grammar.diagDone;
  mount(view, html`
    <section class="page why">
      ${pathSwitch('why')}
      <header class="screen-head">
        <p class="kicker">la grammaire expliquée</p>
        <h1 class="display">Le pourquoi</h1>
        <p class="muted">Savoir dire <i>pourquoi</i> une phrase est juste : c'est ce qui te permet de te corriger seul.</p>
      </header>
      ${done ? overview(points, rec) : intro()}
    </section>`);
  bindWhy(view);
}

function intro() {
  const total = diagnosticSize();
  const left = pendingDiagnostic().length;
  const started = left < total;
  return html`
    <div class="paper-card">
      <h2 class="hand-title">Le diagnostic</h2>
      <p>${total} questions sur ${C.getGrammar().length} points de grammaire, du A1 au B2. Pour chacune :</p>
      <ol class="small">
        <li>tu choisis la phrase correcte,</li>
        <li>tu dis si tu étais <b>sûr</b>, <b>hésitant</b> ou si tu as répondu <b>au hasard</b>,</li>
        <li>tu choisis la <b>raison</b>, ou « je ne sais pas l'expliquer ».</li>
      </ol>
      <p class="small">Aucune correction pendant le test : réponds comme tu parles, sans réfléchir des heures. Compte 15 à 20 minutes ; tu peux t'arrêter et reprendre plus tard.</p>
      ${started ? html`<p class="small muted">${total - left} réponses enregistrées, il en reste ${left}.</p>` : ''}
      <button class="btn big grow" data-diag>${started ? 'Reprendre le diagnostic' : 'Commencer le diagnostic'} ${icon('next')}</button>
    </div>
    <div class="paper-card">
      <h3>Ce que le diagnostic distingue</h3>
      <ul class="profiles">${STATUS_ORDER.map(s => html`<li>${badge(s)}<span class="small">${STATUS[s].hint}</span></li>`)}</ul>
    </div>`;
}

function overview(points, rec) {
  const queue = studyQueue(points, rec);
  const next = queue[0];
  const counts = Object.fromEntries(STATUS_ORDER.map(s => [s, 0]));
  for (const p of points) { const s = currentStatus(rec[p.id]); if (s) counts[s]++; }
  const units = validatableUnits(C.getCurriculum(), points, rec, { isDone: id => !!state.progress.units[id]?.done, available: C.isAvailable });
  const byStatus = STATUS_ORDER.map(s => [s, points.filter(p => currentStatus(rec[p.id]) === s)]).filter(([, l]) => l.length);
  return html`
    <div class="profile-bar" role="list">${STATUS_ORDER.map(s => html`<div class="pb pb-${s}" role="listitem" style="flex:${counts[s] || 0.0001}"><b>${counts[s]}</b><small>${STATUS[s].label}</small></div>`)}</div>
    ${next ? html`<a class="paper-card next-point" href="#/pourquoi/${next.point.id}">
        <span class="kicker">prochain point · ${LEVEL_LABEL[next.point.level]}</span>
        <b>${next.point.title}</b>
        ${badge(next.status)}
        <small class="muted">${STATUS[next.status].hint}</small>
      </a>` : html`<div class="paper-card"><h3>Tous les points sont maîtrisés.</h3><p>Les révisions les entretiennent. Les points C1-C2 arriveront avec la suite du contenu.</p></div>`}
    ${units.length ? html`<div class="paper-card">
      <h3>${icon('check')} Des unités que tu peux sauter</h3>
      <p class="small">Leur grammaire est solide d'après le diagnostic : ${plural(units.length, 'unité')} des niveaux A0 et A1 peuvent être validées directement. Tu pourras toujours y revenir depuis la Carte.</p>
      <button class="btn ghost" data-skip-units>Valider ces ${units.length} unités</button>
    </div>` : ''}
    ${byStatus.map(([s, list]) => html`<section class="why-group">
      <h2 class="group-title">${badge(s)} <small class="muted">${list.length}</small></h2>
      <ul class="point-list">${list.map(p => {
        const t = rec[p.id]?.trained;
        return html`<li><a href="#/pourquoi/${p.id}"><span class="lv">${LEVEL_LABEL[p.level]}</span><span class="pt"><b>${p.title}</b><small>${p.cat}${t ? ` · entraînement : ${Math.round(t.best * 100)} %` : ''}</small></span>${icon('next')}</a></li>`;
      })}</ul>
    </section>`)}
    <p class="center"><button class="btn ghost small" data-rediag>Refaire le diagnostic</button></p>`;
}

function bindWhy(view) {
  const rerender = () => renderWhy(view);
  const d = $('[data-diag]', view);
  if (d) d.onclick = () => startDiagnostic(() => rerender());
  const r = $('[data-rediag]', view);
  if (r) r.onclick = async () => {
    if (!(await confirmBox('Refaire tout le diagnostic ? Tes entraînements sont conservés ; seuls les profils issus du test seront recalculés.', { ok: 'Recommencer' }))) return;
    await resetDiagnostic();
    rerender();
  };
  const sk = $('[data-skip-units]', view);
  if (sk) sk.onclick = async () => {
    const points = C.getGrammar();
    const ids = validatableUnits(C.getCurriculum(), points, state.grammar.points, { isDone: id => !!state.progress.units[id]?.done, available: C.isAvailable });
    if (!(await confirmBox(`Valider ${plural(ids.length, 'unité')} sans les faire ? Leur vocabulaire n'est pas ajouté à tes révisions (tu peux toujours ouvrir une unité pour le travailler). L'examen de niveau reste à passer pour avancer.`, { ok: 'Valider' }))) return;
    let g = state.progress;
    for (const id of ids) for (const s of STEPS) g = completeStep(g, id, s.id, { score: 1 });
    await setProgress(g);
    toast(`${plural(ids.length, 'unité validée', 'unités validées')}.`, 'good');
    rerender();
  };
}

// ---------- Fiche d'un point ----------
export function renderPoint(view, id) {
  const p = C.getPoint(id);
  if (!p) return go('#/pourquoi');
  const rec = state.grammar.points[id];
  const s = currentStatus(rec);
  const units = (p.units ?? []).map(u => C.outline(u)).filter(Boolean);
  const fromToday = session.returnTo === `why/${id}`;
  mount(view, html`
    <section class="page point">
      <a class="back" href="${fromToday ? '#/' : '#/pourquoi'}">${icon('back')} ${fromToday ? 'Cap du jour' : 'Le pourquoi'}</a>
      <header class="screen-head">
        <p class="kicker">${p.cat} · ${LEVEL_LABEL[p.level]}</p>
        <h1 class="title-fr point-title">${p.title}</h1>
        ${badge(s)}
        ${s ? html`<p class="small muted">${STATUS[s].hint}</p>` : ''}
      </header>

      <aside class="note-box rule"><b>${icon('key')} La logique</b><p>${rich(p.logic)}</p></aside>
      <aside class="tip-card"><span class="hand">Image mentale</span><p>${rich(p.image)}</p></aside>
      <aside class="note-box trap"><b>Pourquoi ton intuition de francophone te trompe</b><p>${rich(p.french)}</p></aside>

      <h2 class="lesson-h">Exemples</h2>
      <ul class="examples">${p.examples.map(([en, note]) => html`<li><button class="say-line" data-line="${en.replace(/^"|" → .*$/g, '').replace(/ → .*$/, '')}" aria-label="Écouter">${icon('speaker')}</button><div><p lang="en">${en}</p><p class="small muted">${note}</p></div></li>`)}</ul>

      ${units.length ? html`<p class="small">Revoir dans le parcours : ${units.map((u, k) => html`${k ? ', ' : ''}<a href="#/unite/${u.id}/lesson">${u.en}</a>`)}</p>` : ''}

      <div class="paper-card">
        <h3>S'entraîner</h3>
        <p class="small">${plural(p.drill.length, 'question')} : la bonne phrase <b>et</b> la bonne raison. Il faut ${Math.round(POINT_PASS * 100)} % pour maîtriser le point ; les questions reviennent ensuite en révision.</p>
        ${rec?.trained ? html`<p class="small muted">Meilleur score : ${Math.round(rec.trained.best * 100)} % (${plural(rec.trained.tries, 'essai')}).</p>` : ''}
        <button class="btn big grow" data-drill>${rec?.trained ? 'Recommencer' : 'Commencer'} ${icon('next')}</button>
        <button class="btn ghost small" data-claude>${icon('copy')} D'autres exemples expliqués par Claude</button>
      </div>
    </section>`);

  $$('[data-line]', view).forEach(b => b.onclick = () => speak(b.dataset.line));
  $('[data-drill]', view).onclick = () => startPointDrill(id, r => {
    if (fromToday && r) { session.returnTo = null; go('#/'); }
    else renderPoint(view, id);
  });
  $('[data-claude]', view).onclick = async () => {
    const ok = await web.askClaude(web.pointPrompt(p));
    toast(ok ? 'Prompt copié : colle-le dans Claude.' : 'Copie impossible.');
  };
}
