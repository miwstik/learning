// Enchaînements pédagogiques : lancer une série (révisions, épreuve, écoute…), valider une
// étape d'unité, créer les cartes de révision, suivre la séance du jour.

import { html, toast } from './dom.js';
import { runPlayer } from './player.js';
import { completeStep, completeExam, unitProgress, UNIT_PASS, EXAM_PASS, STEPS } from '../core/progress.js';
import { reviewExercise, practiceSet, unitTest, levelExam, vocabDrill, vocabId, dictation, speakEx, shuffle, prepareWhy, tilesFor } from '../core/exercises.js';
import { diagnosticReport } from '../core/grammar.js';
import { tokenize } from '../core/text.js';
import { endOfDay } from '../core/stats.js';
import * as C from '../services/content.js';
import { state, setProgress, addCards, saveDiagAnswer, finishDiagnostic, recordPointTraining } from '../services/state.js';

// ---------- Séance du jour (en mémoire, réinitialisée chaque jour) ----------
export const session = { day: null, blocks: [], done: new Set() };
export function setSession(blocks) {
  session.day = new Date().toDateString();
  session.blocks = blocks;
  session.done = new Set();
}
export function markBlock(match) {
  const k = session.blocks.findIndex((b, i) => !session.done.has(i) && Object.entries(match).every(([key, v]) => b[key] === v));
  if (k >= 0) session.done.add(k);
}
export const nextBlockIndex = () => session.blocks.findIndex((_, i) => !session.done.has(i));

// ---------- Étapes d'unité ----------
export async function finishStep(unitId, stepId, { score = 1, grades = {} } = {}) {
  const unit = C.getUnit(unitId);
  const before = unitProgress(state.progress, unitId);
  await setProgress(completeStep(state.progress, unitId, stepId, { score }));
  // Les mots entrent en révision après la découverte ; la grammaire après les exercices.
  if (stepId === 'vocab') {
    // Mot raté pendant l'entraînement : première révision dès demain.
    const g = Object.fromEntries(Object.entries(grades).map(([id, n]) => [id, n <= 1 ? 2 : n]));
    await addCards(unit.vocab.map(vocabId), g, { unit: unitId });
  }
  if (stepId === 'practice') {
    const ids = C.grammarCards(unit).map(g => g.id);
    await addCards(ids, Object.fromEntries(ids.map(id => [id, grades[`${unitId}#${id.split(':')[2]}`] ?? 3])), { unit: unitId });
  }
  markBlock({ kind: 'step', unit: unitId, step: stepId });
  const after = unitProgress(state.progress, unitId);
  if (stepId === 'test' && after.done && !before.done) toast('Unité validée ! La suivante est débloquée.', 'good');
}

/** Lance une étape « série d'exercices » (vocabulaire, exercices, épreuve). */
export function runUnitSeries(unitId, stepId, done) {
  const unit = C.getUnit(unitId);
  if (stepId === 'vocab') {
    return runPlayer({
      title: 'Vocabulaire', items: vocabDrill(unit), mode: 'learn',
      onDone: async r => { if (r) await finishStep(unitId, 'vocab', { grades: r.grades }); done?.(r); },
    });
  }
  if (stepId === 'practice') {
    return runPlayer({
      title: 'Exercices', items: practiceSet(unit), mode: 'learn',
      onDone: async r => {
        if (r) {
          // Exercice raté puis réussi à la reprise : première révision dès demain (note « difficile »).
          const g = {};
          r.errors.forEach(e => { g[e.item.id] = 2; });
          await finishStep(unitId, 'practice', { grades: g });
        }
        done?.(r);
      },
    });
  }
  if (stepId === 'test') {
    return runPlayer({
      title: 'Épreuve', items: unitTest(unit), mode: 'test', doneLabel: 'Retour à l’unité',
      summary: r => r.score >= UNIT_PASS
        ? html`<p class="center stamp good">Unité validée</p><p class="center small muted">Seuil : ${Math.round(UNIT_PASS * 100)} %. Les mots et la grammaire de l'unité restent dans tes révisions.</p>`
        : html`<p class="center stamp bad">Pas encore</p><p class="center small muted">Il faut ${Math.round(UNIT_PASS * 100)} %. Revois la leçon et les points ci-dessous, puis retente : les questions changent à chaque fois.</p>`,
      onDone: async r => { if (r) await finishStep(unitId, 'test', { score: r.score }); done?.(r); },
    });
  }
  throw new Error(`Étape non jouable : ${stepId}`);
}

// ---------- Parcours « Le pourquoi » ----------
const LEVEL_ORDER = ['a0', 'a1', 'a2', 'b1', 'b2', 'c1', 'c2'];

/** Questions du diagnostic pas encore répondues : du plus simple au plus avancé, mélangées par niveau. */
export function pendingDiagnostic() {
  const answered = state.grammar.answers;
  const pts = C.getGrammar();
  return LEVEL_ORDER.flatMap(lv => shuffle(pts.filter(p => p.level === lv).flatMap(p => p.diag)))
    .filter(it => !answered[it.id]);
}
export const diagnosticSize = () => C.getGrammar().reduce((a, p) => a + p.diag.length, 0);

/** Lance (ou reprend) le diagnostic. Les réponses sont enregistrées une par une. */
export function startDiagnostic(done) {
  const items = pendingDiagnostic().map(it => prepareWhy(it));
  const finish = async () => {
    const report = diagnosticReport(C.getGrammar(), state.grammar.answers);
    await finishDiagnostic(report.byPoint);
  };
  if (!items.length) return finish().then(() => done?.(true));
  return runPlayer({
    title: 'Diagnostic', items, mode: 'diag', skipResult: true,
    onAnswer: (it, a) => saveDiagAnswer(it.id, { point: it.point, ...a }),
    onDone: async r => {
      if (!pendingDiagnostic().length) await finish();
      done?.(!!r);
    },
  });
}

/** Entraînement sur un point : la phrase, puis la raison ; production en anglais. */
export function startPointDrill(pointId, done) {
  const p = C.getPoint(pointId);
  const items = p.drill.map(it => it.t === 'order' ? { ...it, tiles: tilesFor(it.a[0]) } : prepareWhy(it));
  return runPlayer({
    title: p.title, items, mode: 'learn', doneLabel: 'Retour au point',
    summary: r => r.score >= 0.8
      ? html`<p class="center stamp good">Point maîtrisé</p><p class="center small muted">Ces questions reviendront dans tes révisions pour que la règle tienne dans le temps.</p>`
      : html`<p class="center stamp bad">Pas encore</p><p class="center small muted">Relis la logique et le piège, puis recommence : il faut 80 %, phrase <b>et</b> raison justes.</p>`,
    onDone: async r => {
      if (r) {
        await recordPointTraining(pointId, r.score);
        // Toutes les questions du point entrent dans les révisions (une ratée revient dès demain).
        const ids = p.drill.map(it => it.ref);
        await addCards(ids, Object.fromEntries(ids.map(id => [id, Math.max(2, r.grades[id] ?? 3)])), { point: pointId });
        markBlock({ kind: 'grammar', point: pointId });
      }
      done?.(r);
    },
  });
}

// ---------- Révisions espacées ----------
export function dueCards(now = Date.now()) {
  const eod = endOfDay(now);
  return Object.values(state.cards).filter(c => c.due <= eod).sort((a, b) => a.due - b.due);
}

export function startReview({ count = 30, ahead = false, done } = {}) {
  let cards = dueCards();
  if (ahead && cards.length < count) {
    // Révision anticipée : les cartes les plus fragiles d'abord.
    const extra = Object.values(state.cards).filter(c => !cards.includes(c)).sort((a, b) => (a.s ?? 0) - (b.s ?? 0));
    cards = cards.concat(extra.slice(0, count - cards.length));
  }
  const items = [];
  for (const c of cards.slice(0, count)) {
    const item = C.itemForCard(c.id, state.custom);
    if (item) items.push(reviewExercise(c, item));
  }
  if (!items.length) { toast('Rien à réviser pour l’instant.'); return null; }
  return runPlayer({
    title: 'Révisions', items: shuffle(items), mode: 'review',
    onDone: r => { if (r) markBlock({ kind: 'review' }); done?.(r); },
  });
}

// ---------- Erreurs à reprendre ----------
export function reefList() {
  return Object.values(state.errors).sort((a, b) => b.count - a.count || a.last - b.last);
}
export function startReefs({ count = 10, done } = {}) {
  const now = Date.now();
  // On ne repropose pas une erreur vue il y a moins de 2 heures (pour un vrai rappel).
  const list = reefList().filter(e => now - e.last > 2 * 3600_000).slice(0, count);
  if (!list.length) { toast('Aucune erreur à reprendre pour le moment.'); return null; }
  const items = list.map(e => ({ ...e.item, id: e.key, ref: null, tiles: e.item.t === 'order' ? shuffle(e.item.a[0].replace(/[.!?]+$/, '').split(/\s+/)) : undefined }));
  return runPlayer({
    title: 'Erreurs', items, mode: 'reefs',
    onDone: r => { if (r) markBlock({ kind: 'reefs' }); done?.(r); },
  });
}

// ---------- Phrases compréhensibles (écoute, oral) ----------
let functionWords = null;
async function knownLemmas() {
  const [lists, forms] = await Promise.all([C.loadWordlists(), C.loadForms()]);
  if (!functionWords) functionWords = new Set(Object.entries(lists).filter(([, e]) => e.r && e.r <= 120 || e.s).map(([w]) => w));
  const known = new Set(functionWords);
  for (const id of Object.keys(state.cards)) if (id.startsWith('v:')) for (const t of tokenize(id.slice(2))) known.add(forms[t] ?? t);
  return { known, forms };
}

/** Niveaux de phrases accessibles : ceux des unités déjà ouvertes. */
function reachedLevels() {
  const cur = C.getCurriculum();
  const out = [];
  for (const l of cur.levels) {
    out.push(l.id);
    if (!state.progress.levels[l.id]?.done) break;
  }
  return out;
}

/**
 * Phrases que l'apprenant peut comprendre : répliques et exemples de ses unités, puis phrases
 * natives Tatoeba dont au moins 85 % des mots sont connus (principe de l'input compréhensible).
 */
export async function comprehensibleSentences(n = 10) {
  const opened = C.allUnits().filter(u => state.progress.units[u.id]?.steps?.vocab);
  const own = opened.flatMap(u => [
    ...(u.dialogue?.lines ?? []).map(l => ({ e: l.en, f: l.fr, own: true })),
    ...u.vocab.filter(v => v.ex).map(v => ({ e: v.ex, f: v.exFr, own: true })),
  ]).filter(s => tokenize(s.e).length >= 3);
  const { known, forms } = await knownLemmas();
  let native = [];
  for (const lv of reachedLevels()) {
    try {
      const list = await C.loadSentences(lv);
      native = native.concat(list.filter(s => {
        const toks = tokenize(s.e);
        const ok = toks.filter(t => known.has(forms[t] ?? t) || /^\d+$/.test(t)).length;
        return ok / toks.length >= 0.85;
      }));
    } catch { /* hors ligne et pas encore en cache */ }
  }
  // Moitié phrases natives (si assez), moitié phrases des unités.
  const nat = shuffle(native).slice(0, Math.ceil(n / 2));
  const mine = shuffle(own).slice(0, n - nat.length);
  return shuffle([...nat, ...mine]).slice(0, n);
}

export async function startListening({ count = 8, done } = {}) {
  const list = await comprehensibleSentences(count);
  if (!list.length) { toast('Termine le vocabulaire d’une unité pour débloquer l’écoute.'); return null; }
  const items = list.map((s, k) => dictation(s.e, s.f, `listen:${s.i ?? s.e}`, s.i ? { native: s } : {}));
  // Les phrases natives sont jouées avec l'enregistrement Tatoeba quand on est en ligne.
  items.forEach(it => { if (it.native) { it.autoplay = false; it.audio = it.native.e; } });
  return runPlayer({ title: 'Dictées', items, mode: 'free', onDone: r => { if (r) markBlock({ kind: 'listen' }); done?.(r); } });
}

export async function startSpeaking({ count = 5, done } = {}) {
  const list = await comprehensibleSentences(count);
  if (!list.length) { toast('Termine le vocabulaire d’une unité pour débloquer l’oral.'); return null; }
  const items = list.map(s => speakEx(s.e, s.f, `speak:${s.e}`, s.i ? { native: s } : {}));
  return runPlayer({ title: 'Shadowing', items, mode: 'free', onDone: r => { if (r) markBlock({ kind: 'speak' }); done?.(r); } });
}

// ---------- Examen de niveau ----------
export async function startExam(levelId, done) {
  const units = await C.loadLevel(levelId);
  const level = C.getCurriculum().levels.find(l => l.id === levelId);
  return runPlayer({
    title: `Examen ${level.cefr}`, items: levelExam(units), mode: 'test', doneLabel: 'Retour au parcours',
    summary: r => r.score >= EXAM_PASS
      ? html`<p class="center stamp good">${level.cefr} validé</p><p class="center muted">Le niveau suivant est ouvert.</p>`
      : html`<p class="center stamp bad">Pas encore</p><p class="center small muted">Il faut ${Math.round(EXAM_PASS * 100)} %. Fais tes révisions quelques jours, puis retente.</p>`,
    onDone: async r => {
      if (r) {
        await setProgress(completeExam(state.progress, levelId, r.score));
        markBlock({ kind: 'exam' });
      }
      done?.(r);
    },
  });
}

export const stepLabel = id => STEPS.find(s => s.id === id)?.label ?? id;
