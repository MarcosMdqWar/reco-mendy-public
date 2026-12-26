// lib/__tests__/gym-injuries.test.ts
// Tests for applyInjuries / countExcluded against the real vendored catalog:
// knee excludes knee-dominant work, multiple injuries combine, and unknown
// injury ids are ignored.

import { describe, it, expect } from "vitest";
import catalog from "@/lib/gym/data/catalog.json";
import { applyInjuries, countExcluded, hasTag, INJURY_TAGS } from "@/lib/gym/injuries";
import type { Exercise, InjuryId } from "@/lib/gym/types";

const pool = catalog as Exercise[];

describe("applyInjuries — knee", () => {
  it("filters out every knee-dominant exercise", () => {
    const filtered = applyInjuries(pool, ["rodilla"]);
    expect(filtered.length).toBeLessThan(pool.length);
    expect(filtered.every((ex) => !hasTag(ex, INJURY_TAGS.rodilla))).toBe(true);
  });

  it("removes a known knee-dominant exercise but keeps non-knee work", () => {
    const filtered = applyInjuries(pool, ["rodilla"]);
    expect(filtered.some((ex) => ex.id === "Barbell_Squat")).toBe(false);
    expect(filtered.some((ex) => ex.id === "Ab_Crunch_Machine")).toBe(true);
    // Shoulder injury is NOT active here, so overhead work must survive.
    expect(filtered.some((ex) => ex.id === "Arnold_Dumbbell_Press")).toBe(true);
  });
});

describe("applyInjuries — union", () => {
  it("removes exercises tagged by either injury", () => {
    const filtered = applyInjuries(pool, ["rodilla", "hombro"]);
    expect(filtered.every((ex) => !hasTag(ex, "knee-dominant") && !hasTag(ex, "overhead-dip"))).toBe(
      true,
    );
    expect(filtered.some((ex) => ex.id === "Barbell_Squat")).toBe(false);
    expect(filtered.some((ex) => ex.id === "Arnold_Dumbbell_Press")).toBe(false);
    expect(filtered.some((ex) => ex.id === "Ab_Crunch_Machine")).toBe(true);
  });
});

describe("applyInjuries — unknown ids ignored", () => {
  it("ignores unknown injury ids and returns the same pool as the known subset", () => {
    const base = applyInjuries(pool, ["rodilla"]);
    const withUnknown = applyInjuries(pool, ["rodilla", "tobillo" as InjuryId]);
    expect(withUnknown).toEqual(base);
  });

  it("returns an unchanged pool when no injuries are active", () => {
    expect(applyInjuries(pool, [])).toEqual(pool);
  });
});

describe("catalog sanity", () => {
  it("actually contains exercises that the injury filter will remove", () => {
    expect(pool.some((ex) => hasTag(ex, "knee-dominant"))).toBe(true);
    expect(pool.some((ex) => hasTag(ex, "overhead-dip"))).toBe(true);
  });
});

// countExcluded

const baseExercise = (over: Partial<Exercise>): Exercise => ({
  id: "x",
  name: "x",
  force: null,
  level: "beginner",
  mechanic: null,
  equipment: null,
  primaryMuscles: [],
  secondaryMuscles: [],
  instructions: [],
  category: "strength",
  ...over,
});

describe("countExcluded", () => {
  it("returns 0 when no injuries are active", () => {
    expect(countExcluded(pool, [])).toBe(0);
  });

  it("matches applyInjuries difference on the real catalog (partial exclusion)", () => {
    const n = countExcluded(pool, ["rodilla"]);
    expect(n).toBe(pool.length - applyInjuries(pool, ["rodilla"]).length);
    expect(n).toBeGreaterThan(0);
  });

  it("counts the full pool when every exercise is excluded (full exclusion)", () => {
    const tiny: Exercise[] = [
      baseExercise({ id: "a", name: "Barbell Squat" }),
      baseExercise({ id: "b", name: "Leg Press" }),
    ];
    expect(countExcluded(tiny, ["rodilla"])).toBe(tiny.length);
  });

  it("counts only the matching subset in a mixed pool (partial)", () => {
    const tiny: Exercise[] = [
      baseExercise({ id: "a", name: "Barbell Squat" }), // knee-dominant -> excluido
      baseExercise({ id: "b", name: "Ab Crunch Machine" }), // no match -> queda
    ];
    expect(countExcluded(tiny, ["rodilla"])).toBe(1);
  });

  it("returns 0 when injuries match nothing in the pool", () => {
    const tiny: Exercise[] = [baseExercise({ id: "a", name: "Ab Crunch Machine" })];
    expect(countExcluded(tiny, ["rodilla"])).toBe(0);
  });

  it("never throws even when injuries exclude every candidate", () => {
    const tiny: Exercise[] = [baseExercise({ id: "a", name: "Barbell Squat" })];
    expect(() => countExcluded(tiny, ["rodilla", "hombro", "espalda-baja"])).not.toThrow();
    expect(countExcluded(tiny, ["rodilla", "hombro", "espalda-baja"])).toBe(1);
  });
});