// État de l'apprenant : réglages, progression, cartes de révision, erreurs, temps passé.
// Tout est gardé en mémoire et écrit dans IndexedDB à chaque changement.

import * as db from './db.js';
import { newCard, review } from '../core/fsrs.js';
import { emptyProgress } from '../core/progress.js';
import { dayKey } from '../core/stats.js';

export const DEFAULT_SETTINGS = {
  accent: 'mix',          // 'us' | 'uk' | 'mix'
  voiceUS: '',            // nom de voix choisi (vide = automatique)
  voiceUK: '',
  rate: 0.95,             // vitesse de la voix
  goal: 20,               // objectif quotidien en minutes
  duration: 20,           // durée de séance proposée par défaut
  retention: 0.9,         // rétention visée par FSRS
  theme: 'auto',          // 'auto' | 'day' | 'night'
  textSize: 1,            // facteur de taille du texte
  showFrench: true,       // traductions visibles par défaut dans les dialogues
  lastBackup: 0,
};

const S = {
  settings: { ...DEFAULT_SETTINGS },
  progress: emptyProgress(),
  cards: {},
  errors: {},
  days: {},
  custom: {},     // mots ajoutés par l'apprenant
  writings: [],   // textes écrits (atelier, tâches)
  cando: {},      // auto-évaluation des objectifs CECRL
  started: 0,
};
export const state = S;

const listeners = new Set();
export const subscribe = fn => (listeners.add(fn), () => listeners.delete(fn));
const emit = () => listeners.forEach(fn => fn(S));

export async function loadState() {
  const [kv, cards, errors] = await Promise.all([db.getAll('kv'), db.getAll('cards'), db.getAll('errors')]);
  S.settings = { ...DEFAULT_SETTINGS, ...(kv.settings ?? {}) };
  S.progress = kv.progress ?? emptyProgress();
  S.days = kv.days ?? {};
  S.custom = kv.custom ?? {};
  S.writings = kv.writings ?? [];
  S.cando = kv.cando ?? {};
  S.started = kv.started ?? Date.now();
  if (!kv.started) await db.put('kv', 'started', S.started);
  S.cards = cards;
  S.errors = errors;
  db.persist();
  return S;
}

const saveKv = key => db.put('kv', key, S[key]);

export async function setSettings(patch) {
  S.settings = { ...S.settings, ...patch };
  await saveKv('settings');
  emit();
}

export async function setProgress(progress) {
  S.progress = progress;
  await saveKv('progress');
  emit();
}

// ---------- Temps passé (compté seulement pendant l'activité réelle) ----------
let lastTick = 0;
let pendingMs = 0;
/** À appeler à chaque interaction : ajoute le temps écoulé depuis la précédente (max 60 s). */
export function tick(now = Date.now()) {
  const gap = now - lastTick;
  if (lastTick && gap > 0 && gap < 120_000) pendingMs += Math.min(gap, 60_000);
  lastTick = now;
  if (pendingMs >= 15_000) flushTime(now);
}
export function flushTime(now = Date.now()) {
  if (pendingMs < 1000) return;
  const k = dayKey(now);
  const d = S.days[k] ?? { min: 0, reviews: 0, words: 0, xp: 0 };
  d.min = Math.round((d.min + pendingMs / 60_000) * 100) / 100;
  S.days[k] = d;
  pendingMs = 0;
  saveKv('days');
  emit();
}
export function addMinutes(min, note = '') {
  const k = dayKey();
  const d = S.days[k] ?? { min: 0, reviews: 0, words: 0, xp: 0 };
  d.min += min;
  if (note) d.immersion = [...(d.immersion ?? []), { min, note }];
  S.days[k] = d;
  saveKv('days');
  emit();
}
function bumpDay(field, n = 1) {
  const k = dayKey();
  const d = S.days[k] ?? { min: 0, reviews: 0, words: 0, xp: 0 };
  d[field] = (d[field] ?? 0) + n;
  S.days[k] = d;
  saveKv('days');
}

// ---------- Cartes de révision ----------
/**
 * Crée les cartes qui n'existent pas encore. `grades` : { id: note } pour programmer la
 * première révision d'après la réussite pendant la leçon (3 par défaut).
 */
export async function addCards(ids, grades = {}, meta = {}) {
  const now = Date.now();
  const fresh = [];
  for (const id of ids) {
    if (S.cards[id]) continue;
    const c = review(newCard(id, { created: now, ...meta }), grades[id] ?? 3, now, { retention: S.settings.retention });
    S.cards[id] = c;
    fresh.push([id, c]);
  }
  if (fresh.length) {
    await db.putMany('cards', fresh);
    bumpDay('words', fresh.filter(([id]) => id.startsWith('v:')).length);
    emit();
  }
  return fresh.length;
}

/** Enregistre une révision (note 1–4) et reprogramme la carte. */
export async function reviewCard(id, grade, extra = {}) {
  const card = S.cards[id];
  if (!card) return null;
  const now = Date.now();
  const next = review(card, grade, now, { retention: S.settings.retention });
  S.cards[id] = next;
  await db.put('cards', id, next);
  await db.put('log', null, { t: now, id, g: grade, kind: 'review', ...extra });
  bumpDay('reviews');
  emit();
  return next;
}

export async function removeCard(id) {
  delete S.cards[id];
  await db.del('cards', id);
  emit();
}

// ---------- Récifs : les erreurs à retravailler ----------
export async function recordError(item, given) {
  const key = item.id;
  const prev = S.errors[key];
  const e = {
    key, item: stripItem(item), given: String(given ?? ''), count: (prev?.count ?? 0) + 1,
    streak: 0, last: Date.now(), first: prev?.first ?? Date.now(),
  };
  S.errors[key] = e;
  await db.put('errors', key, e);
  emit();
}
/** Une erreur réussie deux fois de suite (à des moments différents) est « contournée ». */
export async function recordReefSuccess(key) {
  const e = S.errors[key];
  if (!e) return;
  e.streak = (e.streak ?? 0) + 1;
  e.last = Date.now();
  if (e.streak >= 2) { delete S.errors[key]; await db.del('errors', key); }
  else await db.put('errors', key, e);
  emit();
}
function stripItem(item) {
  const { tiles, ...rest } = item;
  return JSON.parse(JSON.stringify(rest));
}

// ---------- Mots personnels, écrits, auto-évaluation ----------
export async function addCustomWord(v) {
  const id = `v:${v.en.toLowerCase()}`;
  S.custom[id] = { ...v, custom: true };
  await saveKv('custom');
  await addCards([id], { [id]: 3 }, { custom: true });
  return id;
}
export async function saveWriting(w) {
  S.writings = [{ ...w, t: Date.now() }, ...S.writings].slice(0, 300);
  await saveKv('writings');
  emit();
}
export async function setCando(key, value) {
  S.cando = { ...S.cando, [key]: value };
  await saveKv('cando');
  emit();
}

// ---------- Sauvegarde / restauration ----------
export async function exportData() {
  const log = await db.getAll('log');
  return {
    app: 'journal-de-bord', version: 1, exported: new Date().toISOString(),
    settings: S.settings, progress: S.progress, days: S.days, custom: S.custom, writings: S.writings,
    cando: S.cando, started: S.started, cards: S.cards, errors: S.errors, log,
  };
}

export async function importData(data) {
  if (data?.app !== 'journal-de-bord') throw new Error('Ce fichier n’est pas une sauvegarde du Journal de Bord.');
  for (const s of db.STORES) await db.clear(s);
  for (const k of ['settings', 'progress', 'days', 'custom', 'writings', 'cando', 'started']) if (data[k] != null) await db.put('kv', k, data[k]);
  await db.putMany('cards', Object.entries(data.cards ?? {}));
  await db.putMany('errors', Object.entries(data.errors ?? {}));
  for (const e of data.log ?? []) await db.put('log', null, e);
  await loadState();
  emit();
}

export async function resetAll() {
  for (const s of db.STORES) await db.clear(s);
  await loadState();
  emit();
}

export const reviewLog = () => db.getAll('log');
export async function markBackup() { await setSettings({ lastBackup: Date.now() }); }
