// Outils de texte partagés : normalisation, découpage en mots, contractions, distance d'édition.
// Module pur (sans DOM) : utilisé par l'application, les scripts de données et les tests.

/** Apostrophes, guillemets et tirets typographiques ramenés à leur forme simple. */
export function plain(s) {
  return String(s ?? '')
    .replace(/[‘’ʼ`´]/g, "'")
    .replace(/[“”«»]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/ /g, ' ');
}

/** Retire les accents (pour comparer du français tapé sans accents). */
export function stripAccents(s) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

// Contractions développées pour comparer « I'm » et « I am » comme équivalents.
const CONTRACTIONS = [
  [/\bcan't\b/g, 'can not'], [/\bcannot\b/g, 'can not'], [/\bwon't\b/g, 'will not'], [/\bshan't\b/g, 'shall not'],
  [/\bain't\b/g, 'am not'], [/\blet's\b/g, 'let us'],
  [/n't\b/g, ' not'], [/'re\b/g, ' are'], [/'m\b/g, ' am'], [/'ll\b/g, ' will'], [/'ve\b/g, ' have'],
  [/\b(i|you|he|she|it|we|they)'d\b/g, '$1 would'],
  [/\b(he|she|it|that|there|what|who|where|here|how)'s\b/g, '$1 is'],
];

export function expandContractions(s) {
  let out = s;
  for (const [re, rep] of CONTRACTIONS) out = out.replace(re, rep);
  return out;
}

/** Forme canonique d'une phrase anglaise pour la comparaison. */
export function canonical(s, { contractions = true } = {}) {
  let out = plain(s).toLowerCase().trim();
  if (contractions) out = expandContractions(out);
  return out
    .replace(/[.,!?;:"()\[\]…]/g, ' ')
    .replace(/\s*-\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Découpe une phrase anglaise en mots en minuscules (contractions développées). */
export function tokenize(s) {
  return expandContractions(plain(s).toLowerCase())
    .replace(/'s\b/g, '')
    .split(/[^a-z']+/)
    .map(w => w.replace(/^'+|'+$/g, ''))
    .filter(Boolean);
}

/** Distance de Levenshtein (insertion, suppression, substitution, transposition). */
export function distance(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev2 = null, prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        cur[j] = Math.min(cur[j], prev2[j - 2] + 1);
      }
    }
    prev2 = prev;
    prev = cur;
  }
  return prev[n];
}

// Paires d'orthographe britannique / américaine les plus courantes (acceptées l'une pour l'autre).
const UK_US = [
  ['colour', 'color'], ['favourite', 'favorite'], ['neighbour', 'neighbor'], ['honour', 'honor'],
  ['humour', 'humor'], ['labour', 'labor'], ['behaviour', 'behavior'], ['flavour', 'flavor'],
  ['harbour', 'harbor'], ['centre', 'center'], ['theatre', 'theater'], ['metre', 'meter'], ['litre', 'liter'],
  ['fibre', 'fiber'], ['travelling', 'traveling'], ['travelled', 'traveled'], ['traveller', 'traveler'],
  ['cancelled', 'canceled'], ['cancelling', 'canceling'], ['jewellery', 'jewelry'], ['grey', 'gray'],
  ['programme', 'program'], ['catalogue', 'catalog'], ['dialogue', 'dialog'], ['analyse', 'analyze'],
  ['organise', 'organize'], ['organisation', 'organization'], ['realise', 'realize'], ['recognise', 'recognize'],
  ['apologise', 'apologize'], ['defence', 'defense'], ['licence', 'license'], ['offence', 'offense'],
  ['practise', 'practice'], ['cheque', 'check'], ['tyre', 'tire'], ['pyjamas', 'pajamas'], ['mum', 'mom'],
  ['aeroplane', 'airplane'], ['enrol', 'enroll'], ['fulfil', 'fulfill'], ['judgement', 'judgment'],
  ['ageing', 'aging'], ['moustache', 'mustache'], ['plough', 'plow'], ['sceptical', 'skeptical'],
];
const TO_US = new Map();
for (const [uk, us] of UK_US) {
  TO_US.set(uk, us);
  // Formes dérivées simples : -s, -ed, -ing
  for (const suf of ['s', 'ed', 'ing']) TO_US.set(uk + suf, us + suf);
}
for (const [uk, us] of [['organised', 'organized'], ['realised', 'realized'], ['recognised', 'recognized'], ['apologised', 'apologized'], ['analysed', 'analyzed']]) TO_US.set(uk, us);

/** Ramène les graphies britanniques à la graphie américaine (pour comparer). */
export function toUS(s) {
  return s.replace(/[a-z]+/g, w => TO_US.get(w) ?? w);
}

/** Échappe une chaîne pour insertion dans du HTML. */
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
