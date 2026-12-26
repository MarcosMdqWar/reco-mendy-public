// lib/gym/edits.ts
// Primitivas puras de edición de ejercicios (RF-10). moveExercise / removeExercise /
// addExerciseToDay nunca mutan su entrada — operan sobre un clon profundo (mismo
// patrón de cloneRoutine en holidays.ts / reorder.ts, duplicación deliberada) y
// devuelven una Routine nueva.
//
// Convenciones de comportamiento (documentadas para la UI):
//   - Mover/agregar a un día de descanso lo convierte en día de entrenamiento con la
//     etiqueta genérica "Entrenamiento" (el label del engine no se puede derivar sin
//     la plantilla del split, así que se usa un label neutro sensible).
//   - Un día de entrenamiento que queda sin ejercicios conserva su training/label
//     (el usuario puede re-agregar con "+" o arrastrando otro ejercicio).
//   - moveExercise mismo día -> no-op; ejercicio inexistente -> no-op.
//
// catalogExerciseToRoutine convierte una entrada del catálogo local (654) en un
// RoutineExercise para insertar manualmente: usa el overlay (esName/sets/reps en
// español) cuando existe; sin overlay cae a name crudo (inglés) + sets por defecto
// (3, el mínimo del catálogo) + reps "8". Las reps se colapsan SIEMPRE a valor único
// ("10-15" -> "10", nunca un rango). De este modo todo
// RoutineExercise de la rutina lleva sets reales y reps sin rango.

import type { Exercise, OverlayEntry, Routine, RoutineDay, RoutineExercise } from "./types";
import { collapseReps } from "./reps";

export const DEFAULT_MANUAL_SETS = 3;
export const DEFAULT_MANUAL_REPS = "8";
export const MANUAL_LABEL = "Entrenamiento";

function cloneRoutine(routine: Routine): Routine {
  return {
    days: routine.days.map((d) => ({
      dayIndex: d.dayIndex,
      label: d.label,
      training: d.training,
      exercises: d.exercises.map((e) => ({
        ...e,
        primaryMuscles: [...e.primaryMuscles],
        instructions: [...e.instructions],
      })),
    })),
    meta: { ...routine.meta },
  };
}

function withMeta(routine: Routine, days: Routine["days"]): Routine {
  return { days, meta: { ...routine.meta } };
}

// Un drop/agregado sobre un día de descanso lo convierte en día de entrenamiento con
// MANUAL_LABEL (mismo criterio en moveExercise, addExerciseToDay y moveExerciseToIndex).
function ensureTraining(day: RoutineDay): void {
  if (!day.training) {
    day.training = true;
    day.label = MANUAL_LABEL;
  }
}

// Reordena un ejercicio DENTRO del mismo día: mueve el de fromIndex a toIndex,
// desplazando el resto. toIndex admite el largo del día (drop al final). No-op si el
// índice es igual, está fuera de rango o el día no existe. La inmutabilidad la da el
// clon (mismo patrón de cloneRoutine).
export function reorderExercise(
  routine: Routine,
  dayIndex: number,
  fromIndex: number,
  toIndex: number,
): Routine {
  const days = cloneRoutine(routine).days;
  const day = days.find((d) => d.dayIndex === dayIndex);
  if (!day) return withMeta(routine, days);
  const len = day.exercises.length;
  if (fromIndex < 0 || fromIndex >= len) return withMeta(routine, days);
  if (toIndex < 0 || toIndex > len) return withMeta(routine, days);
  if (fromIndex === toIndex) return withMeta(routine, days);
  const [moved] = day.exercises.splice(fromIndex, 1);
  day.exercises.splice(toIndex, 0, moved);
  return withMeta(routine, days);
}

// Mueve un ejercicio desde el día origen al día destino. Si el destino es un
// día de descanso, lo convierte en día de entrenamiento con MANUAL_LABEL. El día
// origen conserva su training/label aunque quede vacío. Mismo día -> no-op.
export function moveExercise(
  routine: Routine,
  fromDayIndex: number,
  toDayIndex: number,
  exerciseId: string,
): Routine {
  const days = cloneRoutine(routine).days;
  const from = days.find((d) => d.dayIndex === fromDayIndex);
  const to = days.find((d) => d.dayIndex === toDayIndex);
  if (!from || !to || fromDayIndex === toDayIndex) return withMeta(routine, days);
  const index = from.exercises.findIndex((e) => e.exerciseId === exerciseId);
  if (index === -1) return withMeta(routine, days);
  const [moved] = from.exercises.splice(index, 1);
  ensureTraining(to);
  to.exercises.push(moved);
  return withMeta(routine, days);
}

// Mueve un ejercicio entre días insertándolo en un ÍNDICE específico del día destino
// (también reordenamiento cruzado). Convierte un destino de descanso a entrenamiento.
// Mismo día -> no-op (eso lo maneja reorderExercise); toIndex se clampa al array.
export function moveExerciseToIndex(
  routine: Routine,
  fromDayIndex: number,
  toDayIndex: number,
  exerciseId: string,
  toIndex: number,
): Routine {
  const days = cloneRoutine(routine).days;
  const from = days.find((d) => d.dayIndex === fromDayIndex);
  const to = days.find((d) => d.dayIndex === toDayIndex);
  if (!from || !to || fromDayIndex === toDayIndex) return withMeta(routine, days);
  const index = from.exercises.findIndex((e) => e.exerciseId === exerciseId);
  if (index === -1) return withMeta(routine, days);
  const [moved] = from.exercises.splice(index, 1);
  ensureTraining(to);
  const target = Math.min(Math.max(toIndex, 0), to.exercises.length);
  to.exercises.splice(target, 0, moved);
  return withMeta(routine, days);
}

// Quita un ejercicio del día (botón "x"). El día conserva training/label
// incluso si queda con 0 ejercicios. Ejercicio inexistente -> no-op.
export function removeExercise(
  routine: Routine,
  dayIndex: number,
  exerciseId: string,
): Routine {
  const days = cloneRoutine(routine).days;
  const day = days.find((d) => d.dayIndex === dayIndex);
  if (!day) return withMeta(routine, days);
  day.exercises = day.exercises.filter((e) => e.exerciseId !== exerciseId);
  return withMeta(routine, days);
}

// Cambia sets/reps de un ejercicio (botón ✎ del chip — edición manual de la carga).
// Clona (nunca muta) y no-op si el día o el ejercicio no existen; el día conserva su
// training/label. reps se colapsa SIEMPRE a valor único (misma regla del resto del
// módulo: "10-12" -> "10", "20-30 seg" -> "20 seg"). sets se clampa a entero >= 1
// (si llega < 1 o NaN se usa 1).
export function updateExerciseSetsReps(
  routine: Routine,
  dayIndex: number,
  exerciseId: string,
  sets: number,
  reps: string,
): Routine {
  const days = cloneRoutine(routine).days;
  const day = days.find((d) => d.dayIndex === dayIndex);
  if (!day) return withMeta(routine, days);
  const exercise = day.exercises.find((e) => e.exerciseId === exerciseId);
  if (!exercise) return withMeta(routine, days);
  exercise.sets = Number.isFinite(sets) && sets >= 1 ? Math.floor(sets) : 1;
  exercise.reps = collapseReps(reps);
  return withMeta(routine, days);
}

// Agrega un ejercicio al final del día (botón "+"). Si el día es de descanso,
// lo convierte en día de entrenamiento con MANUAL_LABEL.
export function addExerciseToDay(
  routine: Routine,
  dayIndex: number,
  exercise: RoutineExercise,
): Routine {
  const days = cloneRoutine(routine).days;
  const day = days.find((d) => d.dayIndex === dayIndex);
  if (!day) return withMeta(routine, days);
  ensureTraining(day);
  day.exercises.push({
    ...exercise,
    primaryMuscles: [...exercise.primaryMuscles],
    instructions: [...exercise.instructions],
  });
  return withMeta(routine, days);
}

// Convierte una entrada del catálogo local + overlay en un RoutineExercise listo para
// insertar. El overlay manda para esName/sets/reps; sin overlay se usa el
// nombre crudo y defaults constantes.
export function catalogExerciseToRoutine(
  ex: Exercise,
  overlay: OverlayEntry[],
): RoutineExercise {
  const entry = overlay.find((o) => o.freeExerciseDbId === ex.id);
  return {
    exerciseId: ex.id,
    esName: entry?.esName ?? ex.esName ?? ex.name,
    sets: entry?.sets ?? ex.sets ?? DEFAULT_MANUAL_SETS,
    reps: collapseReps(entry?.reps ?? ex.reps ?? DEFAULT_MANUAL_REPS),
    primaryMuscles: [...ex.primaryMuscles],
    equipment: ex.equipment ?? null,
    instructions: [...ex.instructions],
  };
}