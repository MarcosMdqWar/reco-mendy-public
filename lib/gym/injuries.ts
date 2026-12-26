// lib/gym/injuries.ts
// Registro de lesiones impulsado por datos. Cada InjuryId mapea a un InjuryTag; las
// etiquetas se clasifican desde el nombre del ejercicio. applyInjuries elimina todo
// ejercicio que tenga cualquier etiqueta activa. Los InjuryIds
// desconocidos se ignoran.

import type { Exercise, InjuryId } from "./types";

export type InjuryTag =
  | "knee-dominant"
  | "overhead-dip"
  | "axial-loading-hinge"
  | "heavy-elbow"
  | "barbell-grip";

export const INJURY_TAGS: Record<InjuryId, InjuryTag> = {
  rodilla: "knee-dominant",
  hombro: "overhead-dip",
  "espalda-baja": "axial-loading-hinge",
  codo: "heavy-elbow",
  muneca: "barbell-grip",
};

const TAG_PATTERNS: Record<InjuryTag, RegExp> = {
  "knee-dominant": /squat|lunge|leg press|leg extension|step-?up|sissy|jump/i,
  "overhead-dip": /overhead|military|arnold|handstand|dip|behind/i,
  "axial-loading-hinge": /deadlift|squat|good ?morning|clean|snatch|stiff-?leg|romanian|rdl|jerk|hack/i,
  "heavy-elbow": /curl|skull|french|pushdown|triceps|kickback|dip|close-?grip/i,
  "barbell-grip": /barbell|deadlift|clean|snatch|jerk|ez-?bar|olympic/i,
};

const TAGS: InjuryTag[] = Object.keys(TAG_PATTERNS) as InjuryTag[];

export function tagsFor(ex: Exercise): InjuryTag[] {
  return TAGS.filter((tag) => TAG_PATTERNS[tag].test(ex.name));
}

export function hasTag(ex: Exercise, tag: InjuryTag): boolean {
  return TAG_PATTERNS[tag].test(ex.name);
}

export function applyInjuries(catalog: Exercise[], injuries: InjuryId[]): Exercise[] {
  const active = new Set<InjuryTag>();
  for (const id of injuries) {
    const tag = INJURY_TAGS[id];
    if (tag) active.add(tag);
  }
  if (active.size === 0) return [...catalog];
  return catalog.filter((ex) => !tagsFor(ex).some((t) => active.has(t)));
}

// Cuenta cuántos ejercicios del catálogo excluyen las lesiones activas
// (sin importar el blocklist). Solo lesiones.
export function countExcluded(catalog: Exercise[], injuries: InjuryId[]): number {
  return catalog.length - applyInjuries(catalog, injuries).length;
}