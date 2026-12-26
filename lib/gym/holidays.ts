// lib/gym/holidays.ts
// Reacomodo puro de días de descanso fijos. adjust() nunca muta sus
// entradas — devuelve una Routine clonada en profundidad.
//
// Los "feriados" son índices de día de la semana (0=Lunes .. 6=Domingo): el usuario
// elige días, no fechas, y un día elegido es SIEMPRE de descanso. adjust() recibe
// los índices ya resueltos y opera sobre dayIndex 0..6.
//
// Reglas:
//   - Feriado en día de descanso -> no-op.
//   - Feriado en día de entrenamiento con un día no entrenable abierto adyacente en la
//     misma semana -> la sesión completa se desplaza ahí. "Abierto" significa
//     Lun-Vie siempre abierto; Sáb/Dom controlados por gymOpenDays.
//   - Sin día abierto adyacente -> los ejercicios de la sesión se distribuyen entre los
//     días de entrenamiento restantes. El total de un día nunca supera el total diario
//     máximo observado en la rutina fuente (el tope maxSetsPerDay del engine, que
//     Routine no expone), y Full Body nunca coloca un ejercicio en un día que ya
//     entrena el mismo músculo (sin repeticiones del mismo músculo).
//   - Varios feriados -> manejados de a uno, de izquierda a derecha.
//   - Cuando queda solo 1 día de entrenamiento, TODOS los ejercicios se reacomodan en él:
//     relleno greedy por peso de prioridad (volumen semanal del músculo), los ejercicios
//     no prioritarios se descartan solo si se superaría el tope, los músculos
//     prioritarios nunca se descartan. La prioridad se deriva del volumen semanal
//     porque Routine no lleva WorkoutPreferences.priority; el engine da a los músculos
//     prioritarios el mayor volumen semanal, así que el volumen es el proxy fiel.

import type { MuscleGroup, Routine, RoutineDay, RoutineExercise } from "./types";
import { TAXONOMY } from "./exercises";

type GymOpenDays = { sat: boolean; sun: boolean };

const REST_LABEL = "Descanso";

function isOpenDay(dayIndex: number, open: GymOpenDays): boolean {
  if (dayIndex <= 4) return true; // Mon-Fri always open
  if (dayIndex === 5) return open.sat;
  return open.sun; // dayIndex === 6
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

function findDay(days: RoutineDay[], dayIndex: number): RoutineDay | undefined {
  return days.find((d) => d.dayIndex === dayIndex);
}

function dayTotal(day: RoutineDay): number {
  return day.exercises.reduce((sum, e) => sum + e.sets, 0);
}

function setRest(day: RoutineDay): void {
  day.training = false;
  day.label = REST_LABEL;
  day.exercises = [];
}

// Pase 1: mover una sesión de entrenamiento de feriado a un día no
// entrenable abierto adyacente en la misma semana. Prefiere el día adyacente anterior.
function shiftIfPossible(
  day: RoutineDay,
  dayIndex: number,
  days: RoutineDay[],
  holidayIndexes: Set<number>,
  open: GymOpenDays,
): boolean {
  for (const cand of [dayIndex - 1, dayIndex + 1]) {
    if (cand < 0 || cand > 6) continue;
    if (holidayIndexes.has(cand)) continue;
    const target = findDay(days, cand);
    if (!target || target.training) continue;
    if (!isOpenDay(cand, open)) continue;
    target.training = true;
    target.label = day.label;
    target.exercises = [...day.exercises];
    setRest(day);
    return true;
  }
  return false;
}

// Pase 2: distribuir una sesión de feriado entre los días de entrenamiento
// restantes. Greedy determinista: primero los ejercicios más grandes, hacia el día con
// mayor capacidad restante (empates -> dayIndex anterior). Si un ejercicio no entra por
// el tope normal, se intenta reacomodar en el día con MENOR total actual siempre que no
// supere el tope con un margen del 15% — respetando la regla de Full Body de
// no repetir músculo en el mismo día. Solo si tampoco así entra se descarta y se cuenta.
function distribute(
  session: RoutineExercise[],
  targets: RoutineDay[],
  fullBody: boolean,
  cap: number,
): number {
  let discarded = 0;
  const ordered = [...session].sort(
    (a, b) => b.sets - a.sets || a.exerciseId.localeCompare(b.exerciseId),
  );
  for (const exercise of ordered) {
    const candidates = targets.filter((d) => {
      if (dayTotal(d) + exercise.sets > cap) return false;
      if (fullBody) {
        const dayMuscles = new Set(d.exercises.flatMap((e) => e.primaryMuscles));
        if (exercise.primaryMuscles.some((m) => dayMuscles.has(m))) return false;
      }
      return true;
    });
    if (candidates.length > 0) {
      candidates.sort((a, b) => {
        const roomA = cap - dayTotal(a);
        const roomB = cap - dayTotal(b);
        return roomB - roomA || a.dayIndex - b.dayIndex;
      });
      candidates[0].exercises.push(exercise);
      continue;
    }
    // Fallback con margen del 15%: reacomodar en el día con menor total actual en vez
    // de descartar en silencio (la regla de Full Body sigue aplicando).
    const byTotal = [...targets].sort(
      (a, b) => dayTotal(a) - dayTotal(b) || a.dayIndex - b.dayIndex,
    );
    let placed = false;
    for (const d of byTotal) {
      if (dayTotal(d) + exercise.sets > cap * 1.15) continue;
      if (fullBody) {
        const dayMuscles = new Set(d.exercises.flatMap((e) => e.primaryMuscles));
        if (exercise.primaryMuscles.some((m) => dayMuscles.has(m))) continue;
      }
      d.exercises.push(exercise);
      placed = true;
      break;
    }
    if (!placed) discarded += 1;
  }
  return discarded;
}

// Pase 3: queda un solo día de entrenamiento -> reacomodar TODOS los
// ejercicios en él. Relleno greedy por peso de prioridad; los ejercicios no
// prioritarios se descartan solo si agregarlos superaría el tope; los músculos
// prioritarios nunca se descartan, incluso si eso lleva el día sobre el tope.
// La prioridad llega como parámetro opcional (raw prefs.priority mapeada a la
// TAXONOMY contra primaryMuscles). Cuando priority viene vacío, se conserva el
// fallback histórico por volumen semanal — los seeds de género NO se
// aplican aquí: con priority vacío el volumen ya refleja la rutina generada.
function collapseInto(
  single: RoutineDay,
  exercises: RoutineExercise[],
  cap: number,
  priority: string[] = [],
): void {
  const volume = new Map<string, number>();
  for (const e of exercises) {
    for (const muscle of e.primaryMuscles) {
      volume.set(muscle, (volume.get(muscle) ?? 0) + e.sets);
    }
  }
  const values = [...volume.values()];
  const mean = values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length;
  const prioritySet = new Set<string>();
  if (priority.length > 0) {
    for (const group of priority) {
      for (const name of TAXONOMY[group as MuscleGroup] ?? []) prioritySet.add(name);
    }
  } else {
    for (const [m, v] of volume.entries()) {
      if (v > mean) prioritySet.add(m);
    }
  }
  const isPriority = (e: RoutineExercise): boolean =>
    e.primaryMuscles.some((m) => prioritySet.has(m));

  const weightOf = (e: RoutineExercise): number => volume.get(e.primaryMuscles[0] ?? "") ?? 0;
  const ordered = [...exercises].sort((a, b) => {
    const pa = isPriority(a);
    const pb = isPriority(b);
    if (pa !== pb) return pa ? -1 : 1;
    return weightOf(b) - weightOf(a) || b.sets - a.sets || a.exerciseId.localeCompare(b.exerciseId);
  });

  single.exercises = [];
  let total = 0;
  for (const e of ordered) {
    if (!isPriority(e) && total + e.sets > cap) continue;
    single.exercises.push(e);
    total += e.sets;
  }
}

export function adjust(
  routine: Routine,
  holidayWeekdays: number[],
  gymOpenDays: GymOpenDays,
  priority: string[] = [],
): Routine & { discardedExercises?: number } {
  const days = cloneRoutine(routine).days;

  // Índices ya resueltos 0..6 (0=Lunes .. 6=Domingo); los fuera de rango se ignoran.
  const holidayIndexes = new Set<number>();
  for (const idx of holidayWeekdays) {
    if (Number.isInteger(idx) && idx >= 0 && idx <= 6) holidayIndexes.add(idx);
  }
  if (holidayIndexes.size === 0) {
    return { days, meta: { ...routine.meta } };
  }

  const trainingTotals = days
    .filter((d) => d.training)
    .map((d) => dayTotal(d));
  const cap = Math.max(0, ...trainingTotals);
  const fullBody = routine.meta.split === "full-body";
  const sorted = [...holidayIndexes].sort((a, b) => a - b);

  // Pase 1 — desplazamientos.
  for (const idx of sorted) {
    const day = findDay(days, idx);
    if (!day || !day.training) continue;
    shiftIfPossible(day, idx, days, holidayIndexes, gymOpenDays);
  }

// Pase 2 — distribución; las sesiones que no pueden distribuirse (quedan menos de 2
// días de entrenamiento) se estacionan para el pase de colapso.
  let discardedExercises = 0;
  const residual: RoutineExercise[] = [];
  for (const idx of sorted) {
    const day = findDay(days, idx);
    if (!day || !day.training) continue;
    const targets = days.filter(
      (d) => d.training && d.dayIndex !== idx && !holidayIndexes.has(d.dayIndex),
    );
    if (targets.length >= 2) {
      discardedExercises += distribute(day.exercises, targets, fullBody, cap);
    } else {
      residual.push(...day.exercises);
    }
    setRest(day);
  }

  // Pase 3 — colapso cuando queda un solo día de entrenamiento.
  const training = days.filter((d) => d.training);
  if (training.length === 1) {
    const single = training[0];
    collapseInto(single, [...single.exercises, ...residual], cap, priority);
    for (const d of days) {
      if (d.dayIndex !== single.dayIndex) setRest(d);
    }
  }

  const result: Routine & { discardedExercises?: number } = {
    days,
    meta: { ...routine.meta },
  };
  // Campo opcional: solo se expone cuando hubo descartes, así
  // el shape no cambia para los no-op y los call sites existentes quedan intactos.
  if (discardedExercises > 0) result.discardedExercises = discardedExercises;
  return result;
}