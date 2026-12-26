// lib/category-access.ts
// Regla de acceso por rol a las categorías (RNF-7).
// Single source of truth for category access — shared by the home grid
// (app/HomeClient.tsx) and the phase-gated pages (gym, música).
//
// Rule: a category with a `phase` ribbon is under trial and is PRO-only,
// regardless of any declared `minRole`. Otherwise `minRole` (null | mid | pro)
// sets the minimum tier.

export type Tier = "free" | "mid" | "pro";
export type MinRole = "mid" | "pro";

// Roles que pueden acceder a cada minRole (la card define el mínimo; acá el
// mapa de acceso).
export const ROLE_ACCESS: Record<MinRole, Tier[]> = {
  mid: ["mid", "pro"],
  pro: ["pro"],
};

export function normalizeTier(role: string | null | undefined): Tier {
  const r = (role ?? "").toLowerCase();
  return r === "mid" || r === "pro" ? r : "free";
}

/**
 * Testing-phase categories are PRO-only: the `phase` ribbon means the feature
 * is under trial. Any other category keeps its declared minRole.
 */
export function effectiveMinRole(card: {
  minRole?: string | null;
  phase?: string | null;
}): MinRole | null {
  if (card.phase) return "pro";
  return card.minRole === "mid" || card.minRole === "pro" ? card.minRole : null;
}

export function canAccess(
  minRole: MinRole | null | undefined,
  role: string | null | undefined
): boolean {
  if (!minRole) return true;
  return ROLE_ACCESS[minRole].includes(normalizeTier(role));
}
