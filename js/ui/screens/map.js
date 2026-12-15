// La carte : les sept îles (niveaux) et la route des unités, de A0 à C2.

import { html, raw, mount, $$, toast } from '../dom.js';
import { icon } from '../icons.js';
import { unitState, examState, levelStats, currentTarget, STEPS, unitProgress } from '../../core/progress.js';
import * as C from '../../services/content.js';
import { state, setCando } from '../../services/state.js';
import { startExam } from '../flows.js';
import { go } from '../router.js';
import { pathSwitch } from './grammar.js';

export function renderMap(view) {
  const cur = C.getCurriculum();
  const target = currentTarget(cur, state.progress, C.isAvailable);
  const totalUnits = cur.levels.reduce((a, l) => a + l.units.length, 0);
  const doneUnits = cur.levels.reduce((a, l) => a + levelStats(cur, state.progress, l.id).done, 0);
  mount(view, html`
    <section class="page map">
      ${pathSwitch('map')}
      <header class="screen-head">
        <h1 class="display">La Carte</h1>
        <p class="muted">${doneUnits} unités validées sur ${totalUnits} · de grand débutant à la maîtrise.</p>
      </header>
      ${cur.levels.map((l, li) => {
        const s = levelStats(cur, state.progress, l.id);
        const reached = li === 0 || state.progress.levels[cur.levels[li - 1].id]?.done;
        const ex = examState(cur, state.progress, l.id);
        const open = target.level === l.id || s.exam;
        return html`
        <details class="island ${reached ? '' : 'fog'} ${s.exam ? 'conquered' : ''}" ${open ? raw('open') : ''} id="ile-${l.id}">
          <summary>
            <span class="isle-cefr">${l.cefr}</span>
            <span class="isle-text"><b class="isle-name">${l.name}</b><small>${l.tagline}</small></span>
            <span class="isle-count">${s.done}/${s.total}</span>
          </summary>
          <div class="isle-body">
            <div class="isle-progress"><span style="width:${(s.done / s.total * 100).toFixed(0)}%"></span></div>
            <p class="small muted">Environ ${l.hours} h d'apprentissage cumulées pour atteindre ce niveau (repère Cambridge).</p>
            <details class="cando"><summary>Ce que tu sauras faire</summary>
              <ul>${l.cando.map((c, k) => {
                const key = `${l.id}:${k}`;
                return html`<li><label><input type="checkbox" data-cando="${key}" ${state.cando[key] ? raw('checked') : ''}> ${c}</label></li>`;
              })}</ul>
              <p class="small muted">Coche quand tu t'en sens capable : c'est ton auto-évaluation.</p>
            </details>
            <ol class="sea-route">
              ${l.units.map(u => {
                const st = unitState(cur, state.progress, u.id, C.isAvailable);
                const p = unitProgress(state.progress, u.id);
                const steps = STEPS.filter(x => p.steps[x.id]).length;
                const here = target.unit === u.id;
                return html`<li class="stop ${st} ${here ? 'here' : ''}">
                  <a href="#/unite/${u.id}" data-state="${st}">
                    <span class="stop-mark">${st === 'done' ? icon('check', 'mark-x') : st === 'locked' ? icon('lock') : st === 'planned' ? icon('hourglass') : here ? icon('compass') : icon('anchor')}</span>
                    <span class="stop-text"><b lang="en">${u.en}</b><small>${u.fr}${u.pro ? ' · pro' : ''}</small>
                      ${st === 'open' && steps ? html`<span class="mini-steps">${STEPS.map(x => html`<i class="${p.steps[x.id] ? 'on' : ''}"></i>`)}</span>` : ''}</span>
                  </a></li>`;
              })}
              <li class="stop exam ${ex}">
                <button data-exam="${l.id}" ${ex === 'locked' ? raw('disabled') : ''}>
                  <span class="stop-mark">${ex === 'done' ? icon('seal') : icon('star')}</span>
                  <span class="stop-text"><b>Examen ${l.cefr}</b><small>${ex === 'done' ? `réussi · ${Math.round((state.progress.levels[l.id]?.best ?? 0) * 100)} %` : ex === 'open' ? '25 questions · 75 % pour passer' : 'après toutes les unités'}</small></span>
                </button></li>
            </ol>
            <details class="resources"><summary>${icon('globe')} Ressources gratuites ${l.cefr}</summary>
              <ul>${l.resources.map(r => html`<li><a href="${r.u}" target="_blank" rel="noopener">${r.t}</a> <span class="tag">${r.k}</span><br><small class="muted">${r.d}</small></li>`)}</ul>
            </details>
          </div>
        </details>`;
      })}
    </section>`);
  $$('[data-state="locked"]', view).forEach(a => a.onclick = e => { e.preventDefault(); toast('Valide d’abord l’étape précédente du parcours.'); });
  $$('[data-exam]', view).forEach(b => b.onclick = () => startExam(b.dataset.exam, () => go('#/carte')));
  $$('[data-cando]', view).forEach(c => c.onchange = () => setCando(c.dataset.cando, c.checked));
  // Faire défiler jusqu'à la position actuelle.
  const here = view.querySelector('.stop.here');
  if (here) setTimeout(() => here.scrollIntoView({ block: 'center', behavior: 'smooth' }), 100);
}
