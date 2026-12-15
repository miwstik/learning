// Vérification des réponses tapées : tolérante sur la forme (majuscules, ponctuation,
// contractions, orthographe UK/US), exigeante sur le fond, et capable d'expliquer l'écart.

import { canonical, distance, plain, stripAccents, toUS } from './text.js';

/**
 * Compare une réponse à une liste de réponses acceptées.
 * @param {string} input réponse de l'apprenant
 * @param {string|string[]} accepted réponses acceptées (la première est la forme « modèle »)
 * @param {{lang?: 'en'|'fr'}} opts
 * @returns {{ok: boolean, close: boolean, expected: string, note: string|null, diff: Array<{w: string, k: 'ok'|'bad'|'extra'|'missing'}>}}
 *   ok    : réponse juste (éventuellement avec une petite faute de frappe, alors close = true)
 *   close : juste au fond, mais avec une faute d'orthographe ou d'accent à signaler
 */
export function check(input, accepted, { lang = 'en' } = {}) {
  const list = (Array.isArray(accepted) ? accepted : [accepted]).filter(a => a != null && a !== '');
  const model = list[0] ?? '';
  const norm = s => {
    let c = canonical(s, { contractions: lang === 'en' });
    if (lang === 'en') c = toUS(c);
    return c;
  };
  const given = norm(input);
  if (!given) return { ok: false, close: false, expected: model, note: null, diff: [] };

  let best = null;
  for (const a of list) {
    const target = norm(a);
    if (given === target) {
      // Juste. On signale seulement si l'apprenant a utilisé la graphie de l'autre variante.
      return { ok: true, close: false, expected: a, note: spellingVariantNote(input, a), diff: [] };
    }
    if (lang === 'fr' && stripAccents(given) === stripAccents(target)) {
      return { ok: true, close: true, expected: a, note: 'Attention aux accents.', diff: wordDiff(input, a) };
    }
    const d = distance(given, target);
    if (!best || d < best.d) best = { a, d, target };
  }

  // Faute de frappe légère : au plus 1 erreur pour 8 caractères, et aucun mot entier manquant.
  const budget = Math.max(1, Math.floor(best.target.length / 8));
  const sameWordCount = given.split(' ').length === best.target.split(' ').length;
  if (best.d <= budget && sameWordCount && best.target.length >= 4) {
    return { ok: true, close: true, expected: best.a, note: 'Presque : vérifie l’orthographe.', diff: wordDiff(input, best.a) };
  }
  return { ok: false, close: false, expected: best.a, note: null, diff: wordDiff(input, best.a) };
}

function spellingVariantNote(input, expected) {
  const i = canonical(input), e = canonical(expected);
  if (i !== e && toUS(i) === toUS(e)) return 'Les deux graphies (UK/US) sont correctes.';
  return null;
}

/**
 * Différence mot à mot (alignement par plus longue sous-séquence commune) pour l'affichage.
 * Renvoie les mots de la réponse attendue marqués ok / missing, intercalés avec les mots en trop (extra).
 */
export function wordDiff(input, expected) {
  const a = canonical(input, { contractions: false }).split(' ').filter(Boolean);
  const bRaw = plain(expected).split(/\s+/).filter(Boolean);
  const b = bRaw.map(w => canonical(w, { contractions: false }));
  const n = a.length, m = b.length;
  const L = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
    L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  }
  const out = [];
  let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) { out.push({ w: bRaw[j], k: 'ok' }); i++; j++; }
    else if (j < m && (i >= n || L[i][j + 1] >= L[i + 1][j])) {
      // Mot attendu absent ; s'il ressemble au mot tapé, c'est une faute (bad) plutôt qu'un oubli.
      if (i < n && L[i + 1][j + 1] === L[i][j] && distance(a[i], b[j]) <= Math.max(2, Math.floor(b[j].length / 2))) {
        out.push({ w: bRaw[j], k: 'bad', given: a[i] }); i++; j++;
      } else { out.push({ w: bRaw[j], k: 'missing' }); j++; }
    } else { out.push({ w: a[i], k: 'extra' }); i++; }
  }
  return out;
}

/** Compare une transcription vocale à la phrase attendue : proportion de mots reconnus (0..1). */
export function speechScore(transcripts, expected) {
  const target = toUS(canonical(expected)).split(' ').filter(Boolean);
  if (!target.length) return { score: 0, words: [] };
  let best = { score: -1, words: [] };
  for (const t of [].concat(transcripts)) {
    const said = toUS(canonical(t)).split(' ').filter(Boolean);
    const pool = [...said];
    const words = target.map(w => {
      const k = pool.findIndex(s => s === w || (w.length > 3 && distance(s, w) <= 1));
      if (k >= 0) { pool.splice(k, 1); return { w, ok: true }; }
      return { w, ok: false };
    });
    const score = words.filter(x => x.ok).length / target.length;
    if (score > best.score) best = { score, words, heard: t };
  }
  return best;
}
