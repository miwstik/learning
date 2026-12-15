// Statistiques : jours de pratique, série, minutes, prévisions de révisions.

import { DAY, isMature } from './fsrs.js';

/** Clé de jour local « AAAA-MM-JJ ». */
export function dayKey(ts = Date.now()) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Fin de la journée locale (les cartes dues avant ce moment sont « à réviser aujourd'hui »). */
export function endOfDay(ts = Date.now()) {
  const d = new Date(ts);
  d.setHours(23, 59, 59, 999);
  return d.getTime();
}

/**
 * Série de jours consécutifs avec pratique. Un jour sans pratique ne casse pas la série
 * si une « bouée » est disponible (1 par tranche de 7 jours de série), pour ne pas décourager.
 * @param {Record<string, {min: number}>} days
 */
export function streak(days, now = Date.now()) {
  const practiced = k => (days[k]?.min ?? 0) >= 1 || (days[k]?.reviews ?? 0) > 0;
  let count = 0, buoys = 0, used = 0;
  let t = now;
  // Aujourd'hui ne compte pas encore comme manqué.
  if (!practiced(dayKey(t))) t -= DAY;
  for (let i = 0; i < 3650; i++, t -= DAY) {
    if (practiced(dayKey(t))) {
      count++;
      if (count % 7 === 0) buoys++;
    } else if (buoys - used > 0 && count > 0) {
      used++;
    } else break;
  }
  return { days: count, buoysLeft: Math.max(0, buoys - used) };
}

export function summary(cards, now = Date.now()) {
  const list = Object.values(cards);
  const eod = endOfDay(now);
  return {
    total: list.length,
    due: list.filter(c => c.due <= eod).length,
    mature: list.filter(isMature).length,
    learning: list.filter(c => !isMature(c)).length,
    words: list.filter(c => c.id.startsWith('v:')).length,
    wordsMature: list.filter(c => c.id.startsWith('v:') && isMature(c)).length,
  };
}

/** Nombre de révisions prévues pour chacun des `n` prochains jours. */
export function forecast(cards, n = 14, now = Date.now()) {
  const out = new Array(n).fill(0);
  const start = endOfDay(now);
  for (const c of Object.values(cards)) {
    const k = c.due <= start ? 0 : Math.ceil((c.due - start) / DAY);
    if (k < n) out[k]++;
  }
  return out;
}

/** Taux de réussite des révisions sur les 30 derniers jours (rétention réelle). */
export function retentionRate(log, now = Date.now()) {
  const recent = log.filter(e => e.t >= now - 30 * DAY && e.kind === 'review');
  if (!recent.length) return null;
  return recent.filter(e => e.g > 1).length / recent.length;
}
