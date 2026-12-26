// lib/__tests__/gym-blocked.test.ts
// Tests for the blocking pipeline — the catalog is
// filtered BEFORE the engine sees it, so a blocked id never reaches generateRoutine
// and cannot resurrect across regenerations.
//
// Pure-pipeline test: applies the exact filter + generateRoutine combination the
// hook uses in toggleBlocked/regenerate (`catalog.filter(e => !blocked.has(e.id))`
// first, then the engine). No React renderer needed — filtering lives
// at the engine boundary.

import { describe, it, expect } from "vitest";
import { generate } from "@/lib/gym/engine";
import type {
  Exercise,
  OverlayEntry,
  Routine,
  WorkoutPreferences,
} from "@/lib/gym/types";

// ---------------------------------------------------------------------------
// Fixtures (same synthetic catalog style as gym-engine.test.ts)
// ---------------------------------------------------------------------------

function mk(id: string, primary: string[]): Exercise {
  return {
    id,
    name: id.replaceAll("_", " "),
    force: null,
    level: "beginner",
    mechanic: null,
    equipment: null,
    primaryMuscles: primary,
    secondaryMuscles: [],
    instructions: ["Do it."],
    category: "strength",
  };
}

const FIXTURE: Exercise[] = [
  mk("chest_press", ["chest"]),
  mk("chest_fly", ["chest"]),
  mk("quad_squat", ["quadriceps"]),
  mk("quad_ext", ["quadriceps"]),
  mk("ham_curl", ["hamstrings"]),
  mk("ham_sl", ["hamstrings"]),
  mk("glut_hip", ["glutes"]),
  mk("glut_lunge", ["glutes"]),
];

const FIXTURE_OVERLAY: OverlayEntry[] = [
  {
    freeExerciseDbId: "chest_press",
    esName: "Press de pecho",
    esMuscleLabels: ["Pecho"],
    sets: 4,
    reps: "10-15",
    exercisedbId: "chest-press",
  },
];

function prefs(overrides: Partial<WorkoutPreferences> = {}): WorkoutPreferences {
  return {
    daysPerWeek: 3,
    split: "ppl",
    priority: [],
    maxSetsPerDay: 20,
    maxReps: 15,
    injuries: [],
    holidayWeekdays: [],
    gymOpenSat: true,
    gymOpenSun: true,
    groupByMuscle: false,
    seed: 1,
    ...overrides,
  };
}

// Misma combinación que el hook: filtrar el catálogo ANTES del engine.
function generateWithBlocked(blockedIds: string[], p: WorkoutPreferences): Routine {
  const blocked = new Set(blockedIds);
  const filtered = FIXTURE.filter((e) => !blocked.has(e.id));
  return generate(p, filtered, FIXTURE_OVERLAY);
}

function exerciseIds(r: Routine): string[] {
  return r.days.flatMap((d) => d.exercises.map((e) => e.exerciseId));
}

function trainingDayIds(r: Routine): string[][] {
  return r.days.filter((d) => d.training).map((d) => d.exercises.map((e) => e.exerciseId));
}

// ---------------------------------------------------------------------------
// Blocked id absent after regeneration
// ---------------------------------------------------------------------------

describe("Blocked id absent after regeneration", () => {
  it("an id that appeared in the routine is absent after blocking + regen", () => {
    const p = prefs();
    const before = generate(p, FIXTURE, FIXTURE_OVERLAY);
    const appeared = exerciseIds(before);
    expect(appeared.length).toBeGreaterThan(0);

    const blockedId = appeared[0];
    const after = generateWithBlocked([blockedId], p);

    expect(exerciseIds(after)).not.toContain(blockedId);
  });

  it("blocking does not leave any training day short", () => {
    const p = prefs();
    const before = generate(p, FIXTURE, FIXTURE_OVERLAY);
    const blockedId = exerciseIds(before)[0];

    const beforeDays = trainingDayIds(before);
    const after = generateWithBlocked([blockedId], p);
    const days = trainingDayIds(after);

    expect(days.length).toBe(beforeDays.length);
    for (let i = 0; i < days.length; i++) {
      // Los días ya vacíos en el fixture sintético no cuentan.
      if (beforeDays[i].length === 0) continue;
      expect(days[i].length, "training day must keep at least one exercise").toBeGreaterThan(0);
      expect(days[i]).not.toContain(blockedId);
    }
  });

  it("removing the id from the blocklist lets it come back (unblock works)", () => {
    const p = prefs();
    const regen = generateWithBlocked(["chest_press"], p);
    expect(exerciseIds(regen)).not.toContain("chest_press");

    const unblocked = generate(p, FIXTURE, FIXTURE_OVERLAY);
    expect(exerciseIds(unblocked)).toContain("chest_press");
  });
});

// ---------------------------------------------------------------------------
// No resurrection across generations
// ---------------------------------------------------------------------------

describe("No resurrection across generations", () => {
  it("a blocked id never appears in any training day across seeds", () => {
    const blockedId = "chest_press";
    for (const seed of [1, 2, 3, 5, 7]) {
      const r = generateWithBlocked([blockedId], prefs({ seed }));
      expect(exerciseIds(r), `seed ${seed}`).not.toContain(blockedId);
    }
  });

  it("the engine still fills the blocked slot from the remaining pool", () => {
    const r = generateWithBlocked(["chest_press"], prefs());
    const chestIds = exerciseIds(r).filter((id) => id.startsWith("chest_"));
    expect(chestIds).toContain("chest_fly");
    expect(chestIds).not.toContain("chest_press");
  });
});