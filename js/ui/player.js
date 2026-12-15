// Lecteur d'exercices : affiche une série, vérifie, explique, reprogramme les révisions
// et note les erreurs à reprendre. Utilisé par les leçons, les épreuves, les révisions et la pratique.

import { html, raw, mount, $, $$, rich, gap, confirmBox, pct } from './dom.js';
import { icon } from './icons.js';
import { check, speechScore } from '../core/check.js';
import { preview } from '../core/fsrs.js';
import { shuffle } from '../core/exercises.js';
import * as speech from '../services/speech.js';
import { state, tick, flushTime, reviewCard, recordError, recordReefSuccess } from '../services/state.js';
import { sfx, confetti, countUp } from './fx.js';

/**
 * @param {object} o
 * @param {string} o.title
 * @param {Array} o.items          exercices
 * @param {'learn'|'test'|'review'|'reefs'|'free'|'diag'} o.mode
 *        learn  : leçon (erreurs reposées, notes collectées pour créer les cartes)
 *        test   : épreuve (pas d'indice, pas de deuxième chance, score compté)
 *        review : révisions espacées (chaque réponse reprogramme la carte)
 *        reefs  : reprise des erreurs
 *        free   : pratique libre (rien n'est enregistré sauf les erreurs)
 *        diag   : diagnostic (aucune correction affichée ; chaque réponse est transmise à onAnswer)
 * @param {(r: object) => void} [o.onDone]   appelé avec le résultat à la fermeture
 * @param {(r: object) => any} [o.summary]   contenu HTML additionnel du bilan
 * @param {string} [o.doneLabel]
 * @param {(it: object, a: object) => any} [o.onAnswer]  diagnostic : { ok, conf, reasonOk } par question
 * @param {boolean} [o.skipResult]  fermer directement à la fin, sans écran de bilan
 */
export function runPlayer({ title, items, mode = 'learn', onDone, summary, doneLabel = 'Continuer', onAnswer, skipResult = false }) {
  const root = document.createElement('div');
  root.className = 'player';
  document.body.append(root);
  document.body.classList.add('in-player');

  const queue = items.map(it => ({ ...it, _first: true }));
  const total = queue.length;
  const st = { i: 0, done: 0, correct: 0, grades: {}, errors: [], answered: false, current: null, started: Date.now(), streak: 0, best: 0, shown: 0 };
  const isExam = mode === 'test';

  function close(result) {
    speech.stopAudio();
    flushTime();
    root.classList.add('leaving');
    setTimeout(() => { root.remove(); document.body.classList.remove('in-player'); }, 200);
    onDone?.(result);
  }

  async function exit() {
    if (st.done > 0 && st.done < total && !(await confirmBox('Quitter cette série ? Les réponses déjà données sont gardées, mais la série ne sera pas validée.', { ok: 'Quitter', cancel: 'Rester' }))) return;
    close(null);
  }

  function frame(body) {
    mount(root, html`
      <header class="player-top">
        <button class="icon-btn" data-act="exit" aria-label="Quitter">${icon('cross')}</button>
        <div class="pbar" aria-hidden="true"><span style="width:${(st.shown * 100).toFixed(1)}%"></span></div>
        <span class="combo ${st.streak >= 2 ? 'show' : ''}" aria-label="Bonnes réponses d'affilée">×${st.streak}</span>
        <span class="player-count">${Math.min(st.done + 1, total)}/${total}</span>
      </header>
      <main class="player-body in">${body}</main>
      <footer class="player-foot"></footer>`);
    $('[data-act="exit"]', root).onclick = exit;
    requestAnimationFrame(setBar);
  }

  /** Barre de progression : animée depuis sa dernière position. */
  function setBar() {
    st.shown = total ? st.done / total : 0;
    const bar = $('.pbar span', root);
    if (bar) bar.style.width = `${(st.shown * 100).toFixed(1)}%`;
  }

  /** Compteur de bonnes réponses d'affilée (au premier essai). */
  function setCombo(ok) {
    st.streak = ok ? st.streak + 1 : 0;
    st.best = Math.max(st.best, st.streak);
    const c = $('.combo', root);
    if (!c) return;
    c.textContent = `×${st.streak}`;
    c.classList.toggle('show', st.streak >= 2);
    if (st.streak >= 2) { c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump'); }
  }

  // ---------- Affichage d'un exercice ----------
  function next() {
    if (!queue.length) return finish();
    st.current = queue.shift();
    st.answered = false;
    const it = st.current;
    const view = RENDER[it.t];
    if (!view) { console.warn('Type inconnu', it); return next(); }
    frame(html`<p class="instr">${it.instr ?? ''}</p>${view.body(it)}`);
    root.querySelector('.player-body').scrollTop = 0;
    view.bind?.(it);
    const audioBtn = $('[data-audio]', root);
    if (audioBtn) audioBtn.onclick = () => speech.speak(it.audio, { accent: it.accent });
    const slowBtn = $('[data-slow]', root);
    if (slowBtn) slowBtn.onclick = () => speech.speak(it.audio, { accent: it.accent, rate: 0.6 });
    if (it.autoplay && it.audio) setTimeout(() => speech.speak(it.audio, { accent: it.accent }), 250);
    bindSay(root);
  }

  const audioButtons = it => it.audio ? html`<div class="audio-row">
    <button class="btn round big" data-audio aria-label="Écouter">${icon('speaker')}</button>
    <button class="btn round" data-slow aria-label="Écouter lentement">${icon('slow')}</button></div>` : '';

  // ---------- Correction ----------
  async function grade(ok, { close: almost = false, given = '', expected = null, note = null, diff = null, manual = null } = {}) {
    if (st.answered) return;
    st.answered = true;
    tick();
    const it = st.current;
    const first = it._first;
    if (first) { st.done++; if (ok) st.correct++; setCombo(ok); }
    setBar();
    (ok ? (almost ? sfx.almost : sfx.good) : sfx.bad)();
    const g = manual ?? (ok ? (almost ? 2 : 3) : 1);
    if (it.ref && first) {
      st.grades[it.ref] = Math.min(st.grades[it.ref] ?? 4, g);
      if (mode === 'review') await reviewCard(it.ref, g, { mode: it.t });
    }
    if (!ok && it.t !== 'flip' && it.t !== 'speak') {
      // Les associations ratées sont reposées, mais ne vont pas dans « Mes erreurs » (trop globales).
      if (it.t !== 'match') {
        st.errors.push({ item: it, given });
        if (mode !== 'free' || it.ref) await recordError(it, given);
      }
      if (!isExam && first && mode !== 'reefs') queue.push({ ...it, _first: false, tiles: it.tiles ? shuffle(it.tiles) : undefined });
    } else if (ok && mode === 'reefs' && first) {
      await recordReefSuccess(it.id);
    }
    feedback(ok, { almost, given, expected, note, diff, g });
  }

  function feedback(ok, { almost, expected, note, diff }) {
    const it = st.current;
    const foot = $('.player-foot', root);
    const showExpected = expected && (!ok || almost);
    const englishAnswer = expected && it.lang !== 'fr';
    const canOverride = !ok && !isExam && it.t === 'type';
    // Explication : repliée quand tout est juste, visible sinon.
    const why = [it.t === 'why' ? it.reasons[it.r] : null, it.why].filter(Boolean);
    const clean = ok && !almost;
    mount(foot, html`
      <div class="verdict ${ok ? (almost ? 'almost' : 'good') : 'bad'}" role="status">
        <div class="verdict-head">${icon(ok ? 'check' : 'cross')}
          <strong>${ok ? (almost ? 'Presque !' : pickPraise()) : 'Pas tout à fait'}</strong>
          ${englishAnswer ? html`<button class="icon-btn" data-hear aria-label="Écouter la réponse">${icon('speaker')}</button>` : ''}
        </div>
        ${diff?.length && !ok ? html`<p class="diff">${diff.map(d => html`<span class="d-${d.k}">${d.w}</span> `)}</p>` : ''}
        ${showExpected ? html`<p class="expected">Réponse : <b lang="en">${expected}</b></p>` : ''}
        ${note ? html`<p class="note">${note}</p>` : ''}
        ${why.length ? (clean
          ? html`<details class="why-more"><summary>Pourquoi ?</summary>${why.map(w => html`<p>${rich(w)}</p>`)}</details>`
          : why.map(w => html`<p class="why">${rich(w)}</p>`)) : ''}
        ${it.after ? html`<p class="after">${it.after}</p>` : ''}
        ${it.reveal && !ok ? html`<p class="after">${it.reveal.en} = ${it.reveal.fr}</p>` : ''}
        <div class="row">
          ${canOverride ? html`<button class="btn ghost" data-override>J'avais juste</button>` : ''}
          <button class="btn big grow" data-next>Continuer</button>
        </div>
      </div>`);
    foot.classList.add('show');
    const hear = $('[data-hear]', foot);
    if (hear) hear.onclick = () => speech.speak(expected, { accent: it.accent });
    if (englishAnswer && it.t !== 'mcq' && (!ok || almost)) speech.speak(expected, { accent: it.accent });
    const nextBtn = $('[data-next]', foot);
    nextBtn.onclick = next;
    nextBtn.focus({ preventScroll: true });
    const ov = $('[data-override]', foot);
    if (ov) ov.onclick = async () => {
      // L'apprenant estime sa réponse correcte (variante non prévue) : on la compte juste.
      st.correct++;
      st.errors.pop();
      const k = queue.findIndex(q => q.id === it.id && !q._first);
      if (k >= 0) queue.splice(k, 1);
      if (it.ref) {
        st.grades[it.ref] = 3;
        if (mode === 'review') await reviewCard(it.ref, 3, { mode: 'override' });
      }
      next();
    };
  }

  // ---------- Bilan ----------
  function finish() {
    speech.stopAudio();
    flushTime();
    const score = total ? st.correct / total : 1;
    const result = { score, total, correct: st.correct, grades: st.grades, errors: st.errors, ms: Date.now() - st.started };
    if (skipResult) return close(result);
    const extra = summary?.(result);
    const good = score >= 0.8;
    const secs = Math.max(1, Math.round(result.ms / 1000));
    mount(root, html`
      <main class="player-body result">
        <div class="result-in">
          <div class="medal ${good ? '' : 'meh'}">${icon(good ? 'trophy' : 'target')}</div>
          <h1>${good ? (score === 1 ? 'Sans faute !' : 'Bravo !') : 'Encore un effort'}</h1>
          <p class="muted" style="margin:0">${st.correct} bonne${st.correct > 1 ? 's' : ''} réponse${st.correct > 1 ? 's' : ''} sur ${total} au premier essai</p>
          <div class="kpis">
            <div class="kpi"><b data-to="${Math.round(score * 100)}" data-suf=" %">${pct(score)}</b><small>réussite</small></div>
            <div class="kpi"><b data-to="${st.best}">${st.best}</b><small>meilleure série</small></div>
            <div class="kpi"><b data-to="${secs >= 90 ? Math.round(secs / 60) : secs}" data-suf="${secs >= 90 ? ' min' : ' s'}">${secs}</b><small>durée</small></div>
          </div>
          ${extra ?? ''}
          ${st.errors.length ? html`<section class="card">
            <h3>${icon('refresh')} À retenir</h3>
            <ul class="err-list">${dedupe(st.errors).map(e => html`<li>${describe(e.item)} → <b lang="en">${answerOf(e.item)}</b></li>`)}</ul>
            <p class="small muted" style="margin-bottom:0">Ces points reviendront dans tes erreurs à reprendre.</p>
          </section>` : ''}
        </div>
      </main>
      <footer class="player-foot"><button class="btn big grow" data-close>${doneLabel}</button></footer>`);
    $$('[data-to]', root).forEach(el => countUp(el, 350));
    if (good) { sfx.done(); setTimeout(confetti, 250); } else sfx.soft();
    $('[data-close]', root).onclick = () => close(result);
  }

  // ---------- Rendu par type ----------
  const RENDER = {
    mcq: {
      body: it => html`
        ${audioButtons(it)}
        ${it.q ? html`<p class="question ${/[a-z]/i.test(it.q) && !it.instr?.includes('signifie') ? '' : ''}" lang="en">${gap(it.q)}</p>` : ''}
        <div class="choices bottom">${it.opts.map((o, k) => html`<button class="choice" data-k="${k}">${o}</button>`)}</div>`,
      bind: it => {
        $$('.choice', root).forEach(b => b.onclick = () => {
          if (st.answered) return;
          const k = Number(b.dataset.k);
          const ok = k === it.a;
          b.classList.add(ok ? 'right' : 'wrong');
          $$('.choice', root)[it.a].classList.add('right');
          $$('.choice', root).forEach(x => x.disabled = true);
          grade(ok, { given: it.opts[k], expected: ok ? null : it.opts[it.a] });
        });
      },
    },

    why: {
      body: it => html`
        ${it.q ? html`<p class="question why-q">${gap(it.q)}</p>` : ''}
        <div class="choices">${it.opts.map((o, k) => html`<button class="choice" data-k="${k}" lang="en">${o}</button>`)}</div>
        <div class="why-step" aria-live="polite"></div>`,
      bind: it => {
        const diag = mode === 'diag';
        const step = $('.why-step', root);
        let picked = null, conf = null;
        const askReason = () => {
          const title = diag ? 'Pourquoi as-tu choisi cette phrase ?' : picked === it.a ? 'Juste ! Mais sais-tu pourquoi ?' : 'Ce n’est pas celle-ci : la bonne est en vert. Pourquoi est-elle correcte ?';
          mount(step, html`<p class="why-title">${title}</p>
            <div class="reasons">${it.reasons.map((r, k) => html`<button class="reason" data-r="${k}">${rich(r)}</button>`)}
              <button class="reason dunno" data-r="-1">Je ne sais pas l'expliquer</button></div>`);
          step.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
          $$('.reason', step).forEach(b => b.onclick = async () => {
            if (st.answered) return;
            const k = Number(b.dataset.r);
            const ok = picked === it.a;
            const reasonOk = k === it.r;
            $$('.reason', step).forEach(x => x.disabled = true);
            tick();
            if (diag) {
              st.answered = true;
              b.classList.add('picked');
              st.done++;
              if (ok) st.correct++;
              await onAnswer?.(it, { ok, conf, reasonOk });
              return setTimeout(next, 180);
            }
            b.classList.add(reasonOk ? 'right' : 'wrong');
            $$('.reason', step)[it.r]?.classList.add('right');
            grade(ok && reasonOk, {
              close: ok && !reasonOk, given: it.opts[picked], expected: ok ? null : it.opts[it.a],
              note: ok && !reasonOk ? 'Bonne phrase, mais la raison compte autant : relis l’explication.' : null,
            });
          });
        };
        $$('.choice', root).forEach(b => b.onclick = () => {
          if (picked != null) return;
          picked = Number(b.dataset.k);
          $$('.choice', root).forEach(x => x.disabled = true);
          tick();
          if (diag) {
            b.classList.add('picked');
            mount(step, html`<p class="why-title">Tu étais…</p>
              <div class="row conf">${[['sure', 'Sûr'], ['unsure', 'Hésitant'], ['guess', 'Au hasard']].map(([v, l]) => html`<button class="btn ghost grow" data-conf="${v}">${l}</button>`)}</div>`);
            $$('[data-conf]', step).forEach(c => c.onclick = () => { conf = c.dataset.conf; askReason(); });
          } else {
            b.classList.add(picked === it.a ? 'right' : 'wrong');
            $$('.choice', root)[it.a].classList.add('right');
            askReason();
          }
        });
      },
    },

    type: {
      body: it => html`
        ${audioButtons(it)}
        ${it.q ? html`<p class="question" ${it.instr?.startsWith('Traduis') || it.instr?.startsWith('Comment dit') ? '' : raw('lang="en"')}>${gap(it.q)}</p>` : ''}
        ${it.hint ? html`<p class="hint">Indice : <span lang="en">${it.hint}</span></p>` : ''}
        <form class="answer-form" autocomplete="off">
          <input class="answer" type="text" lang="en" inputmode="text" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" placeholder="Ta réponse…" aria-label="Ta réponse">
          <button class="btn big" type="submit">Vérifier</button>
        </form>
        <p class="small muted dictation-hint">Astuce : le micro du clavier de l'iPhone marche aussi pour répondre à l'oral.</p>`,
      bind: it => {
        const input = $('.answer', root);
        setTimeout(() => input.focus({ preventScroll: true }), it.autoplay ? 400 : 50);
        $('.answer-form', root).onsubmit = e => {
          e.preventDefault();
          if (st.answered) return next();
          const given = input.value.trim();
          if (!given) { input.focus(); return; }
          input.blur();
          input.readOnly = true;
          const r = check(given, it.a, { lang: it.lang ?? 'en' });
          input.classList.add(r.ok ? 'right' : 'wrong');
          grade(r.ok, { close: r.close, given, expected: r.expected, note: r.note, diff: r.diff });
        };
      },
    },

    order: {
      body: it => html`
        ${it.fr ? html`<p class="question fr">${it.fr}</p>` : ''}
        <div class="built" aria-live="polite"></div>
        <div class="tiles">${it.tiles.map((w, k) => html`<button class="tile" data-k="${k}" lang="en">${w}</button>`)}</div>
        <div class="row"><button class="btn ghost big" data-clear>Effacer</button><button class="btn big grow" data-check disabled>Vérifier</button></div>`,
      bind: it => {
        const built = [];
        const area = $('.built', root);
        const checkBtn = $('[data-check]', root);
        const refresh = () => {
          mount(area, html`${built.map((k, pos) => html`<button class="tile placed" data-pos="${pos}" lang="en">${it.tiles[k]}</button>`)}`);
          $$('.tile:not(.placed)', root).forEach(t => t.classList.toggle('used', built.includes(Number(t.dataset.k))));
          checkBtn.disabled = built.length !== it.tiles.length;
          $$('.placed', area).forEach(p => p.onclick = () => { if (st.answered) return; built.splice(Number(p.dataset.pos), 1); refresh(); });
        };
        $$('.tiles .tile', root).forEach(t => t.onclick = () => {
          const k = Number(t.dataset.k);
          if (st.answered || built.includes(k)) return;
          built.push(k);
          tick();
          refresh();
        });
        $('[data-clear]', root).onclick = () => { if (!st.answered) { built.length = 0; refresh(); } };
        checkBtn.onclick = () => {
          const given = built.map(k => it.tiles[k]).join(' ');
          const r = check(given, it.a);
          area.classList.add(r.ok ? 'right' : 'wrong');
          grade(r.ok, { given, expected: it.a[0], diff: r.diff });
        };
      },
    },

    match: {
      body: it => {
        const right = shuffle(it.pairs.map(p => p[1]));
        return html`<div class="match">
          <div class="col">${it.pairs.map((p, k) => html`<button class="mitem" data-l="${k}" lang="en">${p[0]}</button>`)}</div>
          <div class="col">${right.map(fr => html`<button class="mitem" data-r="${fr}">${fr}</button>`)}</div></div>`;
      },
      bind: it => {
        let sel = null, mistakes = 0, found = 0;
        $$('[data-l]', root).forEach(b => b.onclick = () => {
          if (b.classList.contains('done')) return;
          $$('[data-l]', root).forEach(x => x.classList.remove('sel'));
          b.classList.add('sel');
          sel = Number(b.dataset.l);
          speech.speak(it.pairs[sel][0]);
          tick();
        });
        $$('[data-r]', root).forEach(b => b.onclick = () => {
          if (sel == null || b.classList.contains('done')) return;
          const L = $(`[data-l="${sel}"]`, root);
          if (it.pairs[sel][1] === b.dataset.r) {
            L.classList.add('done'); b.classList.add('done'); L.classList.remove('sel');
            sel = null; found++;
            if (found === it.pairs.length) grade(mistakes <= 1, { given: `${mistakes} erreur(s)` });
          } else {
            mistakes++;
            b.classList.add('shake');
            setTimeout(() => b.classList.remove('shake'), 400);
          }
        });
      },
    },

    flip: {
      body: it => html`
        <div class="flashcard">
          <p class="fc-front" lang="en">${it.front}</p>
          <button class="btn round big" data-audio aria-label="Écouter">${icon('speaker')}</button>
          <div class="fc-back" hidden>
            <p class="fc-meaning">${it.back}</p>
            ${it.ex ? html`<p class="fc-ex" lang="en">${it.ex}</p><p class="small muted">${it.exFr ?? ''}</p>` : ''}
          </div>
        </div>
        <p class="small muted center">Essaie de te souvenir du sens avant de retourner la carte.</p>`,
      bind: it => {
        setTimeout(() => speech.speak(it.audio), 250);
        const foot = $('.player-foot', root);
        mount(foot, html`<button class="btn big grow" data-flip>Retourner la carte</button>`);
        foot.classList.add('show');
        $('[data-flip]', foot).onclick = () => {
          tick();
          $('.fc-back', root).hidden = false;
          const card = it.ref ? state.cards[it.ref] : null;
          const labels = card ? preview(card, Date.now(), { retention: state.settings.retention }) : ['', '', '', ''];
          mount(foot, html`<div class="grades">
            ${[['À revoir', 1, 'bad'], ['Difficile', 2, 'almost'], ['Bien', 3, 'good'], ['Facile', 4, 'easy']].map(([l, g, c], k) =>
              html`<button class="grade ${c}" data-g="${g}"><b>${l}</b><small>${labels[k]}</small></button>`)}
          </div>`);
          $$('[data-g]', foot).forEach(b => b.onclick = async () => {
            const g = Number(b.dataset.g);
            await grade(g > 1, { manual: g, given: 'auto-évaluation' });
            next();
          });
        };
      },
    },

    speak: {
      body: it => html`
        <p class="question" lang="en">${it.text}</p>
        ${it.fr ? html`<p class="small muted center">${it.fr}</p>` : ''}
        <div class="audio-row">
          <button class="btn round big" data-play aria-label="Écouter">${icon('speaker')}</button>
          <button class="btn round" data-playslow aria-label="Écouter lentement">${icon('slow')}</button>
        </div>
        <div class="speak-zone">
          ${speech.sttAvailable() ? html`<button class="btn big mic" data-mic>${icon('mic')} Répéter</button>` : ''}
          ${speech.recorderAvailable() ? html`<button class="btn ghost" data-rec>${icon('mic')} M'enregistrer</button>` : ''}
          <div class="speak-result" aria-live="polite"></div>
        </div>`,
      bind: it => {
        const play = rate => (it.native ? speech.playNative(it.native, { rate }) : speech.speak(it.text, { accent: it.accent, rate }));
        $('[data-play]', root).onclick = () => play();
        $('[data-playslow]', root).onclick = () => play(0.6);
        setTimeout(() => play(), 250);
        const out = $('.speak-result', root);
        const selfGrade = () => {
          const foot = $('.player-foot', root);
          mount(foot, html`<div class="row"><button class="btn ghost big grow" data-self="0">À retravailler</button><button class="btn big grow" data-self="1">Je l'ai bien dit</button></div>`);
          foot.classList.add('show');
          $$('[data-self]', foot).forEach(b => b.onclick = () => grade(b.dataset.self === '1', { given: 'auto-évaluation' }));
        };
        const mic = $('[data-mic]', root);
        if (mic) mic.onclick = async () => {
          mic.classList.add('listening');
          mount(out, html`<p class="muted">J'écoute…</p>`);
          try {
            const alts = await speech.listen({ accent: speech.resolveAccent(it.accent) });
            const r = speechScore(alts, it.text);
            mount(out, html`<p class="heard">${r.words.map(w => html`<span class="${w.ok ? 'ok' : 'miss'}">${w.w}</span> `)}</p>
              <p class="small muted">Entendu : « ${r.heard} »</p>`);
            if (r.score >= 0.8) grade(true, { given: r.heard });
            else mount(out, html`${raw(out.innerHTML)}<p class="small">Réessaie, ou passe à la suite.</p>`), selfGrade();
          } catch (e) {
            mount(out, html`<p class="small warn">${speech.sttErrorMessage(e)}</p>`);
            selfGrade();
          } finally { mic.classList.remove('listening'); }
        };
        const recBtn = $('[data-rec]', root);
        let session = null;
        if (recBtn) recBtn.onclick = async () => {
          if (!session) {
            try {
              session = await speech.startRecording();
              recBtn.classList.add('listening');
              recBtn.innerHTML = `${icon('stop').s} Arrêter`;
            } catch { mount(out, html`<p class="small warn">Micro indisponible. Répète à voix haute et évalue-toi.</p>`); selfGrade(); }
            return;
          }
          const url = await session.stop();
          session = null;
          recBtn.classList.remove('listening');
          recBtn.innerHTML = `${icon('mic').s} Recommencer`;
          mount(out, html`<div class="row center"><button class="btn ghost small" data-me>${icon('play')} Ma voix</button><button class="btn ghost small" data-model>${icon('speaker')} Le modèle</button></div>
            <p class="small muted">Écoute les deux à la suite : rythme, sons, mélodie.</p>`);
          $('[data-me]', out).onclick = () => speech.playUrl(url);
          $('[data-model]', out).onclick = () => play();
          speech.playUrl(url);
          selfGrade();
        };
        if (!mic && !recBtn) selfGrade();
        else {
          // Toujours possible de s'auto-évaluer sans micro.
          const foot = $('.player-foot', root);
          mount(foot, html`<button class="btn ghost big grow" data-skip>Je l'ai dit à voix haute</button>`);
          foot.classList.add('show');
          $('[data-skip]', foot).onclick = selfGrade;
        }
      },
    },
  };

  root.addEventListener('keydown', e => {
    if (e.key === 'Enter' && st.answered && !e.target.matches('input, textarea')) { e.preventDefault(); $('[data-next]', root)?.click(); }
  });

  next();
  return { close };
}

// ---------- Utilitaires ----------
const PRAISE = ['Bien joué !', 'Juste !', 'Parfait !', 'Bravo !', 'Exact !', 'Excellent !'];
const pickPraise = () => PRAISE[Math.floor(Math.random() * PRAISE.length)];

function dedupe(errors) {
  const seen = new Set();
  return errors.filter(e => (seen.has(e.item.id) ? false : seen.add(e.item.id)));
}

/** Description courte d'un exercice (pour les listes d'erreurs). */
export function describe(it) {
  if (it.t === 'type') return it.q ?? (it.audio ? `« ${it.audio} » (dictée)` : '');
  if (it.t === 'mcq') return it.q ?? it.audio ?? '';
  if (it.t === 'why') return it.q ?? 'Phrase correcte';
  if (it.t === 'order') return it.fr ?? 'Ordre des mots';
  if (it.t === 'match') return 'Associations';
  return it.text ?? it.front ?? '';
}
export function answerOf(it) {
  if (it.t === 'mcq' || it.t === 'why') return it.opts[it.a];
  if (it.t === 'type' || it.t === 'order') return [].concat(it.a)[0];
  if (it.t === 'match') return it.pairs.map(p => p.join(' = ')).join(', ');
  return it.text ?? it.back ?? '';
}

/** Rend cliquables (lecture audio) les éléments .say d'un conteneur. */
export function bindSay(container) {
  container.querySelectorAll('[data-say]').forEach(b => {
    if (b._bound) return;
    b._bound = true;
    b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); speech.speak(b.dataset.say); });
  });
}
