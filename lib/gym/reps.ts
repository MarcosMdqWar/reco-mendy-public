// lib/gym/reps.ts
// Normalización de la cadena de reps. collapseReps colapsa un rango "8-10", "12-15",
// "20-30 seg" o "1-2 min" a su PRIMER número ("8", "12", "20 seg", "1 min"): siempre
// un valor único, nunca un rango. Un valor
// ya único ("10", "15 seg") se devuelve sin cambios. Módulo propio para que engine.ts
// y edits.ts lo importen sin dependencias circulares (igual que muscles.ts/reps helpers).
//
// Idempotente: collapseReps(collapseReps(x)) === collapseReps(x), así que es seguro
// aplicarlo también en la capa de display sobre datos guardados con rangos (legacy).

export function collapseReps(reps: string): string {
  const m = /^(\d+)\s*-\s*(\d+)\s*(seg|min)?$/.exec(reps);
  if (!m) return reps;
  return m[3] ? `${m[1]} ${m[3]}` : m[1];
}