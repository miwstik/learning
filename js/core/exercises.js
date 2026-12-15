// Fabrique d'exercices : transforme le contenu d'une unité (vocabulaire, exercices rédigés,
// dialogue) en séries d'exercices pour le lecteur. Module pur : l'aléatoire est injectable.

import { tokenize } from './text.js';

export const shuffle = (arr, rng = Math.random) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
const pick = (arr, n, rng) => shuffle(arr, rng).slice(0, n);

/** Identifiant stable d'une carte de vocabulaire (le même mot dans deux unités = une seule carte). */
export const vocabId = v => `v:${v.en.toLowerCase()}`;
export const grammarId = (unitId, i) => `g:${unitId}:${i}`;

/** Accepte « a » ou « an » devant un nom, et la forme sans article quand le français n'en met pas. */
function englishAnswers(v) {
  const base = [v.en, ...(v.alt ?? [])];
  return base;
}

/** Convertit un exercice rédigé (format compact des fichiers d'unités) en exercice du lecteur. */
export function fromData(ex, unitId, i) {
  const id = `${unitId}#${i}`;
  const why = ex.why ?? null;
  switch (ex.t) {
    case 'mcq':
      return { id, t: 'mcq', instr: ex.instr ?? 'Choisis la bonne réponse.', q: ex.q, opts: ex.o, a: ex.a, why, audio: ex.audio ?? null };
    case 'cloze':
      return { id, t: 'type', instr: ex.instr ?? 'Complète.', q: ex.q, a: ex.a, lang: 'en', why, hint: ex.hint ?? null, full: ex.full ?? null };
    case 'tr':
      return { id, t: 'type', instr: ex.instr ?? 'Traduis en anglais.', q: ex.fr, a: ex.a, lang: 'en', why, hint: ex.hint ?? null };
    case 'tf':
      return { id, t: 'type', instr: ex.instr, q: ex.q, a: ex.a, lang: 'en', why, hint: ex.hint ?? null };
    case 'why':
      // Choisir la bonne phrase, puis la bonne raison (options et raisons : la bonne en premier
      // dans les données, sauf indication contraire ; mélangées à l'affichage par prepareWhy).
      return { id, t: 'why', instr: ex.instr ?? 'Choisis la phrase correcte, puis explique pourquoi.', q: ex.q ?? null, opts: ex.o, a: ex.a ?? 0, reasons: ex.r, r: ex.ra ?? 0, why };
    case 'order':
      return { id, t: 'order', instr: ex.instr ?? 'Remets les mots dans l’ordre.', fr: ex.fr ?? null, a: [].concat(ex.a), why };
    default:
      throw new Error(`Type d'exercice inconnu : ${ex.t}`);
  }
}

/** Tuiles d'un exercice « remettre dans l'ordre » (ponctuation finale gardée à part). */
export function tilesFor(sentence, rng = Math.random) {
  const words = sentence.replace(/[.!?]+$/, '').split(/\s+/);
  let tiles = shuffle(words, rng);
  // Éviter de proposer la phrase déjà dans l'ordre.
  for (let k = 0; k < 5 && tiles.join(' ') === words.join(' ') && words.length > 1; k++) tiles = shuffle(words, rng);
  return tiles;
}

// ---------- Vocabulaire ----------

function mcqMeaning(v, pool, rng) {
  const others = pick(pool.filter(o => o.fr !== v.fr), 3, rng).map(o => o.fr);
  const opts = shuffle([v.fr, ...others], rng);
  return { id: vocabId(v), t: 'mcq', instr: 'Que signifie ce mot ?', q: v.en, audio: v.en, opts, a: opts.indexOf(v.fr), ref: vocabId(v) };
}

function mcqListen(v, pool, rng) {
  const others = pick(pool.filter(o => o.en !== v.en), 3, rng).map(o => o.en);
  const opts = shuffle([v.en, ...others], rng);
  return { id: vocabId(v), t: 'mcq', instr: 'Écoute et choisis le mot entendu.', q: null, audio: v.en, autoplay: true, opts, a: opts.indexOf(v.en), ref: vocabId(v) };
}

export const produceWord = v => ({
  id: vocabId(v), t: 'type', instr: 'Comment dit-on en anglais ?', q: v.fr, a: englishAnswers(v), lang: 'en',
  hint: v.en.length > 3 ? `${v.en[0]}${'·'.repeat(Math.max(0, v.en.length - 2))}${v.en.at(-1)}` : null, ref: vocabId(v), reveal: v,
});

export const listenWord = v => ({
  id: vocabId(v), t: 'type', instr: 'Écoute et écris le mot.', q: null, audio: v.en, autoplay: true, a: englishAnswers(v), lang: 'en', ref: vocabId(v), reveal: v,
});

function matchSet(vocab, rng) {
  return { id: `match:${vocab.map(v => v.en).join('|')}`, t: 'match', instr: 'Associe chaque mot à sa traduction.', pairs: shuffle(vocab, rng).map(v => [v.en, v.fr]) };
}

/** Série d'entraînement sur le vocabulaire d'une unité, juste après la découverte. */
export function vocabDrill(unit, rng = Math.random) {
  const vocab = unit.vocab;
  const out = [];
  for (let i = 0; i < vocab.length; i += 5) out.push(matchSet(vocab.slice(i, i + 5).length >= 3 ? vocab.slice(i, i + 5) : vocab.slice(-5), rng));
  const sample = pick(vocab, Math.min(vocab.length, 8), rng);
  sample.forEach((v, k) => out.push(k % 2 ? mcqListen(v, vocab, rng) : mcqMeaning(v, vocab, rng)));
  pick(vocab, Math.min(vocab.length, 6), rng).forEach(v => out.push(produceWord(v)));
  return out;
}

// ---------- Dialogue ----------

function dialogueLines(unit) {
  return (unit.dialogue?.lines ?? []).filter(l => tokenize(l.en).length >= 3);
}

export const dictation = (en, fr, id, extra = {}) => ({
  id, t: 'type', instr: 'Dictée : écoute et écris la phrase.', q: null, audio: en, autoplay: true, a: [en], lang: 'en', after: fr, ...extra,
});

export const orderEx = (en, fr, id, rng = Math.random) => ({
  id, t: 'order', instr: 'Remets les mots dans l’ordre.', fr, a: [en], tiles: tilesFor(en, rng),
});

export const speakEx = (en, fr, id, extra = {}) => ({ id, t: 'speak', instr: 'Écoute, puis répète à voix haute.', text: en, fr, ...extra });

// ---------- Séries d'une unité ----------

/** Exercices de l'étape « Exercices » : tous les exercices rédigés, entremêlés de rappels. */
export function practiceSet(unit, rng = Math.random) {
  const written = (unit.exercises ?? []).map((ex, i) => fromData(ex, unit.id, i));
  written.forEach(e => { if (e.t === 'order' && !e.tiles) e.tiles = tilesFor(e.a[0], rng); });
  const lines = dialogueLines(unit);
  const extra = [
    ...pick(unit.vocab, 3, rng).map(produceWord),
    ...pick(lines, 2, rng).map((l, k) => orderEx(l.en, l.fr, `${unit.id}:dlg-order${k}`, rng)),
  ];
  // Intercale un rappel tous les 3 exercices rédigés (pratique entrelacée).
  const out = [];
  written.forEach((e, i) => { out.push(e); if (i % 3 === 2 && extra.length) out.push(extra.shift()); });
  return out.concat(extra);
}

/** Épreuve de fin d'unité : 15 questions variées, sans aide. */
export function unitTest(unit, rng = Math.random) {
  const written = (unit.exercises ?? []).map((ex, i) => fromData(ex, unit.id, i))
    .map(e => ({ ...e, hint: null }));
  written.forEach(e => { if (e.t === 'order') e.tiles = tilesFor(e.a[0], rng); });
  const typed = written.filter(e => e.t === 'type');
  const other = written.filter(e => e.t !== 'type');
  const lines = dialogueLines(unit);
  const items = [
    ...pick(typed, 6, rng),
    ...pick(other, 2, rng),
    ...pick(unit.vocab, 4, rng).map(v => ({ ...produceWord(v), hint: null })),
    ...pick(unit.vocab, 1, rng).map(listenWord),
    ...pick(lines, 2, rng).map((l, k) => dictation(l.en, l.fr, `${unit.id}:dict${k}`)),
  ];
  return shuffle(items, rng).map(e => ({ ...e, exam: true }));
}

/** Examen de niveau : 25 questions tirées de toutes les unités du niveau. */
export function levelExam(units, rng = Math.random) {
  const per = Math.max(1, Math.ceil(25 / units.length));
  const all = units.flatMap(u => pick(unitTest(u, rng), per, rng));
  return pick(all, 25, rng);
}

// ---------- Révisions espacées ----------

/**
 * Exercice de révision pour une carte. Le format devient plus exigeant à mesure que le
 * souvenir se consolide : reconnaître → entendre → produire.
 */
/** Mélange les phrases et les raisons d'un exercice « pourquoi » en suivant les bonnes réponses. */
export function prepareWhy(it, rng = Math.random) {
  if (it.t !== 'why') return it;
  const o = shuffle(it.opts.map((x, k) => [x, k]), rng);
  const r = shuffle(it.reasons.map((x, k) => [x, k]), rng);
  return { ...it, opts: o.map(x => x[0]), a: o.findIndex(x => x[1] === it.a), reasons: r.map(x => x[0]), r: r.findIndex(x => x[1] === it.r) };
}

export function reviewExercise(card, item, rng = Math.random) {
  if (card.id.startsWith('v:')) {
    const v = item;
    const s = card.s ?? 0;
    if (s < 4) return { ...flipCard(v), ref: card.id };
    if (s < 15 && rng() < 0.5) return listenWord(v);
    return produceWord(v);
  }
  // Carte de grammaire : l'exercice rédigé lui-même.
  const ex = { ...item, ref: card.id, hint: null };
  if (ex.t === 'order') ex.tiles = tilesFor(ex.a[0], rng);
  return prepareWhy(ex, rng);
}

export const flipCard = v => ({ id: vocabId(v), t: 'flip', front: v.en, back: v.fr, ex: v.ex ?? null, exFr: v.exFr ?? null, audio: v.en, reveal: v });
