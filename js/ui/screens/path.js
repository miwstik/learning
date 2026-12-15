// Parcours : les sept niveaux (A0 → C2) et le chemin des unités de chacun.

import { html, raw, mount, $, $$, toast } from '../dom.js';
import { icon } from '../icons.js';
import { unitState, examState, levelStats, currentTarget, STEPS, unitProgress } from '../../core/progress.js';
import * as C from '../../services/content.js';
import { state, setCando } from '../../services/state.js';
import { startExam } from '../flows.js';
import { pathSwitch } from './grammar.js';

let shown = null; // niveau affiché (par défaut : celui en cours)

export function renderPath(view) {
  const cur = C.getCurriculum();
  const target = currentTarget(cur, state.progress, C.isAvailable);
  if (!shown || !cur.levels.some(l => l.id === shown)) shown = target.level ?? cur.levels[0].id;
  const l = cur.levels.find(x => x.id === shown);
  const li = cur.levels.indexOf(l);
  const s = levelStats(cur, state.progress, l.id);
  const ex = examState(cur, state.progress, l.id);
  const reached = li === 0 || state.progress.levels[cur.levels[li - 1].id]?.done;
  const units = l.units.map(u => ({ u, st: unitState(cur, state.progress, u.id, C.isAvailable) }));

  mount(view, html`
    <section class="page path-page">
      <header class="head">
        <p class="eyebrow">Ton chemin</p>
        <h1 class="h1">Parcours</h1>
      </header>
      ${pathSwitch('map')}

      <div class="levels" role="tablist" aria-label="Niveaux">${cur.levels.map((x, i) => {
        const ls = levelStats(cur, state.progress, x.id);
        const open = i === 0 || state.progress.levels[cur.levels[i - 1].id]?.done || x.id === target.level;
        return html`<button class="lvl ${x.id === shown ? 'on' : ''} ${ls.exam ? 'done' : ''} ${open ? '' : 'fog'}" data-lvl="${x.id}" role="tab" aria-selected="${x.id === shown}">
          <b>${x.cefr}</b><span>${ls.done}/${ls.total}</span><div class="p"><i style="width:${(ls.done / ls.total * 100).toFixed(0)}%"></i></div></button>`;
      })}</div>

      <div class="level-head">
        <h2>${l.cefr} · ${l.name}</h2>
        <p class="muted small">${l.tagline}</p>
        <div class="level-meta"><div class="bar-line"><span style="width:${(s.done / s.total * 100).toFixed(0)}%"></span></div>${s.done}/${s.total} unités</div>
        ${reached ? '' : html`<p class="small muted">${icon('lock')} Ce niveau s'ouvre après l'examen du niveau précédent.</p>`}
      </div>

      <ol class="path">
        ${units.map(({ u, st }) => {
          const p = unitProgress(state.progress, u.id);
          const steps = STEPS.filter(x => p.steps[x.id]).length;
          const here = target.unit === u.id;
          return html`<li class="stop ${st} ${here ? 'here' : ''}">
            <a href="#/unite/${u.id}" data-state="${st}">
              <span class="stop-mark">${st === 'done' ? icon('check') : st === 'locked' ? icon('lock') : st === 'planned' ? icon('clock') : here ? icon('play') : icon('book')}</span>
              <span class="stop-text"><b lang="en">${u.en}</b><small>${u.fr}${u.pro ? ' · pro' : ''}${st === 'planned' ? ' · bientôt' : ''}</small>
                ${st === 'open' && steps && !here ? html`<span class="mini-steps">${STEPS.map(x => html`<i class="${p.steps[x.id] ? 'on' : ''}"></i>`)}</span>` : ''}
                ${here ? html`<span class="go-pill">${steps ? `Continuer · étape ${steps + 1}/${STEPS.length}` : 'Commencer'}</span>` : ''}</span>
            </a></li>`;
        })}
        <li class="stop exam ${ex}">
          <button data-exam="${l.id}" ${ex === 'locked' ? raw('disabled') : ''}>
            <span class="stop-mark">${icon(ex === 'done' ? 'trophy' : 'medal')}</span>
            <span class="stop-text"><b>Examen ${l.cefr}</b><small>${ex === 'done' ? `Réussi · ${Math.round((state.progress.levels[l.id]?.best ?? 0) * 100)} %` : ex === 'open' ? '25 questions · 75 % pour passer' : 'Après toutes les unités'}</small></span>
          </button></li>
      </ol>

      <details class="card cando"><summary>${icon('check')} Ce que tu sauras faire</summary>
        <ul>${l.cando.map((c, k) => {
          const key = `${l.id}:${k}`;
          return html`<li><label><input type="checkbox" data-cando="${key}" ${state.cando[key] ? raw('checked') : ''}> <span>${c}</span></label></li>`;
        })}</ul>
        <p class="small muted">Coche quand tu t'en sens capable. Environ ${l.hours} h d'apprentissage cumulées pour ce niveau (repère Cambridge).</p>
      </details>
      <details class="card resources"><summary>${icon('globe')} Ressources gratuites ${l.cefr}</summary>
        <ul>${l.resources.map(r => html`<li><a href="${r.u}" target="_blank" rel="noopener">${r.t}</a> <span class="tag">${r.k}</span><br><small class="muted">${r.d}</small></li>`)}</ul>
      </details>
    </section>`);

  $$('[data-lvl]', view).forEach(b => b.onclick = () => {
    if (b.dataset.lvl === shown) return;
    shown = b.dataset.lvl;
    renderPath(view);
    view.classList.remove('enter'); void view.offsetWidth; view.classList.add('enter');
  });
  $$('[data-state="locked"]', view).forEach(a => a.onclick = e => { e.preventDefault(); toast('Termine d’abord l’unité précédente.'); });
  $$('[data-exam]', view).forEach(b => b.onclick = () => startExam(b.dataset.exam, () => renderPath(view)));
  $$('[data-cando]', view).forEach(c => c.onchange = () => setCando(c.dataset.cando, c.checked));
  // Le niveau choisi reste visible dans la bande, et l'unité en cours à l'écran.
  $('.lvl.on', view)?.scrollIntoView({ inline: 'center', block: 'nearest' });
  const here = $('.stop.here', view);
  // On ne fait défiler que si l'unité en cours est hors de l'écran (sinon le titre resterait visible).
  if (here && here.getBoundingClientRect().bottom > innerHeight - 110) setTimeout(() => here.scrollIntoView({ block: 'center', behavior: 'smooth' }), 250);
}
