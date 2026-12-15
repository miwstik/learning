// Régénère la liste des fichiers mis en cache par le service worker et sa version.
// Usage : node tools/build-sw.mjs   (à lancer après chaque modification de l'appli)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const walk = d => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })
  .flatMap(e => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));

// Index des niveaux rédigés (l'appli ne charge que ceux-là).
const levels = fs.readdirSync(path.join(ROOT, 'data/units')).filter(f => /^[a-c][0-2]\.json$/.test(f)).map(f => f.slice(0, 2)).sort();
fs.writeFileSync(path.join(ROOT, 'data/units/index.json'), JSON.stringify(levels));

// Coquille + contenu pédagogique : tout pour fonctionner hors ligne dès la première visite.
// Les gros fichiers (phrases, phonétique) sont mis en cache à la première utilisation.
const shell = ['index.html', 'manifest.webmanifest', ...walk('css'), ...walk('js'), ...walk('fonts'),
  'icons/icon.svg', 'icons/apple-touch-icon.png', 'icons/icon-192.png',
  'data/curriculum.json', ...walk('data/units'), 'data/grammar/points.json', 'data/lexicon/wordlists.json', 'data/lexicon/forms.json']
  .map(p => p.split(path.sep).join('/'));

const hash = crypto.createHash('sha256');
for (const f of shell) hash.update(fs.readFileSync(path.join(ROOT, f)));
const version = hash.digest('hex').slice(0, 10);

const swPath = path.join(ROOT, 'sw.js');
let sw = fs.readFileSync(swPath, 'utf8');
sw = sw.replace(/const VERSION = '.*?';/, `const VERSION = '${version}';`)
  .replace(/const SHELL = \[[\s\S]*?\];/, `const SHELL = ${JSON.stringify(['./', ...shell], null, 2)};`);
fs.writeFileSync(swPath, sw);
console.log(`sw.js : version ${version}, ${shell.length} fichiers en précache.`);
