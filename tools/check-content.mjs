// Vérifie la cohérence du contenu pédagogique (à lancer après chaque ajout d'unités).
// Usage : node tools/check-content.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fromData } from '../js/core/exercises.js';
import { check } from '../js/core/check.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cur = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/curriculum.json'), 'utf8'));
const known = new Map(cur.levels.flatMap(l => l.units.map(u => [u.id, l.id])));
const errors = [];
const warn = [];
const err = (u, m) => errors.push(`${u}: ${m}`);

const ids = [...known.keys()];
if (new Set(ids).size !== ids.length) errors.push('curriculum : identifiants dupliqués');
console.log(`Parcours : ${cur.levels.length} niveaux, ${ids.length} unités.`);

const dir = path.join(ROOT, 'data/units');
let written = 0;
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.json') && f !== 'index.json').sort()) {
  let data;
  try { data = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); }
  catch (e) { errors.push(`${f}: JSON invalide – ${e.message}`); continue; }
  for (const u of data.units) {
    written++;
    if (!known.has(u.id)) err(u.id, 'absente du curriculum');
    else if (known.get(u.id) !== data.level) err(u.id, `niveau ${data.level} ≠ curriculum ${known.get(u.id)}`);
    for (const k of ['goal', 'vocab', 'lesson', 'dialogue', 'pron', 'exercises', 'task']) if (!u[k]) err(u.id, `champ manquant : ${k}`);
    if ((u.vocab ?? []).length < 10) warn.push(`${u.id}: seulement ${u.vocab?.length} mots`);
    const seen = new Set();
    for (const v of u.vocab ?? []) {
      if (!Array.isArray(v) || v.length < 2 || !v[0] || !v[1]) err(u.id, `vocab mal formé : ${JSON.stringify(v)}`);
      if (seen.has(v[0])) err(u.id, `vocab en double : ${v[0]}`);
      seen.add(v[0]);
    }
    const cast = u.dialogue?.cast ?? {};
    for (const l of u.dialogue?.lines ?? []) {
      if (!cast[l[0]]) err(u.id, `dialogue : intervenant inconnu ${l[0]}`);
      if (!l[1] || !l[2]) err(u.id, `dialogue : ligne incomplète ${JSON.stringify(l)}`);
    }
    (u.exercises ?? []).forEach((ex, i) => {
      try {
        const e = fromData(ex, u.id, i);
        if (e.t === 'mcq') {
          if (!(e.a >= 0 && e.a < e.opts.length)) err(u.id, `ex ${i} : index de réponse hors limites`);
          if (new Set(e.opts).size !== e.opts.length) err(u.id, `ex ${i} : options en double`);
        }
        if (e.t === 'type') {
          if (!Array.isArray(e.a) || !e.a.length) err(u.id, `ex ${i} : aucune réponse acceptée`);
          for (const a of e.a) if (!check(a, e.a).ok) err(u.id, `ex ${i} : la réponse « ${a} » n'est pas acceptée par le vérificateur`);
          if (ex.t === 'cloze' && !/___/.test(e.q)) err(u.id, `ex ${i} : trou ___ manquant`);
        }
        if (e.t === 'order' && e.a[0].split(/\s+/).length < 3) err(u.id, `ex ${i} : phrase trop courte pour un ordre`);
      } catch (x) { err(u.id, `ex ${i} : ${x.message}`); }
    });
    if ((u.exercises ?? []).length < 10) warn.push(`${u.id}: seulement ${u.exercises?.length} exercices`);
    const { pron } = u;
    if (pron && !Array.isArray(pron.words)) err(u.id, 'pron.words manquant');
    // Accolades {{…}} équilibrées dans la leçon
    const text = JSON.stringify(u.lesson ?? []);
    if ((text.match(/\{\{/g) ?? []).length !== (text.match(/\}\}/g) ?? []).length) err(u.id, 'accolades {{ }} déséquilibrées');
    if (((text.match(/\*\*/g) ?? []).length) % 2) err(u.id, 'gras ** non fermé');
  }
}
console.log(`Unités rédigées : ${written}/${ids.length}`);

// ---------- Points de grammaire (parcours « Le pourquoi ») ----------
const gpath = path.join(ROOT, 'data/grammar/points.json');
if (fs.existsSync(gpath)) {
  const LEVELS = new Set(cur.levels.map(l => l.id));
  const { points } = JSON.parse(fs.readFileSync(gpath, 'utf8'));
  const seenP = new Set();
  for (const p of points) {
    const where = `grammaire ${p.id}`;
    if (seenP.has(p.id)) err(where, 'identifiant en double');
    seenP.add(p.id);
    if (!LEVELS.has(p.level)) err(where, `niveau inconnu ${p.level}`);
    for (const k of ['title', 'cat', 'logic', 'image', 'french']) if (!p[k]) err(where, `champ manquant : ${k}`);
    for (const u of p.units ?? []) if (!known.has(u)) err(where, `unité inconnue ${u}`);
    if ((p.diag ?? []).length !== 2) err(where, 'il faut 2 questions de diagnostic');
    [...(p.diag ?? []).map((x, i) => [x, `diag ${i}`]), ...(p.drill ?? []).map((x, i) => [x, `drill ${i}`])].forEach(([ex, label]) => {
      try {
        const e = fromData(ex, p.id, 0);
        if (e.t === 'why') {
          if (e.opts.length < 2 || new Set(e.opts).size !== e.opts.length) err(where, `${label} : options invalides`);
          if (!(e.reasons?.length >= 2) || new Set(e.reasons).size !== e.reasons.length) err(where, `${label} : raisons invalides`);
          if (!(e.a >= 0 && e.a < e.opts.length) || !(e.r >= 0 && e.r < e.reasons.length)) err(where, `${label} : index hors limites`);
        }
        if (e.t === 'type') for (const a of e.a) if (!check(a, e.a).ok) err(where, `${label} : réponse « ${a} » refusée par le vérificateur`);
        if (label.startsWith('diag') && e.t !== 'why') err(where, `${label} : le diagnostic n'utilise que des questions « pourquoi »`);
      } catch (x) { err(where, `${label} : ${x.message}`); }
    });
    const text = JSON.stringify(p);
    if (((text.match(/\*\*/g) ?? []).length) % 2) err(where, 'gras ** non fermé');
  }
  console.log(`Points de grammaire : ${points.length}`);
}
warn.forEach(w => console.log('  ⚠', w));
if (errors.length) { errors.forEach(e => console.log('  ✗', e)); process.exit(1); }
console.log('Contenu cohérent ✓');
