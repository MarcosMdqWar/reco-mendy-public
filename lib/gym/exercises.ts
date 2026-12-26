// lib/gym/exercises.ts
// Helpers de filtrado de catálogo. TAXONOMY mapea los 13 MuscleGroups del engine a
// nombres de músculos de free-exercise-db (misma tabla que build-catalog.ts).
// filterByMuscle: coincidencia por primary; cuando primary < minPrimary (default 4),
// cae a primary ∪ secondary para que los grupos con poco primary (glúteos) aún
// lleguen a un pool viable vía ejercicios compuestos.

import type { Exercise, MuscleGroup, OverlayEntry } from "./types";

export const TAXONOMY: Record<MuscleGroup, string[]> = {
  chest: ["chest"],
  back: ["lats", "middle back"],
  shoulders: ["shoulders"],
  biceps: ["biceps"],
  triceps: ["triceps"],
  forearms: ["forearms"],
  quads: ["quadriceps"],
  hamstrings: ["hamstrings"],
  glutes: ["glutes"],
  calves: ["calves"],
  abs: ["abdominals"],
  traps: ["traps"],
  "lower-back": ["lower back"],
};

const DEFAULT_MIN_PRIMARY = 4;

// Predicado compartido de coincidencia de músculo por TAXONOMY (misma lógica que
// usa filterByMuscle). Opera sobre la lista cruda de primaryMuscles para que sirva
// tanto para Exercise (catálogo) como para RoutineExercise (rutina generada).
export function matchesMuscle(primaryMuscles: string[], muscle: MuscleGroup): boolean {
  const names = TAXONOMY[muscle];
  return primaryMuscles.some((m) => names.includes(m));
}

function targetsMuscle(ex: Exercise, muscle: MuscleGroup): boolean {
  return matchesMuscle(ex.primaryMuscles, muscle);
}

function targetsMuscleSecondary(ex: Exercise, muscle: MuscleGroup): boolean {
  const names = TAXONOMY[muscle];
  return ex.secondaryMuscles.some((m) => names.includes(m));
}

export function filterByMuscle(
  pool: Exercise[],
  muscle: MuscleGroup,
  minPrimary?: number,
): Exercise[] {
  const min = minPrimary ?? DEFAULT_MIN_PRIMARY;
  const primary = pool.filter((ex) => targetsMuscle(ex, muscle));
  if (primary.length >= min) return primary;
  return pool.filter((ex) => targetsMuscle(ex, muscle) || targetsMuscleSecondary(ex, muscle));
}

export function overlayFor(id: string, overlay: OverlayEntry[]): OverlayEntry | undefined {
  return overlay.find((o) => o.freeExerciseDbId === id);
}

// URL de la imagen estática del dataset free-exercise-db (GitHub raw, pública, sin
// API key). El id del catálogo coincide con el nombre de carpeta del repo
// (ej: "Ab_Crunch_Machine" -> /exercises/Ab_Crunch_Machine/0.jpg). La mayoría de
// ejercicios tienen 2 fotos (0.jpg y 1.jpg); index selecciona cuál. Usado como
// fallback en ExerciseModal cuando el GIF de ExerciseDB no está disponible.
export function freeExerciseDbImageUrl(id: string, index = 0): string {
  return `https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/${encodeURIComponent(id)}/${index}.jpg`;
}