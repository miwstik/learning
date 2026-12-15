import { test } from 'node:test';
import assert from 'node:assert/strict';

import { review, newCard, retrievability, intervalFor, DAY, W } from '../js/core/fsrs.js';
import { check, wordDiff, speechScore } from '../js/core/check.js';
import { tokenize, canonical, toUS } from '../js/core/text.js';
import * as P from '../js/core/progress.js';
import { buildSession, sessionMinutes } from '../js/core/session.js';
import { streak, dayKey, forecast } from '../js/core/stats.js';
import * as X from '../js/core/exercises.js';

const seeded = (s = 1) => () => (s = (s * 16807) % 2147483647) / 2147483647;
const T0 = new Date('2026-01-10T10:00:00').getTime();

// ---------- FSRS ----------
test('FSRS : une nouvelle carte « bien » revient dans ~3 jours', () => {
  const c = review(newCard('x'), 3, T0);
  assert.equal(c.s, W[2]);
  assert.equal(Math.round((c.due - T0) / DAY), 3);
  assert.equal(c.reps, 1);
});

test('FSRS : raté → retour dans 10 minutes, et oubli compté', () => {
  let c = review(newCard('x'), 3, T0);
  c = review(c, 1, T0 + 3 * DAY);
  assert.equal(c.due - (T0 + 3 * DAY), 10 * 60_000);
  assert.equal(c.lapses, 1);
  assert.ok(c.s < W[2]);
});

test('FSRS : les intervalles grandissent avec les réussites', () => {
  let c = newCard('x'), t = T0, prev = 0;
  for (let i = 0; i < 5; i++) {
    c = review(c, 3, t);
    const ivl = c.due - t;
    assert.ok(ivl > prev, `intervalle ${i} croissant`);
    prev = ivl; t = c.due;
  }
});

test('FSRS : facile > bien > difficile', () => {
  const base = review(newCard('x'), 3, T0);
  const at = base.due;
  const [h, g, e] = [2, 3, 4].map(n => review(base, n, at).due);
  assert.ok(h < g && g < e);
});

test('FSRS : rétention 90 % à l’intervalle égal à S', () => {
  assert.ok(Math.abs(retrievability(10, 10) - 0.9) < 1e-9);
  assert.ok(Math.abs(intervalFor(10, 0.9) - 10) < 1e-9);
});

test('FSRS : note invalide refusée, carte d’origine intacte', () => {
  const c = newCard('x');
  assert.throws(() => review(c, 5, T0));
  review(c, 3, T0);
  assert.equal(c.s, null);
});

// ---------- Texte et vérification ----------
test('tokenize développe les contractions', () => {
  assert.deepEqual(tokenize("I'm sure you can't go, it's Tom's."), ['i', 'am', 'sure', 'you', 'can', 'not', 'go', 'it', 'is', 'tom']);
});

test('check : majuscules, ponctuation et apostrophes typographiques ignorées', () => {
  assert.equal(check('i am tom', "I am Tom.").ok, true);
  assert.equal(check('I’m Tom', ["I'm Tom.", 'I am Tom.']).ok, true);
});

test('check : contractions équivalentes', () => {
  const r = check("I don't like it", ['I do not like it.']);
  assert.equal(r.ok, true);
  assert.equal(r.close, false);
});

test('check : orthographe UK/US acceptée et signalée', () => {
  const r = check('my favourite colour', ['My favorite color.']);
  assert.equal(r.ok, true);
  assert.match(r.note, /UK\/US/);
});

test('check : faute de frappe légère = juste mais signalée', () => {
  const r = check('I live in Londn', ['I live in London.']);
  assert.equal(r.ok, true);
  assert.equal(r.close, true);
});

test('check : mot de grammaire faux = faux', () => {
  assert.equal(check('He have a car', ['He has a car.']).ok, false);
  assert.equal(check('am', ['is']).ok, false);
  assert.equal(check('', ['is']).ok, false);
});

test('check : français sans accents = juste avec remarque', () => {
  const r = check('ete', ['été'], { lang: 'fr' });
  assert.equal(r.ok, true);
  assert.equal(r.close, true);
});

test('wordDiff repère mots faux, manquants et en trop', () => {
  const d = wordDiff('He have car', 'He has a car.');
  assert.deepEqual(d.map(x => x.k), ['ok', 'bad', 'missing', 'ok']);
  const e = wordDiff('I am am Tom', 'I am Tom');
  assert.ok(e.some(x => x.k === 'extra'));
});

test('speechScore tolère une petite erreur de reconnaissance', () => {
  const s = speechScore(['nice to meet you'], 'Nice to meet you!');
  assert.equal(s.score, 1);
  const t = speechScore(['nice to eat you', 'nice to meat you'], 'Nice to meet you!');
  assert.equal(t.score, 1);
  assert.ok(speechScore(['hello'], 'Nice to meet you').score < 0.5);
});

test('canonical et toUS', () => {
  assert.equal(canonical('  Hello,   World!  '), 'hello world');
  assert.equal(toUS('the theatre centre'), 'the theater center');
});

// ---------- Progression ----------
const CUR = {
  levels: [
    { id: 'a0', units: [{ id: 'a0-01' }, { id: 'a0-02' }] },
    { id: 'a1', units: [{ id: 'a1-01' }] },
  ],
};

test('progression : seule la première unité est ouverte au départ', () => {
  const p = P.emptyProgress();
  assert.equal(P.unitState(CUR, p, 'a0-01'), 'open');
  assert.equal(P.unitState(CUR, p, 'a0-02'), 'locked');
  assert.equal(P.unitState(CUR, p, 'a1-01'), 'locked');
  assert.deepEqual(P.currentTarget(CUR, p), { type: 'unit', level: 'a0', unit: 'a0-01' });
});

test('progression : test < 80 % ne valide pas, ≥ 80 % valide et ouvre la suite', () => {
  let p = P.emptyProgress();
  p = P.completeStep(p, 'a0-01', 'test', { score: 0.7 });
  assert.equal(P.unitState(CUR, p, 'a0-02'), 'locked');
  assert.equal(P.unitProgress(p, 'a0-01').best, 0.7);
  p = P.completeStep(p, 'a0-01', 'test', { score: 0.85 });
  assert.equal(P.unitState(CUR, p, 'a0-01'), 'done');
  assert.equal(P.unitState(CUR, p, 'a0-02'), 'open');
  assert.equal(P.unitProgress(p, 'a0-01').attempts, 2);
});

test('progression : examen de niveau requis pour passer au niveau suivant', () => {
  let p = P.emptyProgress();
  p = P.completeStep(p, 'a0-01', 'test', { score: 1 });
  p = P.completeStep(p, 'a0-02', 'test', { score: 1 });
  assert.equal(P.examState(CUR, p, 'a0'), 'open');
  assert.deepEqual(P.currentTarget(CUR, p), { type: 'exam', level: 'a0' });
  assert.equal(P.unitState(CUR, p, 'a1-01'), 'locked');
  p = P.completeExam(p, 'a0', 0.6);
  assert.equal(P.unitState(CUR, p, 'a1-01'), 'locked');
  p = P.completeExam(p, 'a0', 0.8);
  assert.equal(P.unitState(CUR, p, 'a1-01'), 'open');
});

test('progression : unité pas encore rédigée = « planned »', () => {
  let p = P.completeStep(P.emptyProgress(), 'a0-01', 'test', { score: 1 });
  assert.equal(P.unitState(CUR, p, 'a0-02', id => id !== 'a0-02'), 'planned');
});

test('progression : étapes suivies dans l’ordre', () => {
  let p = P.emptyProgress();
  assert.equal(P.nextStep(p, 'a0-01'), 'vocab');
  p = P.completeStep(p, 'a0-01', 'vocab');
  assert.equal(P.nextStep(p, 'a0-01'), 'lesson');
});

// ---------- Séance ----------
test('séance de 10 min : révisions plafonnées + au moins une étape', () => {
  const b = buildSession({ minutes: 10, due: 200, target: { type: 'unit', unit: 'a0-01' }, step: 'vocab' });
  assert.equal(b[0].kind, 'review');
  assert.ok(b[0].min <= 6);
  assert.ok(b.some(x => x.kind === 'step' && x.step === 'vocab'));
  assert.ok(sessionMinutes(b) <= 14);
});

test('séance de 45 min sans révision : plusieurs étapes + écoute/oral', () => {
  const b = buildSession({ minutes: 45, due: 0, target: { type: 'unit', unit: 'a0-01' }, step: 'vocab' });
  assert.ok(b.filter(x => x.kind === 'step').length >= 4);
  assert.ok(sessionMinutes(b) <= 47);
});

test('séance : examen proposé quand toutes les unités sont faites', () => {
  const b = buildSession({ minutes: 20, due: 5, target: { type: 'exam', level: 'a0' }, step: null });
  assert.ok(b.some(x => x.kind === 'exam'));
});

// ---------- Statistiques ----------
test('série : jours consécutifs, aujourd’hui non encore pratiqué ne casse rien', () => {
  const days = {};
  for (let i = 1; i <= 3; i++) days[dayKey(T0 - i * DAY)] = { min: 10 };
  assert.equal(streak(days, T0).days, 3);
  days[dayKey(T0)] = { min: 5 };
  assert.equal(streak(days, T0).days, 4);
});

test('série : une bouée par semaine rattrape un jour manqué', () => {
  const days = {};
  for (let i = 0; i < 8; i++) days[dayKey(T0 - i * DAY)] = { min: 10 };
  for (let i = 9; i < 12; i++) days[dayKey(T0 - i * DAY)] = { min: 10 };
  assert.equal(streak(days, T0).days, 11);
});

test('prévisions : cartes dues regroupées par jour', () => {
  const cards = { a: { id: 'a', due: T0 - DAY }, b: { id: 'b', due: T0 + 2 * DAY } };
  const f = forecast(cards, 5, T0);
  assert.equal(f[0], 1);
  assert.equal(f.reduce((x, y) => x + y), 2);
});

// ---------- Exercices ----------
const UNIT = {
  id: 'a0-01',
  vocab: ['hello:bonjour', 'goodbye:au revoir', 'yes:oui', 'no:non', 'please:s’il te plaît', 'thank you:merci', 'sorry:pardon']
    .map(s => { const [en, fr] = s.split(':'); return { en, fr }; }),
  dialogue: { lines: [{ s: 'A', en: 'Hello, I am Tom.', fr: 'Bonjour, je suis Tom.' }, { s: 'B', en: 'Nice to meet you, Tom.', fr: 'Enchanté, Tom.' }] },
  exercises: [
    { t: 'mcq', q: 'I ___ Tom.', o: ['am', 'is', 'are'], a: 0 },
    { t: 'cloze', q: 'She ___ French.', a: ['is'] },
    { t: 'tr', fr: 'Je suis Tom.', a: ['I am Tom.', "I'm Tom."] },
    { t: 'order', a: 'Where are you from?', fr: 'D’où viens-tu ?' },
    { t: 'tf', instr: 'Forme négative', q: 'I am tired.', a: ['I am not tired.'] },
  ],
};

test('exercices : entraînement vocabulaire complet et cohérent', () => {
  const set = X.vocabDrill(UNIT, seeded(3));
  assert.ok(set.some(e => e.t === 'match'));
  for (const e of set.filter(e => e.t === 'mcq')) {
    assert.equal(new Set(e.opts).size, e.opts.length, 'options distinctes');
    assert.ok(e.a >= 0 && e.a < e.opts.length);
  }
});

test('exercices : la série pratique contient tous les exercices rédigés', () => {
  const set = X.practiceSet(UNIT, seeded(5));
  for (let i = 0; i < UNIT.exercises.length; i++) assert.ok(set.some(e => e.id === `a0-01#${i}`));
  assert.ok(set.filter(e => e.t === 'order').every(e => e.tiles?.length));
});

test('exercices : l’épreuve ne donne pas d’indice', () => {
  const t = X.unitTest(UNIT, seeded(7));
  assert.ok(t.length >= 8);
  assert.ok(t.every(e => !e.hint));
});

test('exercices : tuiles jamais déjà dans l’ordre', () => {
  for (let s = 1; s < 30; s++) assert.notEqual(X.tilesFor('Where are you from?', seeded(s)).join(' '), 'Where are you from');
});

test('exercices : la révision devient plus exigeante avec la stabilité', () => {
  const v = UNIT.vocab[0];
  assert.equal(X.reviewExercise({ id: X.vocabId(v), s: 1 }, v).t, 'flip');
  assert.equal(X.reviewExercise({ id: X.vocabId(v), s: 40 }, v, () => 0.9).t, 'type');
});
