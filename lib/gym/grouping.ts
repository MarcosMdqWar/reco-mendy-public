// lib/gym/grouping.ts
// Agrupamiento de display de ejercicios por músculo. Helper puro
// extraído de WeekView para poder testearlo en aislamiento.
//
// Modos:
//   - groupByMuscle = false: corridas CONTIGUAS de la etiqueta de display (comportamiento
// original). Preserva la intercalación por prioridad del engine.
//   - groupByMuscle = true: agrupación GLOBAL por etiqueta de display — todos los
//     ejercicios del mismo músculo quedan juntos en el día (dos ejercicios de pecho
//     contiguos, uno "[P] Pecho" de sub-cabecera), preservando el orden relativo dentro
//     de cada grupo (NO solo corridas contiguas). El orden de grupos es el de la primera
//     aparición del músculo en el día.
//
// Nunca muta sus entradas y nunca lanza (defensivo ante músculos sin mapear: caen a la
// etiqueta cruda con color neutro y sin código.

import type { RoutineExercise } from "./types";
import { muscleDisplayFor } from "./muscles";

const NEUTRAL = "#8c91a0";

export type ExerciseGroup = {
  label: string;
  color: string;
  code?: string;
  exercises: RoutineExercise[];
};

export function groupExercisesFor(
  exercises: RoutineExercise[],
  groupByMuscle: boolean,
): ExerciseGroup[] {
  const groups: ExerciseGroup[] = [];
  const indexByLabel = new Map<string, number>();

  for (const ex of exercises) {
    const raw = ex.primaryMuscles[0];
    const display = raw ? muscleDisplayFor(raw) : { label: ex.esName, color: NEUTRAL };

    if (groupByMuscle) {
      // Agrupación GLOBAL: mismo músculo siempre junto, orden relativo preservado.
      let idx = indexByLabel.get(display.label);
      if (idx === undefined) {
        idx = groups.length;
        indexByLabel.set(display.label, idx);
        groups.push({ label: display.label, color: display.color, code: display.code, exercises: [] });
      }
      groups[idx].exercises.push(ex);
      continue;
    }

    // Corridas contiguas (comportamiento original).
    const last = groups[groups.length - 1];
    if (last && last.label === display.label) {
      last.exercises.push(ex);
    } else {
      groups.push({
        label: display.label,
        color: display.color,
        code: display.code,
        exercises: [ex],
      });
    }
  }

  return groups;
}
