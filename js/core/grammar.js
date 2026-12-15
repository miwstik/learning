// Diagnostic et parcours « Le pourquoi » : on ne mesure pas seulement si la réponse est juste,
// mais aussi si l'apprenant en était sûr et s'il sait expliquer pourquoi.

/** Profils, du plus urgent au plus solide. */
export const STATUS = {
  anchored: { rank: 4, label: 'Erreur ancrée', hint: 'Faux alors que tu étais sûr : une règle mal fixée, à corriger en priorité.' },
  learn: { rank: 3, label: 'À apprendre', hint: 'Pas encore acquis.' },
  fragile: { rank: 2, label: 'Fragile', hint: 'Juste, mais par hésitation ou au hasard.' },
  implicit: { rank: 1, label: 'Intuition solide', hint: 'Tu le fais bien sans savoir l’expliquer : il ne te manque que la règle.' },
  mastered: { rank: 0, label: 'Maîtrisé', hint: 'Juste, et tu sais pourquoi.' },
};
export const STATUS_ORDER = Object.keys(STATUS);

/** Score minimal à l'entraînement d'un point pour le considérer comme maîtrisé. */
export const POINT_PASS = 0.8;

/**
 * Profil d'une réponse du diagnostic.
 * @param {{ok: boolean, conf: 'sure'|'unsure'|'guess', reasonOk: boolean}} a
 */
export function classify({ ok, conf, reasonOk }) {
  if (!ok) return conf === 'sure' ? 'anchored' : 'learn';
  if (conf === 'guess') return 'fragile';
  if (reasonOk) return 'mastered';
  return conf === 'sure' ? 'implicit' : 'fragile';
}

/** Profil d'un point : le plus urgent de ses réponses (une seule faiblesse suffit). */
export function pointStatus(answers) {
  if (!answers.length) return null;
  return answers.map(classify).reduce((w, s) => (STATUS[s].rank > STATUS[w].rank ? s : w));
}

/**
 * Bilan du diagnostic.
 * @param {Array<{id: string, level: string}>} points
 * @param {Record<string, {point: string, ok: boolean, conf: string, reasonOk: boolean}>} answers  par id de question
 * @returns {{byPoint: Record<string, string>, counts: Record<string, number>, answered: number}}
 */
export function diagnosticReport(points, answers) {
  const per = {};
  for (const a of Object.values(answers)) (per[a.point] ??= []).push(a);
  const byPoint = {};
  const counts = Object.fromEntries(STATUS_ORDER.map(s => [s, 0]));
  for (const p of points) {
    const s = pointStatus(per[p.id] ?? []);
    if (!s) continue;
    byPoint[p.id] = s;
    counts[s]++;
  }
  return { byPoint, counts, answered: Object.keys(answers).length };
}

/**
 * Statut courant d'un point : l'entraînement réussi l'emporte sur le diagnostic.
 * @param {{diag?: string, trained?: {best: number}}} rec
 */
export function currentStatus(rec) {
  if (!rec) return null;
  if (rec.trained && rec.trained.best >= POINT_PASS) return 'mastered';
  return rec.diag ?? null;
}

const LEVEL_RANK = { a0: 0, a1: 1, a2: 2, b1: 3, b2: 4, c1: 5, c2: 6 };

/**
 * Points à travailler, dans l'ordre : erreurs ancrées, puis à apprendre, fragiles, intuitions,
 * et à profil égal les plus élémentaires d'abord (les bases portent le reste).
 */
export function studyQueue(points, records) {
  return points
    .map((p, i) => ({ p, i, s: currentStatus(records[p.id]) }))
    .filter(x => x.s && x.s !== 'mastered')
    .sort((x, y) => STATUS[y.s].rank - STATUS[x.s].rank || LEVEL_RANK[x.p.level] - LEVEL_RANK[y.p.level] || x.i - y.i)
    .map(x => ({ point: x.p, status: x.s }));
}

const SOLID = new Set(['mastered', 'implicit']);

/**
 * Unités du parcours dont la grammaire est déjà solide (maîtrisée ou intuition solide),
 * proposées à la validation directe. Une unité sans point de grammaire lié suit le
 * niveau entier : elle n'est validable que si tous les points liés à ce niveau sont solides.
 * @returns {string[]} identifiants d'unités
 */
export function validatableUnits(curriculum, points, records, { levels = ['a0', 'a1'], isDone = () => false, available = () => true } = {}) {
  const linked = new Map();
  for (const p of points) for (const u of p.units ?? []) (linked.get(u) ?? linked.set(u, []).get(u)).push(p.id);
  const solid = id => SOLID.has(currentStatus(records[id]));
  const out = [];
  for (const lv of curriculum.levels.filter(l => levels.includes(l.id))) {
    const levelPoints = lv.units.flatMap(u => linked.get(u.id) ?? []);
    if (!levelPoints.length || !levelPoints.every(solid)) {
      // Niveau incomplet : seules les unités dont tous les points sont solides passent.
      for (const u of lv.units) {
        const ps = linked.get(u.id) ?? [];
        if (ps.length && ps.every(solid) && !isDone(u.id) && available(u.id)) out.push(u.id);
      }
      continue;
    }
    for (const u of lv.units) if (!isDone(u.id) && available(u.id)) out.push(u.id);
  }
  return out;
}
