// lib/gym/splits.ts
// Plantillas de split: día -> [{muscle, slots}]. Rangos:
// PPL 3..3, Full Body 2..3, Upper/Lower 4..4, Push/Pull 3..5, Bro 5..5.
// clampDaysPerWeek ajusta los días al rango del split y NUNCA da error;
// el flag `clamped` impulsa el aviso de la UI.

import type { MuscleGroup, SplitType } from "./types";

type Slot = { muscle: MuscleGroup; slots: number };

const PUSH_DAY: Slot[] = [
  { muscle: "chest", slots: 4 },
  { muscle: "shoulders", slots: 3 },
  { muscle: "triceps", slots: 2 },
];

const PULL_DAY: Slot[] = [
  { muscle: "back", slots: 4 },
  { muscle: "biceps", slots: 3 },
  { muscle: "traps", slots: 1 },
  { muscle: "forearms", slots: 1 },
];

const LEGS_DAY: Slot[] = [
  { muscle: "quads", slots: 4 },
  { muscle: "hamstrings", slots: 2 },
  { muscle: "glutes", slots: 2 },
  { muscle: "calves", slots: 1 },
];

const FULL_BODY_DAY: Slot[] = [
  { muscle: "chest", slots: 2 },
  { muscle: "back", slots: 2 },
  { muscle: "shoulders", slots: 1 },
  { muscle: "quads", slots: 2 },
  { muscle: "hamstrings", slots: 1 },
  { muscle: "glutes", slots: 1 },
  { muscle: "biceps", slots: 1 },
  { muscle: "triceps", slots: 1 },
  { muscle: "abs", slots: 1 },
];

const UPPER_A_DAY: Slot[] = [
  { muscle: "chest", slots: 3 },
  { muscle: "back", slots: 3 },
  { muscle: "shoulders", slots: 2 },
  { muscle: "biceps", slots: 2 },
  { muscle: "triceps", slots: 2 },
];

const LOWER_A_DAY: Slot[] = [
  { muscle: "quads", slots: 4 },
  { muscle: "hamstrings", slots: 2 },
  { muscle: "glutes", slots: 2 },
  { muscle: "calves", slots: 2 },
  { muscle: "abs", slots: 1 },
];

const UPPER_B_DAY: Slot[] = [
  { muscle: "back", slots: 3 },
  { muscle: "chest", slots: 3 },
  { muscle: "shoulders", slots: 2 },
  { muscle: "triceps", slots: 2 },
  { muscle: "biceps", slots: 2 },
];

const LOWER_B_DAY: Slot[] = [
  { muscle: "hamstrings", slots: 3 },
  { muscle: "quads", slots: 3 },
  { muscle: "glutes", slots: 2 },
  { muscle: "calves", slots: 1 },
  { muscle: "abs", slots: 1 },
];

export const SPLIT_TEMPLATES: Record<SplitType, Record<number, Slot[][]>> = {
  ppl: { 3: [PUSH_DAY, PULL_DAY, LEGS_DAY] },
  "full-body": {
    2: [[...FULL_BODY_DAY], [...FULL_BODY_DAY]],
    3: [[...FULL_BODY_DAY], [...FULL_BODY_DAY], [...FULL_BODY_DAY]],
  },
  "upper-lower": {
    4: [UPPER_A_DAY, LOWER_A_DAY, UPPER_B_DAY, LOWER_B_DAY],
  },
  "push-pull": {
    3: [[...PUSH_DAY], [...PULL_DAY], [...LEGS_DAY]],
    4: [[...PUSH_DAY], [...PULL_DAY], [...LEGS_DAY], [...PUSH_DAY]],
    5: [[...PUSH_DAY], [...PULL_DAY], [...LEGS_DAY], [...PUSH_DAY], [...PULL_DAY]],
  },
  bro: {
    5: [
      [
        { muscle: "chest", slots: 5 },
        { muscle: "triceps", slots: 2 },
      ],
      [
        { muscle: "back", slots: 5 },
        { muscle: "biceps", slots: 2 },
      ],
      [
        { muscle: "shoulders", slots: 4 },
        { muscle: "traps", slots: 2 },
        { muscle: "abs", slots: 1 },
      ],
      [
        { muscle: "quads", slots: 3 },
        { muscle: "hamstrings", slots: 2 },
        { muscle: "glutes", slots: 1 },
        { muscle: "calves", slots: 1 },
      ],
      [
        { muscle: "biceps", slots: 3 },
        { muscle: "triceps", slots: 3 },
        { muscle: "forearms", slots: 1 },
      ],
    ],
  },
};

export const SPLIT_RANGES: Record<SplitType, { min: number; max: number }> = {
  ppl: { min: 3, max: 3 },
  "full-body": { min: 2, max: 3 },
  "upper-lower": { min: 4, max: 4 },
  "push-pull": { min: 3, max: 5 },
  bro: { min: 5, max: 5 },
};

export function clampDaysPerWeek(split: SplitType, days: number): { days: number; clamped: boolean } {
  const { min, max } = SPLIT_RANGES[split];
  const clamped = days < min || days > max;
  return { days: Math.min(Math.max(days, min), max), clamped };
}

// Distribución de días de entrenamiento: devuelve un array de 7 posiciones
// donde cada elemento es el índice de plantilla a usar ese día, o -1 para
// descanso. PPL a 3 días entrena Lun/Mié/Vie (índices 0, 2, 4) — Push@0, Pull@2,
// Legs@4 — para que todo día de entrenamiento tenga descanso al día siguiente.
// Los splits largos (full-body 3, upper-lower 4, push-pull 4/5, bro 5) usan
// patrones explícitos NO consecutivos para no encadenar jornadas sin descanso:
//   full-body 2   [0,-1,-1,1,-1,-1,-1]  Lun/Jue
//   full-body 3   [0,-1,1,-1,2,-1,-1]   Lun/Mié/Vie (igual que PPL-3)
//   upper-lower 4 [0,1,-1,2,3,-1,-1]    Lun/Mar/Jue/Vie
//   push-pull 4   [0,1,-1,2,3,-1,-1]    Lun/Mar/Jue/Vie
//   push-pull 5   [0,1,2,-1,3,4,-1]     Lun/Mar/Mié/Vie/Sáb
//   bro 5         [0,1,2,-1,3,4,-1]     Lun/Mar/Mié/Vie/Sáb
// PPL-3 queda EXACTAMENTE como está. Las combinaciones no listadas conservan el
// patrón consecutivo [0..n-1]. Deriva únicamente de split + days (ambos en
// canonicalJson del engine) -> determinista, seed intacto. Nunca lanza y siempre
// devuelve 7 posiciones (defensivo ante días fuera de rango).
export function spreadTrainingDays(split: SplitType, days: number): number[] {
  const spread = new Array<number>(7).fill(-1);
  if (split === "ppl" && days === 3) {
    spread[0] = 0;
    spread[2] = 1;
    spread[4] = 2;
    return spread;
  }
  const EXPLICIT_PATTERNS: Record<string, number[]> = {
    "full-body|2": [0, -1, -1, 1, -1, -1, -1],
    "full-body|3": [0, -1, 1, -1, 2, -1, -1],
    "upper-lower|4": [0, 1, -1, 2, 3, -1, -1],
    "push-pull|4": [0, 1, -1, 2, 3, -1, -1],
    "push-pull|5": [0, 1, 2, -1, 3, 4, -1],
    "bro|5": [0, 1, 2, -1, 3, 4, -1],
  };
  const pattern = EXPLICIT_PATTERNS[`${split}|${days}`];
  if (pattern) return [...pattern];
  const n = Math.min(Math.max(days, 0), 7);
  for (let i = 0; i < n; i++) spread[i] = i;
  return spread;
}