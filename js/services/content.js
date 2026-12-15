// Chargement du contenu pédagogique (JSON statiques, mis en cache par le service worker)
// et normalisation du format compact des fichiers d'unités.

import { fromData, grammarId } from '../core/exercises.js';

const cache = new Map();
async function load(path) {
  if (!cache.has(path)) {
    cache.set(path, fetch(path).then(r => {
      if (!r.ok) throw new Error(`${path} : ${r.status}`);
      return r.json();
    }).catch(e => { cache.delete(path); throw e; }));
  }
  return cache.get(path);
}

let curriculum = null;
const unitsById = new Map();
const levelLoaded = new Map();

export async function loadCurriculum() {
  curriculum = await load('data/curriculum.json');
  return curriculum;
}
export const getCurriculum = () => curriculum;

export function levelOf(unitId) {
  return curriculum.levels.find(l => l.units.some(u => u.id === unitId));
}
export function outline(unitId) {
  for (const l of curriculum.levels) {
    const u = l.units.find(x => x.id === unitId);
    if (u) return { ...u, level: l.id, levelName: l.name };
  }
  return null;
}

/** Normalise une unité : vocabulaire et dialogue en objets, exercices prêts à l'emploi. */
function normalize(u, levelId) {
  const vocab = u.vocab.map(([en, fr, ex, exFr, note]) => ({ en, fr, ex: ex ?? null, exFr: exFr ?? null, note: note ?? null, unit: u.id }));
  const lines = (u.dialogue?.lines ?? []).map(([s, en, fr]) => ({ s, en, fr }));
  return { ...u, level: levelId, vocab, dialogue: u.dialogue ? { ...u.dialogue, lines } : null, ...outline(u.id) };
}

/** Charge toutes les unités rédigées d'un niveau (null si le niveau n'est pas encore rédigé). */
export async function loadLevel(levelId) {
  if (levelLoaded.has(levelId)) return levelLoaded.get(levelId);
  let data = null;
  try { data = await load(`data/units/${levelId}.json`); } catch { data = null; }
  const units = (data?.units ?? []).map(u => normalize(u, levelId));
  units.forEach(u => unitsById.set(u.id, u));
  levelLoaded.set(levelId, units);
  return units;
}

/** Charge tous les niveaux disponibles (au démarrage : petits fichiers). */
export async function loadAllLevels() {
  const written = await load('data/units/index.json').catch(() => curriculum.levels.map(l => l.id));
  await Promise.all(curriculum.levels.filter(l => written.includes(l.id)).map(l => loadLevel(l.id)));
}

export const getUnit = id => unitsById.get(id) ?? null;
export const isAvailable = id => unitsById.has(id);
export const allUnits = () => [...unitsById.values()];

/** Retrouve l'élément pédagogique lié à une carte de révision. */
export function itemForCard(cardId, custom = {}) {
  if (cardId.startsWith('v:')) {
    const en = cardId.slice(2);
    for (const u of unitsById.values()) {
      const v = u.vocab.find(x => x.en.toLowerCase() === en);
      if (v) return v;
    }
    return custom[cardId] ?? null;
  }
  if (cardId.startsWith('g:')) {
    const [, unitId, i] = cardId.split(':');
    const u = unitsById.get(unitId);
    const ex = u?.exercises?.[Number(i)];
    return ex ? fromData(ex, unitId, Number(i)) : null;
  }
  if (cardId.startsWith('w:')) {
    const [, pointId, i] = cardId.split(':');
    const { ref, ...item } = getPoint(pointId)?.drill?.[Number(i)] ?? {};
    return item.t ? item : null;
  }
  return null;
}

// ---------- Points de grammaire (parcours « Le pourquoi ») ----------
let grammar = null;
const pointsById = new Map();

export async function loadGrammar() {
  if (grammar) return grammar;
  const data = await load('data/grammar/points.json');
  grammar = data.points.map(p => ({
    ...p,
    diag: p.diag.map((ex, i) => ({ ...fromData(ex, `${p.id}@d`, i), point: p.id })),
    drill: [...p.diag, ...p.drill].map((ex, i) => ({ ...fromData(ex, `${p.id}@w`, i), point: p.id, ref: whyId(p.id, i) })),
  }));
  for (const p of grammar) pointsById.set(p.id, p);
  return grammar;
}
export const getGrammar = () => grammar ?? [];
export const getPoint = id => pointsById.get(id) ?? null;
export const whyId = (pointId, i) => `w:${pointId}:${i}`;
/** Points de grammaire liés à une unité. */
export const pointsForUnit = unitId => getGrammar().filter(p => (p.units ?? []).includes(unitId));

/** Exercices rédigés d'une unité qui deviennent des cartes de grammaire. */
export function grammarCards(unit) {
  return (unit.exercises ?? [])
    .map((ex, i) => ({ ex, id: grammarId(unit.id, i) }))
    .filter(({ ex }) => ex.t === 'cloze' || ex.t === 'tr' || ex.t === 'tf' || ex.t === 'order');
}

// ---------- Données lexicales (chargées à la demande) ----------
export const loadIpa = () => load('data/lexicon/ipa.json');
export const loadWordlists = () => load('data/lexicon/wordlists.json');
export const loadForms = () => load('data/lexicon/forms.json');
export const loadSentences = levelId => load(`data/sentences/${levelId}.json`);

/** Prononciation API d'un mot ou d'une expression : { us, uk } (null si inconnue). */
export async function ipaFor(text) {
  const ipa = await loadIpa();
  const words = text.toLowerCase().replace(/[^a-z' -]/g, '').split(/[\s-]+/).filter(Boolean);
  if (!words.length) return null;
  const us = [], uk = [];
  for (const w of words) {
    const e = ipa[w];
    if (!e) return null;
    us.push(e[0] ?? e[1]);
    uk.push(e[1] ?? e[0]);
  }
  const strip = a => a.map(x => x.replace(/^\/|\/$/g, '')).join(' ');
  return { us: `/${strip(us)}/`, uk: `/${strip(uk)}/` };
}
