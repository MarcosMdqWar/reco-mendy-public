// lib/gym/sets.ts
// Agregación pura de series por grupo muscular (RF-10). Suma el campo sets de cada
// ejercicio de TODOS los días de entrenamiento y agrupa por la etiqueta de display
// del primer músculo primario (muscleDisplayFor -> TAXONOMY -> MUSCLE_LABELS_ES).
// Sin mapear -> etiqueta cruda + color neutro (mismo fallback que WeekView).
// Todo RoutineExercise lleva sets reales (edits.catalogExerciseToRoutine siempre
// resuelve un número), así que aquí nunca hay un fallback de "1 set por ejercicio".
// Solo se incluyen grupos con >= 1 serie; rutina vacía -> []. Orden determinista:
// series desc, luego label asc.

import type { Routine } from "./types";
import { muscleDisplayFor } from "./muscles";

export type MuscleSetTotal = { label: string; color: string; code?: string; sets: number };

export function setsByMuscleGroup(routine: Routine): MuscleSetTotal[] {
  const totals = new Map<string, MuscleSetTotal>();
  for (const day of routine.days) {
    if (!day.training) continue;
    for (const ex of day.exercises) {
      const raw = ex.primaryMuscles[0];
      const display = raw
        ? muscleDisplayFor(raw)
        : { label: ex.esName, color: "#8c91a0" };
      const existing = totals.get(display.label);
      if (existing) {
        existing.sets += ex.sets;
      } else {
        totals.set(display.label, {
          label: display.label,
          color: display.color,
          code: display.code,
          sets: ex.sets,
        });
      }
    }
  }
  return [...totals.values()]
    .filter((t) => t.sets >= 1)
    .sort((a, b) => b.sets - a.sets || a.label.localeCompare(b.label));
}