// Progression dans le parcours : déblocage strict des unités dans l'ordre, étapes d'une unité,
// validation par test, examen de fin de niveau. Module pur : reçoit et renvoie des objets.

export const UNIT_PASS = 0.8;   // score minimal au test d'unité
export const EXAM_PASS = 0.75;  // score minimal à l'examen de niveau

/** Étapes d'une unité, dans l'ordre pédagogique. `min` = durée estimée en minutes. */
export const STEPS = [
  { id: 'vocab', label: 'Vocabulaire', min: 6, icon: 'chest' },
  { id: 'lesson', label: 'Leçon', min: 7, icon: 'quill' },
  { id: 'dialogue', label: 'Dialogue', min: 5, icon: 'parrot' },
  { id: 'practice', label: 'Exercices', min: 7, icon: 'anchor' },
  { id: 'pron', label: 'Prononciation', min: 4, icon: 'shell' },
  { id: 'task', label: 'À toi de parler & d’écrire', min: 6, icon: 'bottle' },
  { id: 'test', label: 'Épreuve', min: 6, icon: 'seal' },
];

export const emptyProgress = () => ({ units: {}, levels: {} });

/** Liste à plat de toutes les unités du parcours, avec leur niveau. */
export function flatUnits(curriculum) {
  return curriculum.levels.flatMap(l => l.units.map(u => ({ ...u, level: l.id })));
}

export function unitProgress(progress, unitId) {
  return progress.units[unitId] ?? { steps: {}, best: 0, done: false };
}

export function isUnitDone(progress, unitId) {
  return !!progress.units[unitId]?.done;
}

export function isLevelDone(progress, levelId) {
  return !!progress.levels[levelId]?.done;
}

/**
 * État d'une unité : 'done', 'open', 'locked', ou 'planned' (contenu pas encore rédigé).
 * Règle stricte : une unité s'ouvre quand la précédente est validée ; la première unité
 * d'un niveau s'ouvre quand l'examen du niveau précédent est réussi.
 */
export function unitState(curriculum, progress, unitId, available = () => true) {
  if (isUnitDone(progress, unitId)) return 'done';
  const levels = curriculum.levels;
  for (let li = 0; li < levels.length; li++) {
    const units = levels[li].units;
    const ui = units.findIndex(u => u.id === unitId);
    if (ui < 0) continue;
    let unlocked;
    if (ui > 0) unlocked = isUnitDone(progress, units[ui - 1].id);
    else unlocked = li === 0 || isLevelDone(progress, levels[li - 1].id);
    if (!unlocked) return 'locked';
    return available(unitId) ? 'open' : 'planned';
  }
  throw new Error(`Unité inconnue : ${unitId}`);
}

/** État de l'examen d'un niveau : 'done', 'open' (toutes les unités validées) ou 'locked'. */
export function examState(curriculum, progress, levelId) {
  if (isLevelDone(progress, levelId)) return 'done';
  const level = curriculum.levels.find(l => l.id === levelId);
  return level.units.every(u => isUnitDone(progress, u.id)) ? 'open' : 'locked';
}

/** Prochaine chose à faire : une unité ouverte, ou un examen de niveau. */
export function currentTarget(curriculum, progress, available = () => true) {
  for (const level of curriculum.levels) {
    if (isLevelDone(progress, level.id)) continue;
    for (const u of level.units) {
      const st = unitState(curriculum, progress, u.id, available);
      if (st === 'open') return { type: 'unit', level: level.id, unit: u.id };
      if (st === 'planned') return { type: 'planned', level: level.id, unit: u.id };
    }
    return { type: 'exam', level: level.id };
  }
  return { type: 'finished' };
}

/** Première étape non faite d'une unité (ou null si toutes faites). */
export function nextStep(progress, unitId) {
  const p = unitProgress(progress, unitId);
  return STEPS.find(s => !p.steps[s.id])?.id ?? null;
}

/** Marque une étape comme faite. Pour l'étape « test », le score décide de la validation. */
export function completeStep(progress, unitId, stepId, { score = 1, now = Date.now() } = {}) {
  const prev = unitProgress(progress, unitId);
  const unit = { ...prev, steps: { ...prev.steps } };
  if (stepId === 'test') {
    unit.best = Math.max(prev.best ?? 0, score);
    unit.attempts = (prev.attempts ?? 0) + 1;
    if (score >= UNIT_PASS) {
      unit.steps.test = true;
      if (!unit.done) { unit.done = true; unit.doneAt = now; }
    }
  } else {
    unit.steps[stepId] = true;
  }
  return { ...progress, units: { ...progress.units, [unitId]: unit } };
}

export function completeExam(progress, levelId, score, now = Date.now()) {
  const prev = progress.levels[levelId] ?? {};
  const lvl = { ...prev, best: Math.max(prev.best ?? 0, score), attempts: (prev.attempts ?? 0) + 1 };
  if (score >= EXAM_PASS && !lvl.done) { lvl.done = true; lvl.doneAt = now; }
  return { ...progress, levels: { ...progress.levels, [levelId]: lvl } };
}

/** Avancement d'un niveau : unités validées / total. */
export function levelStats(curriculum, progress, levelId) {
  const level = curriculum.levels.find(l => l.id === levelId);
  const done = level.units.filter(u => isUnitDone(progress, u.id)).length;
  return { done, total: level.units.length, exam: !!progress.levels[levelId]?.done };
}
