// lib/gym/reorder.ts
// Primitiva pura de reordenamiento de días. swapDayContents
// nunca muta su entrada — opera sobre un clon profundo (mismo patrón de
// cloneRoutine en holidays.ts, duplicación deliberada) y devuelve una
// Routine nueva con el contenido completo de dos días intercambiado y el dayIndex
// de cada día fijo. Módulo hermano de holidays.ts: engine.ts sigue siendo solo
// generación.

import type { Routine } from "./types";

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

// Intercambia {training, label, exercises} de los días aIndex y bIndex. Los índices
// se resuelven por dayIndex (no por posición de array) para que el día de la semana
// quede fijo. Índices fuera de rango o iguales -> no-op sobre el clon.
export function swapDayContents(routine: Routine, aIndex: number, bIndex: number): Routine {
  const days = cloneRoutine(routine).days;
  const a = days.find((d) => d.dayIndex === aIndex);
  const b = days.find((d) => d.dayIndex === bIndex);
  if (!a || !b || aIndex === bIndex) {
    return { days, meta: { ...routine.meta } };
  }

  const aTraining = a.training;
  const aLabel = a.label;
  const aExercises = a.exercises;

  a.training = b.training;
  a.label = b.label;
  a.exercises = b.exercises;

  b.training = aTraining;
  b.label = aLabel;
  b.exercises = aExercises;

  return { days, meta: { ...routine.meta } };
}