// Services en ligne gratuits, sans clé ni compte :
//  - LanguageTool (correction grammaticale, limite publique ~20 requêtes/minute)
//  - Free Dictionary API (définitions et audio issus du Wiktionnaire)
//  - Claude : préparation d'un prompt à coller dans l'abonnement de l'utilisateur (aucune API payante)

import * as db from './db.js';

export class OfflineError extends Error {
  constructor() { super('Hors ligne : cette fonction a besoin d’Internet.'); }
}

/**
 * Vérifie un texte anglais avec LanguageTool.
 * @returns {Promise<Array<{offset: number, length: number, message: string, short: string, replacements: string[], type: string}>>}
 */
export async function grammarCheck(text, variant = 'en-US') {
  if (!navigator.onLine) throw new OfflineError();
  const body = new URLSearchParams({ text, language: variant, motherTongue: 'fr', level: 'default' });
  const r = await fetch('https://api.languagetool.org/v2/check', { method: 'POST', body });
  if (r.status === 429) throw new Error('Trop de vérifications d’un coup : attends une minute.');
  if (!r.ok) throw new Error(`LanguageTool indisponible (${r.status}).`);
  const data = await r.json();
  return data.matches.map(m => ({
    offset: m.offset, length: m.length, message: m.message, short: m.shortMessage || '',
    replacements: m.replacements.slice(0, 4).map(x => x.value), type: m.rule?.issueType ?? 'grammar',
    category: m.rule?.category?.name ?? '',
  }));
}

/** Définitions anglaises d'un mot (mises en cache localement). */
export async function lookup(word) {
  const key = `dict:${word.toLowerCase()}`;
  const cached = await db.get('kv', key);
  if (cached) return cached;
  if (!navigator.onLine) throw new OfflineError();
  const r = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word.toLowerCase())}`);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Dictionnaire indisponible (${r.status}).`);
  const data = await r.json();
  const entry = {
    word: data[0]?.word ?? word,
    audio: data.flatMap(d => d.phonetics ?? []).map(p => p.audio).filter(Boolean)
      .map(a => ({ url: a, uk: /-uk\b|-gb\b/i.test(a), us: /-us\b/i.test(a) })).slice(0, 3),
    meanings: data.flatMap(d => d.meanings ?? []).slice(0, 4).map(m => ({
      pos: m.partOfSpeech,
      defs: m.definitions.slice(0, 3).map(d => ({ def: d.definition, ex: d.example ?? null })),
      syn: (m.synonyms ?? []).slice(0, 5),
    })),
  };
  await db.put('kv', key, entry);
  return entry;
}

/** Copie un prompt et ouvre Claude dans un nouvel onglet (ou l'appli si elle est installée). */
export async function askClaude(prompt) {
  let copied = false;
  try { await navigator.clipboard.writeText(prompt); copied = true; } catch { copied = false; }
  window.open('https://claude.ai/new', '_blank', 'noopener');
  return copied;
}

const LEVEL_HINT = {
  a0: 'grand débutant (A0)', a1: 'débutant (A1)', a2: 'élémentaire (A2)', b1: 'intermédiaire (B1)',
  b2: 'intermédiaire avancé (B2)', c1: 'avancé (C1)', c2: 'maîtrise (C2)',
};

/** Prompt de correction détaillée d'un texte écrit. */
export function correctionPrompt({ text, level, task = '', variant = 'mix' }) {
  return `Tu es mon professeur d'anglais. Je suis francophone, niveau ${LEVEL_HINT[level] ?? level}.
${task ? `Consigne de l'exercice : ${task}\n` : ''}Voici mon texte :
"""
${text}
"""
1. Réécris mon texte corrigé, en gardant mes idées et mon niveau.
2. Liste chaque erreur : ce que j'ai écrit → la correction → une explication courte en français.
3. Signale les tournures correctes mais peu naturelles (calques du français) et propose la version qu'un natif utiliserait.
4. ${variant === 'uk' ? 'Utilise l’anglais britannique.' : variant === 'us' ? 'Utilise l’anglais américain.' : 'Indique quand l’usage britannique et américain diffèrent.'}
5. Termine par une note sur 10 et les 2 points à travailler en priorité.`;
}

/** Prompt de conversation jouée (jeu de rôle) adapté à l'unité. */
export function roleplayPrompt({ level, topic, grammar, words = [] }) {
  return `Joue avec moi une conversation en anglais pour m'entraîner. Je suis francophone, niveau ${LEVEL_HINT[level] ?? level}.
Thème : ${topic}.
Point de grammaire à me faire utiliser : ${grammar}.
${words.length ? `Vocabulaire à réutiliser : ${words.join(', ')}.\n` : ''}Règles :
- Parle uniquement en anglais, avec des phrases adaptées à mon niveau.
- Une seule réplique à la fois, puis attends ma réponse.
- Si je fais une erreur, continue la conversation mais reformule discrètement ma phrase correctement entre crochets [ ].
- Après 10 échanges, fais un bilan en français : mes erreurs récurrentes, 3 expressions à retenir, et une note sur 10.
Commence la conversation.`;
}

/** Prompt « pourquoi » : faire expliquer une ou plusieurs phrases, ou un doute entre deux formulations. */
export function whyPrompt({ text, doubt = '' }) {
  return `Tu es mon professeur d'anglais. Je suis francophone : je me fais comprendre en anglais, mais je veux comprendre POURQUOI une phrase est juste ou fausse, pour pouvoir me corriger seul.
Voici ce que j'ai écrit ou voulu dire :
"""
${text}
"""
${doubt ? `Mon doute : ${doubt}\n` : ''}Pour chaque phrase :
1. Est-elle correcte ? Est-elle naturelle pour un natif ? Donne la version corrigée ou plus naturelle.
2. Nomme la règle en jeu et explique sa LOGIQUE en une ou deux phrases (le sens que l'anglais exprime), avec une image mentale simple.
3. Explique pourquoi un francophone a tendance à se tromper ici (comparaison précise avec le français).
4. Si plusieurs formulations sont possibles, explique la différence de sens ou de registre entre elles.
5. Donne 2 phrases d'exemple de plus, et une mini-question pour vérifier que j'ai compris (sans la réponse).
Réponds en français, exemples en anglais. Indique les différences britannique / américain quand il y en a.`;
}

/** Prompt d'approfondissement d'un point de grammaire. */
export function pointPrompt(point) {
  return `Tu es mon professeur d'anglais. Je suis francophone et je travaille ce point : « ${point.title} ».
Ce que j'ai compris de la logique : ${point.logic.replace(/\*\*/g, '')}
1. Confirme ou nuance cette logique en 3 phrases maximum.
2. Donne-moi 6 paires de phrases qui s'opposent (une correcte, une fautive ou de sens différent) et explique en une ligne ce qui change à chaque fois.
3. Signale 2 cas limites ou exceptions qu'un apprenant de niveau B1-B2 rencontre vraiment.
4. Termine par 5 phrases à compléter ou corriger moi-même ; attends mes réponses avant de corriger, puis explique chaque erreur par la logique.
Réponds en français, exemples en anglais.`;
}
