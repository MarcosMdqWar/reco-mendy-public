// lib/gym/replace.ts
// Primitiva pura de reemplazo de ejercicio (botón ♻ del ExerciseModal). La alternativa
// comparte el MISMO grupo muscular de display que el ejercicio actual (misma etiqueta/
// color que la sub-cabecera de WeekView) y se intercambia IN PLACE en el mismo índice
// del día, preservando el volumen (sets/reps) del ejercicio original — el usuario pide
// una alternativa en el mismo slot, no un cambio de plan. Mismo patrón de cloneRoutine
// de edits.ts (duplicación deliberada) — nunca muta su entrada.

import type { Exercise, Routine, RoutineExercise } from "./types";
import { muscleDisplayFor } from "./muscles";

// Alternativa determinista (sin Math.random): primer candidato del pool que comparte la
// etiqueta de display del músculo principal del ejercicio actual, excluyendo el propio
// ejercicio y los ids ya usados en el día (un ejercicio no se repite en el mismo día).
// El pool llega ya filtrado (blocklist + lesiones) y ordenado por el catálogo, así que
// "el primero" es estable. Sin candidatos -> undefined.
export function findAlternative(
  exercise: RoutineExercise,
  pool: Exercise[],
  usedInDay: Set<string>,
): Exercise | undefined {
  const label = muscleDisplayFor(exercise.primaryMuscles[0]).label;
  return pool.find(
    (candidate) =>
      candidate.id !== exercise.exerciseId &&
      !usedInDay.has(candidate.id) &&
      muscleDisplayFor(candidate.primaryMuscles[0]).label === label,
  );
}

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

// Reemplaza el ejercicio en su MISMO índice dentro del primer día (por dayIndex) que lo
// contiene. El reemplazo hereda SIEMPRE sets/reps del ejercicio removido (misma carga en
// el mismo slot); el resto (esName, primaryMuscles, equipment, instructions) viene del
// reemplazo. Ejercicio no encontrado -> clon sin cambios. El día conserva su training/
// label. No muta la entrada.
export function replaceExercise(
  routine: Routine,
  exerciseId: string,
  replacement: RoutineExercise,
): Routine {
  const days = cloneRoutine(routine).days;
  const ordered = [...days].sort((a, b) => a.dayIndex - b.dayIndex);
  const day = ordered.find((d) => d.exercises.some((e) => e.exerciseId === exerciseId));
  if (!day) return withMeta(routine, days);
  const index = day.exercises.findIndex((e) => e.exerciseId === exerciseId);
  if (index === -1) return withMeta(routine, days);
  const removed = day.exercises[index];
  day.exercises[index] = {
    exerciseId: replacement.exerciseId,
    esName: replacement.esName,
    sets: removed.sets,
    reps: removed.reps,
    primaryMuscles: [...replacement.primaryMuscles],
    equipment: replacement.equipment ?? null,
    instructions: [...replacement.instructions],
  };
  return withMeta(routine, days);
}