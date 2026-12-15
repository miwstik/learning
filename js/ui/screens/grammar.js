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

/** Bascule Niveaux / Le pourquoi, en tête du Parcours. */
export function pathSwitch(active) {
  return html`<nav class="seg" aria-label="Parcours" style="--n:2;--i:${active === 'why' ? 1 : 0}">
    <a href="#/parcours" class="${active === 'map' ? 'on' : ''}" aria-current="${active === 'map' ? 'page' : 'false'}">Niveaux</a>
    <a href="#/pourquoi" class="${active === 'why' ? 'on' : ''}" aria-current="${active === 'why' ? 'page' : 'false'}">Le pourquoi</a>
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
      <header class="head">
        <p class="eyebrow">Ton chemin</p>
        <h1 class="h1">Parcours</h1>
      </header>
      ${pathSwitch('why')}
      ${done ? overview(points, rec) : intro()}
    </section>`);
  bindWhy(view);
}

function intro() {
  const total = diagnosticSize();
  const left = pendingDiagnostic().length;
  const started = left < total;
  return html`
    <section class="hero">
      <p class="eyebrow">Diagnostic · ${C.getGrammar().length} points, du A1 au B2</p>
      <h2>Savoir dire pourquoi c’est juste</h2>
      <p>${started ? `${total - left} réponses enregistrées, il en reste ${left}.` : `${total} questions · 15 à 20 min · tu peux t’arrêter et reprendre.`}</p>
      <button class="btn white big" data-diag>${started ? 'Reprendre' : 'Commencer'} ${icon('arrow')}</button>
    </section>
    <section class="card">
      <h3>Pour chaque question</h3>
      <ol class="small" style="padding-left:1.2rem;margin:.3rem 0">
        <li>tu choisis la phrase correcte,</li>
        <li>tu dis si tu étais <b>sûr</b>, <b>hésitant</b> ou si tu as répondu <b>au hasard</b>,</li>
        <li>tu choisis la <b>raison</b>, ou « je ne sais pas l'expliquer ».</li>
      </ol>
      <p class="small muted" style="margin-bottom:0">Aucune correction pendant le test : réponds comme tu parles.</p>
    </section>
    <section class="card">
      <h3>Ce que le diagnostic distingue</h3>
      <ul class="profiles">${STATUS_ORDER.map(s => html`<li>${badge(s)}<span class="small muted">${STATUS[s].hint}</span></li>`)}</ul>
    </section>`;
}

function overview(points, rec) {
  const queue = studyQueue(points, rec);
  const next = queue[0];
  const counts = Object.fromEntries(STATUS_ORDER.map(s => [s, 0]));
  for (const p of points) { const s = currentStatus(rec[p.id]); if (s) counts[s]++; }
  const units = validatableUnits(C.getCurriculum(), points, rec, { isDone: id => !!state.progress.units[id]?.done, available: C.isAvailable });
  const byStatus = STATUS_ORDER.map(s => [s, points.filter(p => currentStatus(rec[p.id]) === s)]).filter(([, l]) => l.length);
  return html`
    ${next ? html`<a class="hero next-point" href="#/pourquoi/${next.point.id}">
        <p class="eyebrow">Prochain point · ${LEVEL_LABEL[next.point.level]}</p>
        <h2>${next.point.title}</h2>
        <p>${STATUS[next.status].hint}</p>
        <span class="btn white big">Étudier ce point ${icon('arrow')}</span>
      </a>` : html`<div class="card"><h3>Tous les points sont maîtrisés</h3><p class="small muted">Les révisions les entretiennent. Les points C1-C2 arriveront avec la suite du contenu.</p></div>`}
    <section class="card">
      <div class="head-row"><h3 style="margin:0">${points.length} points de grammaire</h3><span class="small muted">après diagnostic</span></div>
      <div class="profile-bar">${STATUS_ORDER.filter(s => counts[s]).map(s => html`<i class="pb-${s}" style="flex:${counts[s]}"></i>`)}</div>
      <div class="legend">${STATUS_ORDER.map(s => html`<span><i class="pb-${s}"></i>${counts[s]} ${STATUS[s].label.toLowerCase()}</span>`)}</div>
    </section>
    ${units.length ? html`<section class="card tinted">
      <h3>${icon('sparkle')} ${plural(units.length, 'unité')} à sauter</h3>
      <p class="small muted">Leur grammaire est solide d'après le diagnostic : ces unités des niveaux A0 et A1 peuvent être validées directement. Tu pourras toujours y revenir.</p>
      <button class="btn block" data-skip-units>Valider ces ${units.length} unités</button>
    </section>` : ''}
    ${byStatus.map(([s, list]) => html`<section class="why-group">
      <h2 class="group-title">${badge(s)} <small class="muted">${list.length}</small></h2>
      <ul class="card list point-list">${list.map(p => {
        const t = rec[p.id]?.trained;
        return html`<li><a href="#/pourquoi/${p.id}"><span class="lv">${LEVEL_LABEL[p.level]}</span><span class="pt"><b>${p.title}</b><small>${p.cat}${t ? ` · entraînement : ${Math.round(t.best * 100)} %` : ''}</small></span>${icon('next')}</a></li>`;
      })}</ul>
    </section>`)}
    <p class="center"><button class="btn plain small" data-rediag>Refaire le diagnostic</button></p>`;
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
    <a class="back" href="${fromToday ? '#/' : '#/pourquoi'}">${icon('back')} ${fromToday ? 'Aujourd’hui' : 'Le pourquoi'}</a>
    <section class="page point">
      <header class="head">
        <p class="eyebrow">${p.cat} · ${LEVEL_LABEL[p.level]}</p>
        <h1 class="point-title">${p.title}</h1>
        ${badge(s)}
        ${s ? html`<p class="small muted">${STATUS[s].hint}</p>` : ''}
      </header>

      <aside class="note-box rule"><b>${icon('key')} La logique</b><p>${rich(p.logic)}</p></aside>
      <aside class="note-box image"><b>${icon('image')} Image mentale</b><p>${rich(p.image)}</p></aside>
      <aside class="note-box trap"><b>${icon('warning')} Le piège du francophone</b><p>${rich(p.french)}</p></aside>

      <h2 class="lesson-h">Exemples</h2>
      <ul class="examples">${p.examples.map(([en, note]) => html`<li><button class="say-line" data-line="${en.replace(/^"|" → .*$/g, '').replace(/ → .*$/, '')}" aria-label="Écouter">${icon('speaker')}</button><div><p lang="en">${en}</p><p class="small muted">${note}</p></div></li>`)}</ul>

      ${units.length ? html`<p class="small">Revoir dans le parcours : ${units.map((u, k) => html`${k ? ', ' : ''}<a href="#/unite/${u.id}/lesson">${u.en}</a>`)}</p>` : ''}

      <section class="card">
        <h3>${icon('bolt')} S'entraîner</h3>
        <p class="small muted">${plural(p.drill.length, 'question')} : la bonne phrase <b>et</b> la bonne raison. ${Math.round(POINT_PASS * 100)} % pour maîtriser le point ; les questions reviennent ensuite en révision.</p>
        ${rec?.trained ? html`<p class="small">Meilleur score : <b>${Math.round(rec.trained.best * 100)} %</b> (${plural(rec.trained.tries, 'essai')}).</p>` : ''}
        <button class="btn big block" data-drill>${rec?.trained ? 'Recommencer' : 'Commencer'} ${icon('arrow')}</button>
        <button class="btn plain small block" data-claude style="margin-top:.4rem">${icon('copy')} D'autres exemples expliqués par Claude</button>
      </section>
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
