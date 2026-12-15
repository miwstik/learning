import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, pointStatus, diagnosticReport, currentStatus, studyQueue, validatableUnits } from '../js/core/grammar.js';
import { fromData, prepareWhy } from '../js/core/exercises.js';

test('classify : les cinq profils', () => {
  assert.equal(classify({ ok: true, conf: 'sure', reasonOk: true }), 'mastered');
  assert.equal(classify({ ok: true, conf: 'unsure', reasonOk: true }), 'mastered');
  assert.equal(classify({ ok: true, conf: 'sure', reasonOk: false }), 'implicit');
  assert.equal(classify({ ok: true, conf: 'unsure', reasonOk: false }), 'fragile');
  assert.equal(classify({ ok: true, conf: 'guess', reasonOk: true }), 'fragile');
  assert.equal(classify({ ok: false, conf: 'sure', reasonOk: false }), 'anchored');
  assert.equal(classify({ ok: false, conf: 'unsure', reasonOk: true }), 'learn');
});

test('pointStatus : la réponse la plus faible l’emporte', () => {
  assert.equal(pointStatus([{ ok: true, conf: 'sure', reasonOk: true }, { ok: true, conf: 'sure', reasonOk: false }]), 'implicit');
  assert.equal(pointStatus([{ ok: true, conf: 'sure', reasonOk: true }, { ok: false, conf: 'sure' }]), 'anchored');
  assert.equal(pointStatus([]), null);
});

test('diagnosticReport : comptes par profil', () => {
  const points = [{ id: 'p1', level: 'a1' }, { id: 'p2', level: 'a2' }, { id: 'p3', level: 'b1' }];
  const answers = {
    q1: { point: 'p1', ok: true, conf: 'sure', reasonOk: true },
    q2: { point: 'p2', ok: false, conf: 'sure', reasonOk: false },
  };
  const r = diagnosticReport(points, answers);
  assert.deepEqual(r.byPoint, { p1: 'mastered', p2: 'anchored' });
  assert.equal(r.counts.anchored, 1);
  assert.equal(r.answered, 2);
});

test('currentStatus : un entraînement réussi rend le point maîtrisé', () => {
  assert.equal(currentStatus({ diag: 'anchored' }), 'anchored');
  assert.equal(currentStatus({ diag: 'anchored', trained: { best: 0.9 } }), 'mastered');
  assert.equal(currentStatus({ diag: 'fragile', trained: { best: 0.5 } }), 'fragile');
  assert.equal(currentStatus(undefined), null);
});

test('studyQueue : priorité aux erreurs ancrées, puis aux bases', () => {
  const points = [{ id: 'a', level: 'b1' }, { id: 'b', level: 'a1' }, { id: 'c', level: 'a2' }, { id: 'd', level: 'a1' }];
  const rec = { a: { diag: 'anchored' }, b: { diag: 'fragile' }, c: { diag: 'anchored' }, d: { diag: 'mastered' } };
  assert.deepEqual(studyQueue(points, rec).map(x => x.point.id), ['c', 'a', 'b']);
});

test('validatableUnits : unités dont la grammaire est solide', () => {
  const cur = { levels: [
    { id: 'a0', units: [{ id: 'a0-01' }, { id: 'a0-02' }] },
    { id: 'a1', units: [{ id: 'a1-01' }, { id: 'a1-02' }, { id: 'a1-03' }] },
  ] };
  const points = [
    { id: 'be', units: ['a0-01'] },
    { id: 'pres', units: ['a1-01', 'a1-02'] },
    { id: 'past', units: ['a1-02'] },
  ];
  const rec = { be: { diag: 'implicit' }, pres: { diag: 'mastered' }, past: { diag: 'fragile' } };
  // A0 : tous ses points sont solides → toutes ses unités, même sans point lié (a0-02).
  // A1 : niveau incomplet → seule a1-01 (tous ses points solides) ; a1-03 n'a aucun point lié.
  assert.deepEqual(validatableUnits(cur, points, rec), ['a0-01', 'a0-02', 'a1-01']);
  assert.deepEqual(validatableUnits(cur, points, rec, { isDone: id => id === 'a0-02' }), ['a0-01', 'a1-01']);
});

test('exercice « pourquoi » : mélange cohérent', () => {
  const it = fromData({ t: 'why', q: 'x', o: ['A', 'B', 'C'], r: ['R1', 'R2', 'R3'] }, 'g-x', 0);
  for (let k = 0; k < 20; k++) {
    const p = prepareWhy(it);
    assert.equal(p.opts[p.a], 'A');
    assert.equal(p.reasons[p.r], 'R1');
  }
});

test('séance : le point de grammaire passe avant l’unité', async () => {
  const { buildSession } = await import('../js/core/session.js');
  const b = buildSession({ minutes: 20, due: 0, target: { type: 'unit', unit: 'a1-01' }, step: 'vocab', grammar: 'pp-past' });
  assert.equal(b[0].kind, 'grammar');
  assert.equal(b[0].point, 'pp-past');
  assert.ok(b.some(x => x.kind === 'step'));
  const short = buildSession({ minutes: 10, due: 0, target: { type: 'unit', unit: 'a1-01' }, step: 'vocab', grammar: 'pp-past' });
  assert.ok(!short.some(x => x.kind === 'step'));
});
