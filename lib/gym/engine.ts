// lib/gym/engine.ts
// Generador de rutinas puro y determinista. Sin window, sin fetch ni
// imports de JSON — catalog + overlay se pasan como parámetros para que el
// llamador decida cómo se cargan los datos.
//
// Algoritmo: resolvePriority -> applyInjuries -> por día de entrenamiento desde
// SPLIT_TEMPLATES: para cada grupo muscular, pool = filterByMuscle(pool, muscle,
// 4); score = bonus de prioridad + desempate con rng con seed; sets = min(slots,
// presupuesto diario restante); reps del overlay ajustadas por maxReps; SIN
// repetir exerciseId dentro de la semana (reuso solo tras agotar el pool); parar
// en maxSetsPerDay.
//
// Volumen de prioridad: da a los músculos prioritarios volumen semanal
// PRIMERO, el resto llena los demás slots. Los músculos prioritarios se procesan antes
// que el resto (sus slots de plantilla siempre se llenan) Y toman sets extra del
// presupuesto restante del día, con tope por rango (4, 3, 2, 1...). El tope decreciente
// es lo que hace que la prioridad elegida (por ejemplo brazos) domine el volumen
// semanal. Los topes no dependen del seed, así que regenerar solo reordena
// el orden de los ejercicios, nunca el volumen.

import type {
  Exercise,
  MuscleGroup,
  OverlayEntry,
  Routine,
  RoutineDay,
  RoutineExercise,
  SplitType,
  WorkoutPreferences,
} from "./types";
import { MUSCLE_LABELS_ES, resolvePriority } from "./muscles";
import { clampDaysPerWeek, SPLIT_TEMPLATES, spreadTrainingDays } from "./splits";
import { applyInjuries } from "./injuries";
import { filterByMuscle, matchesMuscle, overlayFor } from "./exercises";
import { collapseReps } from "./reps";

export function hashFnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Valor único (sin rango) — regla del usuario: "o 8 o 10 y listo".
const DEFAULT_REPS = "8";
const EXTRA_CAP_BY_RANK = [4, 3, 2, 1];

// Tope global de series por ejercicio: ningún ejercicio de la rutina supera esto.
// Configurable; se aplica tanto a los slots de plantilla como al refuerzo de
// prioridad (los sets extra se reparten en round-robin, no se amontonan en uno solo).
export const MAX_SETS_PER_EXERCISE = 5;

// Claves FUNCIONALES del seed RNG: todas las de WorkoutPreferences excepto
// groupByMuscle (display-only) y gymOpenSat/gymOpenSun (solo afectan el reacomodo
// de feriados en holidays.ts, vía isOpenDay). Excluirlas evita que un toggle visual
// o de carga reorganice los ejercicios — el seed queda idéntico. NO hay cache en este
// engine: es puro y se invoca UNA vez por generación, así que no se memoiza nada.
export const FUNCTIONAL_PREFS_KEYS: string[] = [
  "daysPerWeek",
  "split",
  "priority",
  "maxSetsPerDay",
  "maxReps",
  "injuries",
  "holidayWeekdays",
  "seed",
];

function canonicalJson(prefs: WorkoutPreferences, keys?: string[]): string {
  const list = (keys ?? Object.keys(prefs)).sort();
  const sorted: Record<string, unknown> = {};
  for (const key of list) {
    sorted[key] = (prefs as unknown as Record<string, unknown>)[key];
  }
  return JSON.stringify(sorted);
}

// Aplica el tope maxReps y devuelve SIEMPRE un valor único (collapsed). Las
// duraciones ("20 seg" / "1 min") se preservan sin cap — son tiempo, no repeticiones.
// Acepta rangos legacy ("8-12") de rutinas guardadas con datos viejos.
function clampReps(reps: string, maxReps: number): string {
  const withUnit = /^\s*(\d+)\s+(seg|min)\s*$/.exec(reps);
  if (withUnit) return `${withUnit[1]} ${withUnit[2]}`;
  const single = /^\s*(\d+)\s*$/.exec(reps);
  if (single) return `${Math.min(Number(single[1]), maxReps)}`;
  const range = /^\s*(\d+)\s*-\s*(\d+)\s*$/.exec(reps);
  if (range) {
    const a = Math.min(Number(range[1]), maxReps);
    const b = Math.min(Number(range[2]), maxReps);
    return `${a}-${b}`;
  }
  return `${Math.min(8, maxReps)}`;
}

function pickExercise(
  pool: Exercise[],
  usedIds: Set<string>,
  rng: () => number,
): Exercise | undefined {
  if (pool.length === 0) return undefined;
  let available = pool.filter((ex) => !usedIds.has(ex.id));
  if (available.length === 0) available = pool; // reuse only after pool exhausted
  let best = available[0];
  let bestR = rng();
  for (let i = 1; i < available.length; i++) {
    const r = rng();
    if (r < bestR) {
      bestR = r;
      best = available[i];
    }
  }
  usedIds.add(best.id);
  return best;
}

function toRoutineExercise(
  ex: Exercise,
  sets: number,
  overlay: OverlayEntry[],
  maxReps: number,
): RoutineExercise {
  const entry = overlayFor(ex.id, overlay);
  const repsRaw = entry?.reps ?? ex.reps ?? DEFAULT_REPS;
  return {
    exerciseId: ex.id,
    esName: entry?.esName ?? ex.esName ?? ex.name,
    sets,
    // Colapsar el rango ANTES del clamp: "8-12" -> "8" (regla del usuario), luego
    // cap por maxReps. clampReps también tolera rangos legacy.
    reps: clampReps(collapseReps(repsRaw), maxReps),
    primaryMuscles: [...ex.primaryMuscles],
    equipment: ex.equipment ?? null,
    instructions: [...ex.instructions],
  };
}

function dayLabel(
  _split: SplitType,
  _dayIndex: number,
  template: { muscle: MuscleGroup; slots: number }[],
): string {
  const first = template[0]?.muscle;
  return first ? MUSCLE_LABELS_ES[first] : "Entrenamiento";
}

export function generate(
  prefs: WorkoutPreferences,
  catalog: Exercise[],
  overlay: OverlayEntry[],
): Routine {
  const { days } = clampDaysPerWeek(prefs.split, prefs.daysPerWeek);
  const priority = resolvePriority(prefs);
  const pool = applyInjuries(catalog, prefs.injuries);
  const rng = mulberry32(hashFnv1a(canonicalJson(prefs, FUNCTIONAL_PREFS_KEYS)));

  const templateDays = SPLIT_TEMPLATES[prefs.split][days];
  const spread = spreadTrainingDays(prefs.split, days);
  const usedIds = new Set<string>();
  const routineDays: RoutineDay[] = [];

  for (let dayIndex = 0; dayIndex < 7; dayIndex++) {
    const templatePos = spread[dayIndex];
    if (templatePos === -1) {
      routineDays.push({
        dayIndex,
        label: "Descanso",
        training: false,
        exercises: [],
      });
      continue;
    }

    const template = templateDays[templatePos];
    const dayExercises: RoutineExercise[] = [];
    let budget = prefs.maxSetsPerDay;

// Los músculos prioritarios reclaman sus slots primero, el resto
// sigue el orden de la plantilla.
    const ordered: { muscle: MuscleGroup; slots: number }[] = [];
    for (const m of priority) {
      const slot = template.find((s) => s.muscle === m);
      if (slot) ordered.push({ muscle: slot.muscle, slots: slot.slots });
    }
    for (const slot of template) {
      if (!priority.includes(slot.muscle)) ordered.push(slot);
    }

    for (const slot of ordered) {
      const candidates = filterByMuscle(pool, slot.muscle, 4);
      if (candidates.length === 0) continue; // empty pool -> slot skipped
      const sets = Math.min(slot.slots, budget);
      if (sets <= 0) continue;
      const ex = pickExercise(candidates, usedIds, rng);
      if (!ex) continue;
      dayExercises.push(toRoutineExercise(ex, sets, overlay, prefs.maxReps));
      budget -= sets;
    }

// Refuerzo de volumen de prioridad: gastar el presupuesto diario restante en músculos
// prioritarios, con sets extra topeados por rango (4/3/2/1). Determinista e
// independiente del seed para que el volumen sea estable entre regeneraciones.
    const extraSets = new Map<MuscleGroup, number>();
    for (let p = 0; p < priority.length && budget > 0; p++) {
      const muscle = priority[p];
      const cap = EXTRA_CAP_BY_RANK[Math.min(p, EXTRA_CAP_BY_RANK.length - 1)];
      let added = 0;
      while (added < cap && budget > 0) {
        const candidates = filterByMuscle(pool, muscle, 4);
        if (candidates.length === 0) break;
        added += 1;
        budget -= 1;
      }
      if (added > 0) extraSets.set(muscle, added);
    }

// Distribución de los sets extra (volumen de prioridad): en vez de volcar TODO el
// refuerzo en UN ejercicio nuevo (que llegaba a 8-10 series), se reparten en
// round-robin entre los ejercicios YA presentes del día para ese músculo, cada uno
// topeado a MAX_SETS_PER_EXERCISE. Si el músculo no tiene ejercicio en el día, se
// agrega UNO nuevo con los sets extra clampados al tope (el excedente se descarta).
// Si todos los existentes ya están al tope, el remanente también se descarta —
// siempre preferible a violar el límite por ejercicio. El volumen total calculado
// (extraSets) y el presupuesto diario no cambian (RF-10).
    for (const [muscle, extra] of extraSets) {
      const candidates = filterByMuscle(pool, muscle, 4);
      if (candidates.length === 0) continue;
      const existing = dayExercises.filter((e) => matchesMuscle(e.primaryMuscles, muscle));
      let remaining = extra;
      if (existing.length > 0) {
        let i = 0;
        while (remaining > 0 && existing.some((e) => e.sets < MAX_SETS_PER_EXERCISE)) {
          const target = existing[i % existing.length];
          if (target.sets < MAX_SETS_PER_EXERCISE) {
            target.sets += 1;
            remaining -= 1;
          }
          i += 1;
        }
      } else {
        const ex = pickExercise(candidates, usedIds, rng);
        if (ex) {
          const sets = Math.min(remaining, MAX_SETS_PER_EXERCISE);
          remaining -= sets;
          dayExercises.push(toRoutineExercise(ex, sets, overlay, prefs.maxReps));
        }
      }
      // remaining > 0 -> descartado (todos los existentes al tope o sin candidatos).
    }

    routineDays.push({
      dayIndex,
      label: dayLabel(prefs.split, dayIndex, template),
      training: true,
      exercises: dayExercises,
    });
  }

  return {
    days: routineDays,
    meta: { split: prefs.split, daysPerWeek: days, seed: prefs.seed },
  };
}