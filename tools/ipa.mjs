// Conversion des transcriptions CMUdict (ARPAbet, US) et Britfone (UK) en API lisible,
// avec l'accent tonique placé en début de syllabe, comme dans les dictionnaires.

const VOWELS = {
  AA: 'ɑː', AE: 'æ', AH: 'ʌ', AO: 'ɔː', AW: 'aʊ', AY: 'aɪ', EH: 'e', ER: 'ɝː', EY: 'eɪ',
  IH: 'ɪ', IY: 'iː', OW: 'oʊ', OY: 'ɔɪ', UH: 'ʊ', UW: 'uː',
};
const CONS = {
  B: 'b', CH: 'tʃ', D: 'd', DH: 'ð', F: 'f', G: 'ɡ', HH: 'h', JH: 'dʒ', K: 'k', L: 'l', M: 'm',
  N: 'n', NG: 'ŋ', P: 'p', R: 'r', S: 's', SH: 'ʃ', T: 't', TH: 'θ', V: 'v', W: 'w', Y: 'j', Z: 'z', ZH: 'ʒ',
};

// Attaques de syllabe possibles en anglais (pour placer ˈ avant les consonnes qui « montent » dans la syllabe).
const ONSETS = new Set([
  'pl', 'pr', 'tr', 'tw', 'dr', 'dw', 'kl', 'kr', 'kw', 'bl', 'br', 'ɡl', 'ɡr', 'fl', 'fr', 'θr', 'θw', 'ʃr',
  'sp', 'st', 'sk', 'sm', 'sn', 'sw', 'sl', 'sf', 'spl', 'spr', 'str', 'skr', 'skw', 'skl', 'pj', 'bj', 'tj', 'dj',
  'kj', 'ɡj', 'mj', 'nj', 'fj', 'vj', 'hj', 'lj', 'sj', 'spj', 'skj',
]);

/** Assemble des phonèmes [{p, v (voyelle?), s (accent 1/2)}] en chaîne API. */
function assemble(ph) {
  const out = ph.map(x => x.p);
  const marks = [];
  ph.forEach((x, i) => {
    if (!x.v || !x.s) return;
    // Remonter sur les consonnes précédentes tant que l'attaque reste légale.
    let start = i;
    let cluster = '';
    for (let j = i - 1; j >= 0 && !ph[j].v; j--) {
      const candidate = ph[j].p + cluster;
      if (cluster === '' || ONSETS.has(candidate)) { cluster = candidate; start = j; } else break;
    }
    marks.push([start, x.s === 1 ? 'ˈ' : 'ˌ']);
  });
  // Pas de marque si le mot n'a qu'une syllabe.
  if (ph.filter(x => x.v).length <= 1) return out.join('');
  for (const [i, m] of marks.sort((a, b) => b[0] - a[0])) out[i] = m + out[i];
  return out.join('');
}

export function arpabetToIpa(arpa) {
  const ph = arpa.trim().split(/\s+/).map(tok => {
    const m = tok.match(/^([A-Z]+)([012])?$/);
    if (!m) return { p: '' };
    const [, base, stress] = m;
    if (VOWELS[base]) {
      let p = VOWELS[base];
      if (stress === '0' && base === 'AH') p = 'ə';
      if (stress === '0' && base === 'ER') p = 'ɚ';
      if (stress === '0' && base === 'IY') p = 'i';
      return { p, v: true, s: stress === '1' ? 1 : stress === '2' ? 2 : 0 };
    }
    return { p: CONS[base] ?? '' };
  });
  return '/' + assemble(ph) + '/';
}

const BRIT_VOWEL = /^(ˈ|ˌ)?([aeiouæɑɒɔəɛɜɪʊʌɐ][ːəɪʊ]?)$/;
// Britfone suit la notation phonétique récente (ɐ, ɛ) ; on revient à celle des dictionnaires d'apprenants.
const BRIT_MAP = { 'ɐ': 'ʌ', 'ɛ': 'e', 'ɛə': 'eə' };
export function britfoneToIpa(str) {
  const ph = str.trim().split(/\s+/).map(tok => {
    const m = tok.match(BRIT_VOWEL);
    if (m) return { p: BRIT_MAP[m[2]] ?? m[2], v: true, s: m[1] === 'ˈ' ? 1 : m[1] === 'ˌ' ? 2 : 0 };
    return { p: tok.replace(/ɹ/g, 'r').replace(/^g$/, 'ɡ') };
  });
  return '/' + assemble(ph) + '/';
}
