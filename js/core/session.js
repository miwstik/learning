// Composition de la séance du jour selon le temps disponible.
// Priorités : 1) révisions dues (mémoire à long terme), 2) erreurs récurrentes,
// 3) avancer dans l'unité en cours, 4) écoute et oral pour compléter.

import { STEPS } from './progress.js';

export const SEC_PER_REVIEW = 10;
export const EXAM_MIN = 15;

/**
 * @param {object} o
 * @param {number|null} o.minutes  durée choisie (null = libre, traité comme 30 min)
 * @param {number} o.due           nombre de cartes à réviser aujourd'hui
 * @param {number} o.reefs         nombre d'erreurs à retravailler
 * @param {{type: string, unit?: string, level?: string}} o.target  cible de progression
 * @param {string|null} o.step     prochaine étape de l'unité en cours
 * @param {boolean} o.listening    phrases d'écoute disponibles
 * @param {string|null} [o.grammar] prochain point de grammaire à travailler (parcours « Le pourquoi »)
 * @returns {Array<{kind: string, min: number, count?: number, unit?: string, step?: string, level?: string}>}
 */
export const GRAMMAR_MIN = 8;

export function buildSession({ minutes, due, reefs = 0, target, step, listening = true, grammar = null }) {
  const budget = minutes ?? 30;
  let left = budget;
  const blocks = [];

  if (due > 0) {
    // Les révisions passent en premier mais ne mangent jamais plus de 60 % de la séance.
    const cap = Math.max(2, budget * 0.6);
    const min = Math.min(cap, (due * SEC_PER_REVIEW) / 60);
    const count = Math.min(due, Math.max(1, Math.floor((min * 60) / SEC_PER_REVIEW)));
    blocks.push({ kind: 'review', count, min: round(min) });
    left -= min;
  }

  if (reefs >= 3 && budget >= 15) {
    const count = Math.min(reefs, 8);
    blocks.push({ kind: 'reefs', count, min: 2 });
    left -= 2;
  }

  // Le point de grammaire prioritaire passe avant l'unité : c'est le « pourquoi » qui manque le plus.
  if (grammar) {
    blocks.push({ kind: 'grammar', point: grammar, min: GRAMMAR_MIN });
    left -= GRAMMAR_MIN;
  }

  if (target?.type === 'unit' && step && (!grammar || left >= 4)) {
    const start = STEPS.findIndex(s => s.id === step);
    for (let i = start; i < STEPS.length; i++) {
      const s = STEPS[i];
      const first = i === start;
      // Toujours au moins une étape, puis tant que le temps restant le permet.
      if (!first && left < s.min * 0.8) break;
      blocks.push({ kind: 'step', unit: target.unit, step: s.id, min: s.min });
      left -= s.min;
    }
  } else if (target?.type === 'exam') {
    blocks.push({ kind: 'exam', level: target.level, min: EXAM_MIN });
    left -= EXAM_MIN;
  }

  // Compléments : écoute (dictée de phrases natives) puis oral (shadowing), en alternance.
  let alt = 0;
  while (listening && left >= 3 && blocks.length < 8) {
    blocks.push(alt % 2 === 0 ? { kind: 'listen', count: 8, min: 3 } : { kind: 'speak', count: 5, min: 3 });
    left -= 3;
    alt++;
  }
  return blocks;
}

const round = x => Math.max(1, Math.round(x));

/** Durée totale estimée d'une séance. */
export const sessionMinutes = blocks => blocks.reduce((a, b) => a + b.min, 0);
