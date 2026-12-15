// Prépare les données lexicales de l'application à partir de sources libres.
// Usage : node tools/build-data.mjs <dossier-des-sources>
//
// Fichiers attendus dans le dossier des sources (voir CREDITS.md pour les URL) :
//   NGSL_12_lemmatized_for_teaching.csv, NGSL_12_stats.csv, SUP_lemmatized.csv,
//   BSL_120_lemmatized_for_teaching.csv, NAWL_12_lemmatized_for_teaching.csv,
//   TSL_12_lemmatized_for_teaching.csv, cmudict.dict, britfone.csv,
//   eng_sentences.tsv, fra_sentences.tsv, eng-fra_links.tsv, sentences_with_audio.csv
//
// Produit :
//   data/lexicon/wordlists.json  – rang NGSL, appartenance BSL/NAWL/TSL par lemme
//   data/lexicon/forms.json     – formes fléchies -> lemme
//   data/lexicon/ipa.json        – prononciation US (CMUdict) et UK (Britfone) en API
//   data/sentences/<niveau>.json – paires anglais/français Tatoeba avec audio natif

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { arpabetToIpa, britfoneToIpa } from './ipa.mjs';
import { tokenize } from '../js/core/text.js';

const SRC = process.argv[2];
if (!SRC) { console.error('Usage: node tools/build-data.mjs <dossier-des-sources>'); process.exit(1); }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(SRC, f), 'utf8').replace(/^﻿/, '');
const lines = f => read(f).split(/\r?\n/).filter(l => l && !l.startsWith('##'));
const write = (f, data) => {
  const p = path.join(ROOT, f);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(data));
  console.log(`${f}: ${(fs.statSync(p).size / 1024).toFixed(0)} Ko`);
};

// ---------- 1. Listes de vocabulaire ----------
const lists = {};          // lemme -> { r: rang NGSL, b: 1 si BSL, a: 1 si NAWL, t: 1 si TSL, s: 1 si SUP }
const formToLemma = new Map();

function addForms(row, lemma) {
  for (const f of row) {
    const w = f.trim().toLowerCase();
    if (w && !formToLemma.has(w)) formToLemma.set(w, lemma);
  }
}

const ngslRank = new Map();
lines('NGSL_12_stats.csv').slice(1).forEach(l => {
  const [lemma, rank] = l.split(',');
  ngslRank.set(lemma.trim().toLowerCase(), Number(rank));
});
lines('NGSL_12_lemmatized_for_teaching.csv').forEach(l => {
  const row = l.split(',').filter(Boolean);
  const lemma = row[0].trim().toLowerCase();
  lists[lemma] = { ...(lists[lemma] || {}), r: ngslRank.get(lemma) || 2800 };
  addForms(row, lemma);
});
lines('SUP_lemmatized.csv').forEach(l => {
  const row = l.split(',').filter(Boolean);
  const lemma = row[0].trim().toLowerCase();
  lists[lemma] = { ...(lists[lemma] || {}), s: 1 };
  addForms(row, lemma);
});
for (const [file, key] of [['BSL_120_lemmatized_for_teaching.csv', 'b'], ['NAWL_12_lemmatized_for_teaching.csv', 'a'], ['TSL_12_lemmatized_for_teaching.csv', 't']]) {
  lines(file).forEach(l => {
    const row = l.split(',').filter(Boolean);
    const lemma = row[0].trim().toLowerCase();
    lists[lemma] = { ...(lists[lemma] || {}), [key]: 1 };
    addForms(row, lemma);
  });
}
write('data/lexicon/wordlists.json', lists);
// Formes fléchies -> lemme (uniquement quand elles diffèrent), pour reconnaître « went » comme « go ».
write('data/lexicon/forms.json', Object.fromEntries([...formToLemma].filter(([f, l]) => f !== l)));

// ---------- 2. Prononciations ----------
const cmu = new Map();
for (const l of read('cmudict.dict').split('\n')) {
  const m = l.match(/^([^\s(]+)(?:\(\d+\))?\s+(.+?)(?:\s+#.*)?$/);
  if (m && !cmu.has(m[1])) cmu.set(m[1].toLowerCase(), m[2]);
}
const brit = new Map();
for (const l of read('britfone.csv').split('\n')) {
  const m = l.match(/^([^,(]+)(?:\(\d+\))?,\s*(.+)$/);
  if (m) { const w = m[1].toLowerCase(); if (!brit.has(w)) brit.set(w, m[2].trim()); }
}
// On garde les lemmes des listes + toutes leurs formes + le vocabulaire des unités.
const wanted = new Set([...Object.keys(lists), ...formToLemma.keys()]);
const unitsDir = path.join(ROOT, 'data/units');
if (fs.existsSync(unitsDir)) {
  for (const f of fs.readdirSync(unitsDir).filter(f => f.endsWith('.json'))) {
    const level = JSON.parse(fs.readFileSync(path.join(unitsDir, f), 'utf8'));
    for (const u of level.units || []) for (const v of u.vocab || []) {
      for (const t of tokenize(v.en)) wanted.add(t);
    }
  }
}
const ipa = {};
for (const w of wanted) {
  const us = cmu.has(w) ? arpabetToIpa(cmu.get(w)) : null;
  const uk = brit.has(w) ? britfoneToIpa(brit.get(w)) : null;
  if (us || uk) ipa[w] = uk && uk !== us ? [us, uk] : [us];
}
write('data/lexicon/ipa.json', ipa);

// ---------- 3. Phrases Tatoeba avec audio natif ----------
const withAudio = new Map();   // id phrase anglaise -> pseudo de l'enregistreur
for (const l of read('sentences_with_audio.csv').split('\n')) {
  const [, sid, user] = l.split('\t');
  if (sid && !withAudio.has(sid)) withAudio.set(sid, user);
}
const fra = new Map();
for (const l of read('fra_sentences.tsv').split('\n')) {
  const [id, , text] = l.split('\t');
  if (text) fra.set(id, text);
}
const link = new Map();
for (const l of read('eng-fra_links.tsv').split('\n')) {
  const [e, f] = l.split('\t');
  if (!e || !fra.has(f)) continue;
  const cur = link.get(e);
  // On garde la traduction la plus courte, souvent la plus littérale.
  if (!cur || fra.get(f).length < fra.get(cur).length) link.set(e, f);
}

const LEVELS = [
  { id: 'a0', maxLen: 6, maxRank: 400, extra: 0 },
  { id: 'a1', maxLen: 8, maxRank: 800, extra: 0 },
  { id: 'a2', maxLen: 10, maxRank: 1400, extra: 0 },
  { id: 'b1', maxLen: 12, maxRank: 2200, extra: 0 },
  { id: 'b2', maxLen: 15, maxRank: 2900, extra: 1 },
  { id: 'c1', maxLen: 18, maxRank: 2900, extra: 3 },
  { id: 'c2', maxLen: 24, maxRank: Infinity, extra: Infinity },
];
const buckets = Object.fromEntries(LEVELS.map(l => [l.id, []]));
const seen = new Set();

function lemmaRank(tok) {
  const lemma = formToLemma.get(tok) || tok;
  const e = lists[lemma];
  if (!e) return null;
  if (e.s) return 0;
  return e.r ?? 'x';   // 'x' : hors NGSL mais dans une liste spécialisée
}

for (const l of read('eng_sentences.tsv').split('\n')) {
  const [id, , text] = l.split('\t');
  if (!text || !withAudio.has(id) || !link.has(id)) continue;
  const key = text.toLowerCase().replace(/[^a-z ]/g, '');
  if (seen.has(key)) continue;
  seen.add(key);
  // Les noms propres (majuscule hors début de phrase, ou prénoms connus de Tatoeba) ne comptent pas.
  const raw = text.split(/\s+/);
  const toks = tokenize(text);
  if (toks.length < 2) continue;
  let maxRank = 0, extra = 0, unknown = 0;
  toks.forEach((t, i) => {
    const r = lemmaRank(t);
    const capital = raw.some(w => w.replace(/[^A-Za-z']/g, '').toLowerCase() === t && /^[A-Z]/.test(w)) && t !== 'i';
    if (r === null) { if (!capital) unknown++; return; }
    if (r === 'x') { extra++; return; }
    if (r > maxRank) maxRank = r;
  });
  const lvl = LEVELS.find(L => toks.length <= L.maxLen && maxRank <= L.maxRank && (extra + unknown) <= L.extra && (L.id === 'c2' || unknown === 0 || L.extra > 0));
  if (!lvl) continue;
  buckets[lvl.id].push({ i: Number(id), e: text, f: fra.get(link.get(id)), u: withAudio.get(id) });
}

// Mélange déterministe puis plafonnement, pour garder des fichiers légers.
function shuffle(arr, seed = 42) {
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr;
}
for (const L of LEVELS) {
  const all = buckets[L.id];
  const kept = shuffle(all).slice(0, 4000);
  console.log(`${L.id}: ${all.length} phrases disponibles`);
  write(`data/sentences/${L.id}.json`, kept);
}
