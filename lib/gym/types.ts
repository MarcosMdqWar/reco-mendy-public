// lib/gym/types.ts
// Tipos del dominio para el engine de rutinas de gimnasio.

export type MuscleGroup =
  | "chest"
  | "back"
  | "shoulders"
  | "biceps"
  | "triceps"
  | "forearms"
  | "quads"
  | "hamstrings"
  | "glutes"
  | "calves"
  | "abs"
  | "traps"
  | "lower-back";

export type SplitType = "ppl" | "full-body" | "upper-lower" | "push-pull" | "bro";

export type InjuryId = "rodilla" | "hombro" | "espalda-baja" | "codo" | "muneca";

export interface WorkoutPreferences {
  daysPerWeek: number;
  split: SplitType;
  priority: MuscleGroup[];
  maxSetsPerDay: number;
  maxReps: number;
  injuries: InjuryId[];
  // Días de la semana fijos de descanso (0=Lunes .. 6=Domingo). Reemplazó a
  // `holidays` (fechas ISO): el usuario elige días de la semana, no fechas.
  holidayWeekdays: number[];
  gymOpenSat: boolean;
  gymOpenSun: boolean;
  // Display-only: agrupa globalmente los ejercicios del mismo músculo en el día.
  groupByMuscle: boolean;
  seed: number;
}

export interface RoutineExercise {
  exerciseId: string;
  esName: string;
  sets: number;
  reps: string;
  primaryMuscles: string[];
  equipment: string | null;
  instructions: string[];
}

export interface RoutineDay {
  dayIndex: number;
  label: string;
  training: boolean;
  exercises: RoutineExercise[];
}

export interface Routine {
  days: RoutineDay[];
  meta: { split: SplitType; daysPerWeek: number; seed: number };
}

export interface OverlayEntry {
  freeExerciseDbId: string;
  esName: string;
  esMuscleLabels: string[];
  sets: number;
  reps: string;
  exercisedbId: string;
}

// La forma refleja las entradas de lib/gym/data/catalog.json (salida de build-catalog.ts).
export interface Exercise {
  id: string;
  name: string;
  esName?: string;
  force: string | null;
  level: string;
  mechanic: string | null;
  equipment: string | null;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  instructions: string[];
  category: string;
  esMuscleLabels?: string[];
  sets?: number;
  reps?: string;
  exercisedbId?: string;
}