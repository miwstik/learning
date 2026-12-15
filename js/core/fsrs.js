// Planificateur de révisions espacées FSRS (Free Spaced Repetition Scheduler), version 5.
// Implémentation autonome d'après la description publique de l'algorithme (open-spaced-repetition).
// Notes : 1 = raté, 2 = difficile, 3 = bien, 4 = facile.

export const DAY = 86_400_000;
export const W = [
  0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192,
  1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621,
];
const DECAY = -0.5;
const FACTOR = 19 / 81;
const RELEARN_MS = 10 * 60_000;   // une carte ratée revient dans 10 minutes

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

/** Probabilité de se souvenir après t jours pour une stabilité S. */
export function retrievability(elapsedDays, s) {
  return Math.pow(1 + FACTOR * elapsedDays / s, DECAY);
}

/** Intervalle (jours) pour atteindre la rétention visée. */
export function intervalFor(s, retention = 0.9) {
  return (s / FACTOR) * (Math.pow(retention, 1 / DECAY) - 1);
}

const initDifficulty = g => clamp(W[4] - Math.exp(W[5] * (g - 1)) + 1, 1, 10);

function nextDifficulty(d, g) {
  const delta = -W[6] * (g - 3);
  const damped = d + delta * (10 - d) / 9;
  return clamp(W[7] * initDifficulty(4) + (1 - W[7]) * damped, 1, 10);
}

function recallStability(d, s, r, g) {
  const hard = g === 2 ? W[15] : 1;
  const easy = g === 4 ? W[16] : 1;
  return s * (1 + Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) * (Math.exp(W[10] * (1 - r)) - 1) * hard * easy);
}

function forgetStability(d, s, r) {
  const sf = W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp(W[14] * (1 - r));
  return Math.min(sf, s);
}

const shortTermStability = (s, g) => s * Math.exp(W[17] * (g - 3 + W[18]));

/** Crée une carte vierge. */
export function newCard(id, extra = {}) {
  return { id, s: null, d: null, due: 0, last: 0, reps: 0, lapses: 0, ...extra };
}

/**
 * Applique une révision et renvoie une nouvelle carte (la carte d'origine n'est pas modifiée).
 * @param {object} card
 * @param {1|2|3|4} g note
 * @param {number} now horodatage en ms
 */
export function review(card, g, now, { retention = 0.9, maxDays = 3650 } = {}) {
  if (![1, 2, 3, 4].includes(g)) throw new Error(`Note invalide : ${g}`);
  const c = { ...card };
  if (c.s == null) {
    c.s = W[g - 1];
    c.d = initDifficulty(g);
  } else {
    const elapsed = Math.max(0, (now - c.last) / DAY);
    if (elapsed < 1) {
      c.s = shortTermStability(c.s, g);
    } else {
      const r = retrievability(elapsed, c.s);
      c.s = g === 1 ? forgetStability(c.d, c.s, r) : recallStability(c.d, c.s, r, g);
    }
    c.d = nextDifficulty(c.d, g);
    if (g === 1 && card.reps > 0) c.lapses += 1;
  }
  c.s = Math.max(0.1, c.s);
  c.reps += 1;
  c.last = now;
  if (g === 1) {
    c.due = now + RELEARN_MS;
  } else {
    const days = clamp(Math.round(intervalFor(c.s, retention)), 1, maxDays);
    c.due = now + days * DAY;
  }
  return c;
}

/** Prévisualise l'intervalle (en jours, ou en minutes si < 1 jour) pour chaque note. */
export function preview(card, now, opts) {
  return [1, 2, 3, 4].map(g => {
    const c = review(card, g, now, opts);
    const ms = c.due - now;
    return ms < DAY ? `${Math.round(ms / 60_000)} min` : `${Math.round(ms / DAY)} j`;
  });
}

/** Une carte est « maîtrisée » quand sa stabilité dépasse 21 jours. */
export const isMature = card => card.s != null && card.s >= 21;
