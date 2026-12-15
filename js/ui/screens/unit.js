// Page d'une unité et ses étapes de contenu : découverte du vocabulaire, leçon, dialogue,
// prononciation, tâche d'expression. Les séries d'exercices passent par le lecteur.

import { html, raw, mount, $, $$, rich, toast } from '../dom.js';
import { icon, flag } from '../icons.js';
import { bindSay, runPlayer } from '../player.js';
import { STEPS, unitProgress, unitState, nextStep } from '../../core/progress.js';
import { speakEx, shuffle } from '../../core/exercises.js';
import * as C from '../../services/content.js';
import * as speech from '../../services/speech.js';
import * as web from '../../services/web.js';
import { state, tick, saveWriting } from '../../services/state.js';
import { finishStep, runUnitSeries, session } from '../flows.js';
import { go } from '../router.js';

const SERIES = new Set(['vocab-drill', 'practice', 'test']);

function backBar(href, label) {
  return html`<a class="back" href="${href}">${icon('back')} ${label}</a>`;
}

/** Accès à une étape : strict, dans l'ordre (les étapes déjà faites restent rejouables). */
function stepOpen(unitId, stepId) {
  const p = unitProgress(state.progress, unitId);
  const idx = STEPS.findIndex(s => s.id === stepId);
  return STEPS.slice(0, idx).every(s => p.steps[s.id]) || p.steps[stepId];
}

export function renderUnit(view, unitId) {
  const unit = C.getUnit(unitId);
  const o = C.outline(unitId);
  if (!o) return mount(view, html`<p>Unité inconnue.</p>`);
  const cur = C.getCurriculum();
  const st = unitState(cur, state.progress, unitId, C.isAvailable);
  if (!unit || st === 'planned') {
    return mount(view, html`${backBar('#/parcours', 'Parcours')}
      <section class="page"><p class="eyebrow">${o.levelName}</p><h1 class="title-en" lang="en">${o.en}</h1><h2 class="title-fr">${o.fr}</h2>
      <div class="card"><h3>${icon('clock')} Bientôt disponible</h3><p class="small muted">Le contenu de cette unité n'est pas encore rédigé. Au programme : ${o.g} · ${o.l} · prononciation : ${o.p}.</p></div></section>`);
  }
  if (st === 'locked') {
    return mount(view, html`${backBar('#/parcours', 'Parcours')}
      <section class="page"><h1 class="title-en" lang="en">${o.en}</h1><div class="card"><h3>${icon('lock')} Pas encore ouverte</h3><p class="small muted">Valide d'abord l'unité précédente : le parcours se suit dans l'ordre.</p></div></section>`);
  }
  const p = unitProgress(state.progress, unitId);
  const next = nextStep(state.progress, unitId);
  const nextLabel = STEPS.find(x => x.id === next)?.label;
  mount(view, html`
    ${backBar('#/parcours', 'Parcours')}
    <section class="page unit-page">
      <header class="head">
        <p class="eyebrow">${o.levelName} · ${unitId.toUpperCase()} ${o.pro ? html`<span class="badge pro">pro</span>` : ''}</p>
        <h1 class="title-en" lang="en">${o.en}</h1>
        <p class="title-fr">${o.fr}</p>
        <p class="unit-goal">${icon('target')} ${unit.goal}</p>
        ${next && stepOpen(unitId, next) ? html`<a class="btn big block" href="#/unite/${unitId}/${next}">${Object.keys(p.steps).length ? 'Continuer' : 'Commencer'} · ${nextLabel} ${icon('arrow')}</a>` : ''}
        ${p.done ? html`<p class="stamp good">${icon('check')} Unité validée</p>` : ''}
      </header>
      <ol class="card list route">
        ${STEPS.map((s, i) => {
          const done = !!p.steps[s.id];
          const open = stepOpen(unitId, s.id);
          const isNext = s.id === next;
          return html`<li class="route-step ${done ? 'done' : ''} ${isNext ? 'next' : ''} ${open ? '' : 'locked'}">
            <a href="${open ? `#/unite/${unitId}/${s.id}` : '#'}" data-step="${s.id}" ${open ? '' : raw('aria-disabled="true"')}>
              <span class="route-mark">${done ? icon('check') : open ? icon(s.icon) : icon('lock')}</span>
              <span class="route-label"><b>${s.label}</b><small>${s.id === 'test' && p.best ? `meilleur score ${Math.round(p.best * 100)} %` : `~${s.min} min`}</small></span>
              ${isNext ? html`<span class="route-go">${icon('next')}</span>` : ''}
            </a></li>`;
        })}
      </ol>
      <section class="card">
        <h3>${icon('chat')} Pour aller plus loin</h3>
        <p class="small muted">Fais une vraie conversation sur ce thème avec Claude : le prompt est copié, il te reste à le coller.</p>
        <button class="btn ghost block" data-roleplay>${icon('copy')} Jeu de rôle avec Claude</button>
      </section>
    </section>`);
  $$('[aria-disabled]', view).forEach(a => a.onclick = e => { e.preventDefault(); toast('Termine d’abord l’étape précédente.'); });
  $('[data-roleplay]', view).onclick = async () => {
    const ok = await web.askClaude(web.roleplayPrompt({ level: o.level, topic: `${o.en} (${o.fr}) – ${o.l}`, grammar: o.g, words: unit.vocab.slice(0, 12).map(v => v.en) }));
    toast(ok ? 'Prompt copié : colle-le dans Claude.' : 'Copie impossible : sélectionne le texte manuellement.');
  };
}

export function renderStep(view, unitId, stepId) {
  const unit = C.getUnit(unitId);
  if (!unit || !stepOpen(unitId, stepId)) return go(`#/unite/${unitId}`);
  // Retour : à la séance du jour si l'étape a été lancée depuis « Aujourd'hui », sinon à l'unité.
  const back = () => {
    if (session.returnTo === `${unitId}/${stepId}`) { session.returnTo = null; go('#/'); }
    else go(`#/unite/${unitId}`);
  };
  if (stepId === 'practice' || stepId === 'test') {
    renderUnit(view, unitId);
    runUnitSeries(unitId, stepId, back);
    return;
  }
  const R = { vocab: vocabStep, lesson: lessonStep, dialogue: dialogueStep, pron: pronStep, task: taskStep }[stepId];
  R(view, unit, back);
  bindSay(view);
}

// ---------- 1. Découverte du vocabulaire ----------
function vocabStep(view, unit, back) {
  let i = 0;
  const words = unit.vocab;
  const draw = async () => {
    const v = words[i];
    mount(view, html`
      ${backBar(`#/unite/${unit.id}`, unit.en)}
      <section class="page">
        <p class="eyebrow">Vocabulaire · ${i + 1}/${words.length}</p>
        <article class="card word-card">
          <p class="word" lang="en">${v.en}</p>
          <p class="ipa" aria-live="polite"></p>
          <div class="audio-row">
            <button class="btn round" data-acc="us" aria-label="Accent américain">${flag('us')}</button>
            <button class="btn round big" data-acc="" aria-label="Écouter">${icon('speaker')}</button>
            <button class="btn round" data-acc="uk" aria-label="Accent britannique">${flag('uk')}</button>
          </div>
          <p class="meaning">${v.fr}</p>
          ${v.note ? html`<p class="note">${v.note}</p>` : ''}
          ${v.ex ? html`<div class="example"><button class="say-line" data-line="${v.ex}">${icon('speaker')}</button><div><p lang="en">${v.ex}</p><p class="small muted">${v.exFr ?? ''}</p></div></div>` : ''}
        </article>
        <div class="row nav-row">
          <button class="btn ghost big" data-prev ${i === 0 ? raw('disabled') : ''} aria-label="Mot précédent">${icon('back')}</button>
          ${i < words.length - 1
            ? html`<button class="btn grow big" data-next>Mot suivant ${icon('arrow')}</button>`
            : html`<button class="btn grow big" data-drill>S'entraîner sur ces ${words.length} mots ${icon('bolt')}</button>`}
        </div>
        <details class="card all-words"><summary>Voir toute la liste</summary>
          <ul>${words.map((w, k) => html`<li><button class="link" data-goto="${k}" lang="en">${w.en}</button> — ${w.fr}</li>`)}</ul></details>
      </section>`);
    $$('[data-acc]', view).forEach(b => b.onclick = () => speech.speak(v.en, { accent: b.dataset.acc || undefined }));
    $$('[data-line]', view).forEach(b => b.onclick = () => speech.speak(b.dataset.line));
    $('[data-prev]', view).onclick = () => { i--; draw(); };
    const n = $('[data-next]', view); if (n) n.onclick = () => { i++; tick(); draw(); };
    const d = $('[data-drill]', view); if (d) d.onclick = () => runUnitSeries(unit.id, 'vocab', back);
    $$('[data-goto]', view).forEach(b => b.onclick = () => { i = Number(b.dataset.goto); draw(); });
    speech.speak(v.en);
    const ipa = await C.ipaFor(v.en).catch(() => null);
    const el = $('.ipa', view);
    if (el && ipa) mount(el, ipa.us === ipa.uk ? html`<span>${ipa.us}</span>` : html`${flag('us')} <span>${ipa.us}</span> ${flag('uk')} <span>${ipa.uk}</span>`);
  };
  draw();
}

// ---------- 2. Leçon ----------
function lessonBlock(b) {
  if (b.h) return html`<h2 class="lesson-h">${b.h}</h2>`;
  if (b.p) return html`<p>${rich(b.p)}</p>`;
  if (b.rule) return html`<aside class="note-box rule"><b>${icon('key')} Règle</b><p>${rich(b.rule)}</p></aside>`;
  if (b.tip) return html`<aside class="note-box tip"><b>${icon('bulb')} Astuce</b><p>${rich(b.tip)}</p></aside>`;
  if (b.trap) return html`<aside class="note-box trap"><b>${icon('warning')} Piège du francophone</b><p>${rich(b.trap)}</p></aside>`;
  if (b.ukus) return html`<aside class="note-box ukus"><b>${flag('uk')} ${flag('us')}</b><p>${rich(b.ukus)}</p></aside>`;
  if (b.table) return html`<div class="table-wrap"><table>
    ${b.head ? html`<thead><tr>${b.head.map(c => html`<th>${rich(c)}</th>`)}</tr></thead>` : ''}
    <tbody>${b.table.map(r => html`<tr>${r.map(c => html`<td>${rich(c)}</td>`)}</tr>`)}</tbody></table></div>`;
  if (b.ex) return html`<ul class="examples">${b.ex.map(([en, fr]) => html`<li><button class="say-line" data-line="${en}" aria-label="Écouter">${icon('speaker')}</button><div><p lang="en">${en}</p><p class="small muted">${fr}</p></div></li>`)}</ul>`;
  return '';
}

function lessonStep(view, unit, back) {
  const o = C.outline(unit.id);
  mount(view, html`
    ${backBar(`#/unite/${unit.id}`, unit.en)}
    <article class="page lesson">
      <p class="eyebrow">Leçon · ${o.g}</p>
      <h1 class="title-en" lang="en">${o.en}</h1>
      ${unit.lesson.map(lessonBlock)}
      <div class="end-actions"><button class="btn big grow" data-done>J'ai compris ${icon('check')}</button></div>
    </article>`);
  $$('[data-line]', view).forEach(b => b.onclick = () => speech.speak(b.dataset.line));
  $('[data-done]', view).onclick = async () => { await finishStep(unit.id, 'lesson'); back(); };
}

// ---------- 3. Dialogue ----------
function dialogueStep(view, unit, back) {
  const d = unit.dialogue;
  let hidden = true;
  let showFr = state.settings.showFrench;
  let ctrl = null;
  const lines = d.lines.map(l => ({ ...l, who: d.cast[l.s] }));
  const draw = () => {
    mount(view, html`
      ${backBar(`#/unite/${unit.id}`, unit.en)}
      <section class="page dialogue">
        <p class="eyebrow">Dialogue</p>
        <h1 class="title-en" lang="en">${d.title}</h1>
        <p class="scene">${d.scene}</p>
        <ol class="method">
          <li>Écoute d'abord <b>sans lire</b> : qu'as-tu compris ?</li>
          <li>Réécoute en lisant, réplique par réplique.</li>
          <li>Répète chaque réplique (shadowing).</li>
        </ol>
        <div class="row wrap">
          <button class="btn small" data-playall>${icon('play')} Tout écouter</button>
          <button class="btn ghost small" data-toggle-text>${icon('eye')} ${hidden ? 'Afficher le texte' : 'Masquer le texte'}</button>
          <button class="btn ghost small" data-toggle-fr>${showFr ? 'Masquer' : 'Afficher'} le français</button>
        </div>
        <ul class="script ${hidden ? 'blurred' : ''}">
          ${lines.map((l, k) => html`<li data-k="${k}" class="side-${l.s === lines[0].s ? 'a' : 'b'}">
            <span class="who">${l.who.name} ${flag(l.who.accent)}</span>
            <button class="bubble" data-k="${k}"><span lang="en">${l.en}</span>${showFr ? html`<small>${l.fr}</small>` : ''}</button></li>`)}
        </ul>
        <div class="end-actions column">
          <button class="btn big grow" data-shadow>${icon('mic')} Répéter les répliques</button>
          <button class="btn ghost" data-done>Terminer l'étape</button>
        </div>
      </section>`);
    $('[data-toggle-text]', view).onclick = () => { hidden = !hidden; draw(); };
    $('[data-toggle-fr]', view).onclick = () => { showFr = !showFr; draw(); };
    $$('.bubble', view).forEach(b => b.onclick = () => {
      if (hidden) { hidden = false; draw(); }
      const l = lines[Number(b.dataset.k)];
      speech.speak(l.en, { accent: l.who.accent });
    });
    $('[data-playall]', view).onclick = () => {
      ctrl?.abort();
      ctrl = new AbortController();
      const all = $$('.script li', view);
      speech.speakSequence(lines.map(l => ({ text: l.en, accent: l.who.accent })), {
        signal: ctrl.signal,
        onLine: k => all.forEach((li, j) => li.classList.toggle('speaking', j === k)),
      });
    };
    $('[data-shadow]', view).onclick = () => {
      ctrl?.abort();
      runPlayer({
        title: 'Shadowing', mode: 'free',
        items: lines.map((l, k) => speakEx(l.en, l.fr, `${unit.id}:shadow${k}`, { accent: l.who.accent, instr: `${l.who.name} — écoute, puis répète avec la même mélodie.` })),
        onDone: async r => { if (r) { await finishStep(unit.id, 'dialogue'); back(); } },
      });
    };
    $('[data-done]', view).onclick = async () => { ctrl?.abort(); speech.stopAudio(); await finishStep(unit.id, 'dialogue'); back(); };
  };
  draw();
}

// ---------- 4. Prononciation ----------
function pronStep(view, unit, back) {
  const p = unit.pron;
  mount(view, html`
    ${backBar(`#/unite/${unit.id}`, unit.en)}
    <section class="page pron">
      <p class="eyebrow">Prononciation · ${p.focus}</p>
      <h1 class="title-fr">${p.title}</h1>
      <p>${rich(p.explain)}</p>
      <h3>Écoute et répète</h3>
      <div class="word-grid">${p.words.map(w => html`<div class="pw"><button class="pw-main" data-w="${w}" lang="en">${w}</button>
        <span class="pw-acc"><button data-w="${w}" data-acc="us">${flag('us')}</button><button data-w="${w}" data-acc="uk">${flag('uk')}</button></span></div>`)}</div>
      ${p.pairs?.length ? html`<h3>Paires minimales</h3><p class="small muted">Deux mots qui ne diffèrent que par un son : entraîne ton oreille.</p>
        <ul class="pairs">${p.pairs.map(([a, b]) => html`<li><button data-w="${a}" lang="en">${a}</button><span>/</span><button data-w="${b}" lang="en">${b}</button></li>`)}</ul>` : ''}
      ${p.tip ? html`<aside class="note-box tip"><b>${icon('bulb')} Astuce</b><p>${rich(p.tip)}</p></aside>` : ''}
      <p class="small"><a href="https://youglish.com/search/${encodeURIComponent(p.words[0])}/english" target="_blank" rel="noopener">${icon('globe')} Entendre « ${p.words[0]} » dans de vraies vidéos (YouGlish)</a></p>
      <div class="end-actions column">
        <button class="btn big grow" data-game>${p.pairs?.length ? 'Jeu d’écoute puis répétition' : 'Répéter les phrases'} ${icon('arrow')}</button>
      </div>
    </section>`);
  $$('[data-w]', view).forEach(b => b.onclick = () => speech.speak(b.dataset.w, { accent: b.dataset.acc || undefined }));
  $('[data-game]', view).onclick = () => {
    const ear = (p.pairs ?? []).flatMap(([a, b], k) => {
      const target = Math.random() < 0.5 ? a : b;
      return [{ id: `${unit.id}:pair${k}`, t: 'mcq', instr: 'Quel mot entends-tu ?', q: null, audio: target, autoplay: true, opts: shuffle([a, b]), a: -1, target }];
    }).map(it => ({ ...it, a: it.opts.indexOf(it.target) }));
    const say = (p.sentences ?? []).map((s, k) => speakEx(s, null, `${unit.id}:pron${k}`));
    runPlayer({
      title: 'Prononciation', mode: 'free', items: [...ear, ...say],
      onDone: async r => { if (r) { await finishStep(unit.id, 'pron'); back(); } },
    });
  };
}

// ---------- 5. Tâche : parler et écrire ----------
function taskStep(view, unit, back) {
  const t = unit.task;
  const o = C.outline(unit.id);
  const variant = state.settings.accent === 'uk' ? 'en-GB' : 'en-US';
  mount(view, html`
    ${backBar(`#/unite/${unit.id}`, unit.en)}
    <section class="page task">
      <p class="eyebrow">À toi</p>
      <h1 class="title-fr">Parler & écrire</h1>
      <div class="card">
        <h3>${icon('mic')} À l'oral</h3>
        <p>${t.speak}</p>
        ${speech.recorderAvailable() ? html`<button class="btn ghost" data-rec>${icon('mic')} M'enregistrer</button><div class="rec-out"></div>` : html`<p class="small muted">Parle à voix haute : l'enregistrement n'est pas disponible sur cet appareil.</p>`}
      </div>
      <div class="card">
        <h3>${icon('pen')} À l'écrit</h3>
        <p>${t.write}</p>
        <textarea class="writing" lang="en" rows="6" autocapitalize="sentences" spellcheck="false" placeholder="Écris en anglais…"></textarea>
        <div class="row wrap">
          <button class="btn small" data-check>${icon('check')} Vérifier</button>
          <button class="btn ghost small" data-claude>${icon('copy')} Correction par Claude</button>
        </div>
        <div class="lt-out" aria-live="polite"></div>
        ${t.checklist ? html`<ul class="checklist">${t.checklist.map(c => html`<li><label><input type="checkbox"> ${c}</label></li>`)}</ul>` : ''}
        <details><summary>Voir un modèle</summary><pre class="model" lang="en">${t.model}</pre>
          <button class="btn ghost small" data-model>${icon('speaker')} Écouter le modèle</button></details>
      </div>
      <div class="end-actions"><button class="btn big grow" data-done>Terminer l'étape ${icon('check')}</button></div>
    </section>`);
  const area = $('.writing', view);
  const draftKey = `draft:${unit.id}`;
  area.value = localStorage.getItem(draftKey) ?? '';
  area.oninput = () => { localStorage.setItem(draftKey, area.value); tick(); };
  $('[data-model]', view).onclick = () => speech.speak(t.model.replace(/\n/g, ' '));
  const rec = $('[data-rec]', view);
  let session = null;
  if (rec) rec.onclick = async () => {
    const out = $('.rec-out', view);
    if (!session) {
      try { session = await speech.startRecording(); rec.innerHTML = `${icon('stop').s} Arrêter`; rec.classList.add('listening'); }
      catch { toast('Micro indisponible.'); }
      return;
    }
    const url = await session.stop();
    session = null;
    rec.classList.remove('listening');
    rec.innerHTML = `${icon('mic').s} Recommencer`;
    mount(out, html`<button class="btn ghost small" data-me>${icon('play')} Réécouter</button><p class="small muted">Écoute-toi : est-ce fluide ? as-tu utilisé les mots de l'unité ?</p>`);
    $('[data-me]', out).onclick = () => speech.playUrl(url);
  };
  $('[data-check]', view).onclick = async () => {
    const text = area.value.trim();
    const out = $('.lt-out', view);
    if (!text) return toast('Écris d’abord quelque chose.');
    mount(out, html`<p class="muted">Vérification…</p>`);
    try {
      const matches = await web.grammarCheck(text, variant);
      mount(out, renderMatches(text, matches));
    } catch (e) { mount(out, html`<p class="warn small">${e.message}</p>`); }
  };
  $('[data-claude]', view).onclick = async () => {
    const text = area.value.trim();
    if (!text) return toast('Écris d’abord quelque chose.');
    const ok = await web.askClaude(web.correctionPrompt({ text, level: o.level, task: t.write, variant: state.settings.accent }));
    toast(ok ? 'Prompt copié : colle-le dans Claude.' : 'Copie impossible.');
  };
  $('[data-done]', view).onclick = async () => {
    const text = area.value.trim();
    if (text) { await saveWriting({ unit: unit.id, task: t.write, text }); localStorage.removeItem(draftKey); }
    await finishStep(unit.id, 'task');
    back();
  };
}

/** Texte avec les problèmes surlignés + liste de suggestions LanguageTool. */
export function renderMatches(text, matches) {
  if (!matches.length) return html`<p class="good-text">${icon('check')} Aucune erreur détectée.</p><p class="small muted">Un correcteur ne voit pas tout : compare aussi au modèle.</p>`;
  let out = '', pos = 0;
  matches.forEach((m, k) => {
    out += escapeText(text.slice(pos, m.offset));
    out += `<mark class="lt-${m.type === 'misspelling' ? 'spell' : 'gram'}" title="${escapeText(m.message)}">${escapeText(text.slice(m.offset, m.offset + m.length))}<sup>${k + 1}</sup></mark>`;
    pos = m.offset + m.length;
  });
  out += escapeText(text.slice(pos));
  return html`<p class="lt-text" lang="en">${raw(out.replace(/\n/g, '<br>'))}</p>
    <ol class="lt-list">${matches.map(m => html`<li><span lang="en">${m.message}</span>${m.replacements.length ? html` → <b lang="en">${m.replacements.join(' / ')}</b>` : ''}</li>`)}</ol>`;
}
const escapeText = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
