// lib/gym/muscles.ts
// Etiquetas en español para los 13 grupos musculares del engine + resolución de prioridad.
// resolvePriority: devuelve la prioridad explícita del usuario (vacía si no eligió
// ninguna); el engine no aplica sesgos automáticos por género.
// Puente de display: MUSCLE_ES (crudo -> etiqueta), MUSCLE_COLORS (13 hex
// dark-friendly), MUSCLE_CODES (letra por grupo) y muscleDisplayFor(raw) para la
// sub-cabecera agrupada de WeekView y los chips de ExerciseModal. Importa TAXONOMY
// en una sola dirección (exercises.ts no importa muscles.ts — sin ciclos).

import type { MuscleGroup, WorkoutPreferences } from "./types";
import { TAXONOMY } from "./exercises";

export const MUSCLE_LABELS_ES: Record<MuscleGroup, string> = {
  chest: "Pecho",
  back: "Espalda",
  shoulders: "Hombros",
  biceps: "Bíceps",
  triceps: "Tríceps",
  forearms: "Antebrazos",
  quads: "Cuádriceps",
  hamstrings: "Isquiotibiales",
  glutes: "Glúteos",
  calves: "Gemelos",
  abs: "Abdominales",
  traps: "Trapecios",
  "lower-back": "Lumbar",
};

// 13 colores dark-theme-friendly (grado Tailwind-400).
export const MUSCLE_COLORS: Record<MuscleGroup, string> = {
  chest: "#ff6b6b",
  back: "#4ecdc4",
  shoulders: "#ffd93d",
  biceps: "#a78bfa",
  triceps: "#fb923c",
  forearms: "#e879f9",
  quads: "#34d399",
  hamstrings: "#f472b6",
  glutes: "#fbbf24",
  calves: "#22d3ee",
  abs: "#60a5fa",
  traps: "#a3e635",
  "lower-back": "#94a3b8",
};

// Letras de código por grupo, en español: P=Pecho, E=Espalda, H=Hombros, B=Bíceps,
// T=Tríceps, A=Antebrazos, C=Cuádriceps, F=Femoral (isquiotibiales), G=Glúteos,
// S=Sóleo (gemelos), Ab=Abdominales, Tr=Trapecios, L=Lumbar.
export const MUSCLE_CODES: Record<MuscleGroup, string> = {
  chest: "P",
  back: "E",
  shoulders: "H",
  biceps: "B",
  triceps: "T",
  forearms: "A",
  quads: "C",
  hamstrings: "F",
  glutes: "G",
  calves: "S",
  abs: "Ab",
  traps: "Tr",
  "lower-back": "L",
};

// Puente crudo -> etiqueta en español, derivado de la taxonomía del engine (misma
// tabla que usa build-catalog.ts). Los nombres desconocidos caen al crudo en el
// consumidor (muscleDisplayFor).
export const MUSCLE_ES: Record<string, string> = {};
for (const [group, names] of Object.entries(TAXONOMY)) {
  for (const name of names) {
    MUSCLE_ES[name] = MUSCLE_LABELS_ES[group as MuscleGroup];
  }
}

// Resolución de display para un nombre de músculo crudo.
// Mapeado -> { group, label ES, color, code }; sin mapear -> etiqueta cruda con
// color neutro y sin código.
export function muscleDisplayFor(raw: string): {
  group?: MuscleGroup;
  label: string;
  color: string;
  code?: string;
} {
  for (const [group, names] of Object.entries(TAXONOMY)) {
    if (names.includes(raw)) {
      const g = group as MuscleGroup;
      return {
        group: g,
        label: MUSCLE_LABELS_ES[g],
        color: MUSCLE_COLORS[g],
        code: MUSCLE_CODES[g],
      };
    }
  }
  return { label: raw, color: "#8c91a0" };
}

export function resolvePriority(prefs: WorkoutPreferences): MuscleGroup[] {
  return [...prefs.priority];
}