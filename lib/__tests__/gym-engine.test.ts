// lib/__tests__/gym-engine.test.ts
// Tests for lib/gym/engine.ts.
// Most tests use a small synthetic fixture catalog (8 exercises, 4 muscle
// groups); one smoke test runs the real 654-entry vendored catalog + overlay.
//
// The fixture intentionally leaves most split muscle groups (shoulders,
// triceps, back, biceps, traps, forearms, calves, abs) without a pool — the
// engine must skip empty pools instead of failing.

import { describe, it, expect } from "vitest";
import catalog from "@/lib/gym/data/catalog.json";
import overlay from "@/lib/gym/data/overlay.json";
import { generate, MAX_SETS_PER_EXERCISE } from "@/lib/gym/engine";
import type {
  Exercise,
  MuscleGroup,
  OverlayEntry,
  Routine,
  WorkoutPreferences,
} from "@/lib/gym/types";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function mk(id: string, primary: string[], secondary: string[] = []): Exercise {
  return {
    id,
    name: id.replaceAll("_", " "),
    force: null,
    level: "beginner",
    mechanic: null,
    equipment: null,
    primaryMuscles: primary,
    secondaryMuscles: secondary,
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

function exerciseIds(r: Routine): string[] {
  return r.days.flatMap((d) => d.exercises.map((e) => e.exerciseId));
}

function setsPerDay(r: Routine): number[] {
  return r.days.map((d) => d.exercises.reduce((sum, e) => sum + e.sets, 0));
}

function weeklyVolume(r: Routine, muscle: string): number {
  return r.days.reduce(
    (sum, d) =>
      sum +
      d.exercises.reduce(
        (s, e) => s + (e.primaryMuscles.includes(muscle) ? e.sets : 0),
        0,
      ),
    0,
  );
}

const MUSCLES: MuscleGroup[] = [
  "chest",
  "back",
  "shoulders",
  "biceps",
  "triceps",
  "forearms",
  "quads",
  "hamstrings",
  "glutes",
  "calves",
  "abs",
  "traps",
  "lower-back",
];

// ---------------------------------------------------------------------------
// Functional hash excludes display/load toggles
// ---------------------------------------------------------------------------

describe("Functional seed hash (display keys excluded)", () => {
  it("toggling groupByMuscle keeps the same exercise list and order", () => {
    const a = generate(prefs({ seed: 5 }), FIXTURE, FIXTURE_OVERLAY);
    const b = generate(prefs({ seed: 5, groupByMuscle: true }), FIXTURE, FIXTURE_OVERLAY);
    expect(b.days.map((d) => d.exercises)).toEqual(a.days.map((d) => d.exercises));
  });

  it("toggling gymOpenSat/gymOpenSun keeps the same exercises (they only affect holiday shift)", () => {
    const a = generate(prefs({ seed: 5 }), FIXTURE, FIXTURE_OVERLAY);
    const b = generate(
      prefs({ seed: 5, gymOpenSat: false, gymOpenSun: false }),
      FIXTURE,
      FIXTURE_OVERLAY,
    );
    expect(b.days.map((d) => d.exercises)).toEqual(a.days.map((d) => d.exercises));
  });

  it("a functional key (seed) still changes the exercise list", () => {
    const a = generate(prefs({ seed: 1 }), FIXTURE, FIXTURE_OVERLAY);
    const b = generate(prefs({ seed: 2 }), FIXTURE, FIXTURE_OVERLAY);
    expect(b.days.map((d) => d.exercises)).not.toEqual(a.days.map((d) => d.exercises));
  });
});

// ---------------------------------------------------------------------------
// MAX_SETS_PER_EXERCISE cap on extra-set reinforcement
// ---------------------------------------------------------------------------

describe("Extra sets spread across exercises (per-exercise cap)", () => {
  it("no exercise exceeds MAX_SETS_PER_EXERCISE with explicit priority + high maxSetsPerDay", () => {
    const r = generate(
      prefs({ priority: ["chest", "back", "quads"], maxSetsPerDay: 20 }),
      catalog as Exercise[],
      overlay as OverlayEntry[],
    );
    for (const day of r.days) {
      for (const e of day.exercises) {
        expect(e.sets, `day ${day.dayIndex} / ${e.exerciseId}`).toBeLessThanOrEqual(
          MAX_SETS_PER_EXERCISE,
        );
      }
    }
  });

  it("spreads priority extra sets across existing exercises instead of piling them on one", () => {
    // Fixture: solo 2 ejercicios de pecho. Con priority chest + PPL, el slot diario
    // toma UNO; el refuerzo extra debe topar ese ejercicio a MAX y descartar el resto,
    // no crear una pila de 8-10 sets en un único ejercicio.
    const r = generate(
      prefs({ priority: ["chest"], maxSetsPerDay: 20 }),
      FIXTURE,
      FIXTURE_OVERLAY,
    );
    for (const day of r.days) {
      for (const e of day.exercises) {
        expect(e.sets, `day ${day.dayIndex} / ${e.exerciseId}`).toBeLessThanOrEqual(
          MAX_SETS_PER_EXERCISE,
        );
      }
    }
    // El día push (día 0) debe tener el ejercicio de pecho al tope exacto, no más.
    const pushChest = r.days[0].exercises.filter((e) => e.primaryMuscles.includes("chest"));
    expect(pushChest.length).toBeGreaterThan(0);
    expect(pushChest[0].sets).toBe(MAX_SETS_PER_EXERCISE);
  });

  it("adds ONE new exercise (clamped) when the priority muscle is absent from the day", () => {
    // Día pull no tiene slot de pecho; el refuerzo agrega un único ejercicio topado.
    const r = generate(prefs({ priority: ["chest"] }), FIXTURE, FIXTURE_OVERLAY);
    const pullDay = r.days[2];
    const chest = pullDay.exercises.filter((e) => e.primaryMuscles.includes("chest"));
    expect(chest.length).toBeLessThanOrEqual(1);
    for (const e of chest) {
      expect(e.sets).toBeLessThanOrEqual(MAX_SETS_PER_EXERCISE);
    }
  });
});

// ---------------------------------------------------------------------------
// Determinism
// ---------------------------------------------------------------------------

describe("Determinism", () => {
  it("returns deep-equal routines for identical prefs + data", () => {
    const p = prefs();
    const a = generate(p, FIXTURE, FIXTURE_OVERLAY);
    const b = generate(p, FIXTURE, FIXTURE_OVERLAY);
    expect(b).toEqual(a);
  });

  it("always produces a full 7-day Monday-first week", () => {
    const r = generate(prefs(), FIXTURE, FIXTURE_OVERLAY);
    expect(r.days.length).toBe(7);
    expect(r.days.map((d) => d.dayIndex)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(r.meta).toEqual({ split: "ppl", daysPerWeek: 3, seed: 1 });
  });
});

// ---------------------------------------------------------------------------
// Seeded variety
// ---------------------------------------------------------------------------

describe("Seeded variety", () => {
  it("changes exercise order but keeps volume caps when seed changes", () => {
    const a = generate(prefs({ seed: 1 }), FIXTURE, FIXTURE_OVERLAY);
    const b = generate(prefs({ seed: 2 }), FIXTURE, FIXTURE_OVERLAY);

    expect(exerciseIds(a)).not.toEqual(exerciseIds(b));
    expect(setsPerDay(b)).toEqual(setsPerDay(a));
  });
});

// ---------------------------------------------------------------------------
// Max sets per day
// ---------------------------------------------------------------------------

describe("Volume caps", () => {
  it("never exceeds maxSetsPerDay (20) on any day", () => {
    const r = generate(
      prefs({ maxSetsPerDay: 20 }),
      FIXTURE,
      FIXTURE_OVERLAY,
    );
    for (const day of r.days) {
      const total = day.exercises.reduce((s, e) => s + e.sets, 0);
      expect(total, `day ${day.dayIndex}`).toBeLessThanOrEqual(20);
    }
  });
});

// ---------------------------------------------------------------------------
// Priority fills allotted weekly slots
// ---------------------------------------------------------------------------

describe("Priority volume", () => {
  it("fills every allotted slot of the priority muscle", () => {
    const r = generate(
      prefs({ priority: ["glutes"] }),
      FIXTURE,
      FIXTURE_OVERLAY,
    );
    // PPL allots glutes 2 slots on the legs day (template).
    expect(weeklyVolume(r, "glutes")).toBeGreaterThanOrEqual(2);
  });
});

// ---------------------------------------------------------------------------
// Cap diario de series
// ---------------------------------------------------------------------------

describe("daily set cap", () => {
  it("respects the 20-set daily cap on every day", () => {
    const r = generate(
      prefs({ maxSetsPerDay: 20 }),
      catalog as Exercise[],
      overlay as OverlayEntry[],
    );
    for (const day of r.days) {
      const total = day.exercises.reduce((s, e) => s + e.sets, 0);
      expect(total, `day ${day.dayIndex}`).toBeLessThanOrEqual(20);
    }
  });
});

describe("Explicit priority dominates", () => {
  it("makes arms (biceps + triceps) dominate", () => {
    const r = generate(
      prefs({
        priority: ["biceps", "triceps"],
        maxSetsPerDay: 20,
      }),
      catalog as Exercise[],
      overlay as OverlayEntry[],
    );

    const arms = weeklyVolume(r, "biceps") + weeklyVolume(r, "triceps");
    const maxOther = Math.max(
      ...MUSCLES.filter((m) => m !== "biceps" && m !== "triceps").map((m) => weeklyVolume(r, m)),
    );

    expect(arms).toBeGreaterThan(0);
    expect(arms).toBeGreaterThan(maxOther);
  });
});

// ---------------------------------------------------------------------------
// Split day shapes
// ---------------------------------------------------------------------------

describe("PPL 3 days spread to Lun/Mié/Vie", () => {
  it("produces 3 training days on dayIndexes [0, 2, 4] + 4 rest days", () => {
    const r = generate(prefs({ split: "ppl", daysPerWeek: 3 }), FIXTURE, FIXTURE_OVERLAY);
    const training = r.days.filter((d) => d.training);
    const rest = r.days.filter((d) => !d.training);

    expect(training.length).toBe(3);
    expect(training.map((d) => d.dayIndex)).toEqual([0, 2, 4]);

    expect(rest.length).toBe(4);
    expect(rest.map((d) => d.dayIndex)).toEqual([1, 3, 5, 6]);
    expect(rest.every((d) => d.label === "Descanso")).toBe(true);
    expect(rest.every((d) => d.exercises.length === 0)).toBe(true);
  });

  it("keeps template order on spread days: Push@0, Pull@2, Legs@4", () => {
    const r = generate(prefs({ split: "ppl", daysPerWeek: 3 }), FIXTURE, FIXTURE_OVERLAY);
    const labels = r.days.filter((d) => d.training).map((d) => d.label);
    expect(labels).toEqual(["Pecho", "Espalda", "Cuádriceps"]);
  });

  it("is deterministic across seeds: training days stay on [0, 2, 4]", () => {
    for (const seed of [1, 2, 7]) {
      const r = generate(prefs({ split: "ppl", daysPerWeek: 3, seed }), FIXTURE, FIXTURE_OVERLAY);
      expect(r.days.filter((d) => d.training).map((d) => d.dayIndex)).toEqual([0, 2, 4]);
    }
  });
});

describe("Full Body 2 days", () => {
  it("produces 2 training days on [0, 3] + 5 rest days", () => {
    const r = generate(
      prefs({ split: "full-body", daysPerWeek: 2 }),
      FIXTURE,
      FIXTURE_OVERLAY,
    );
    const training = r.days.filter((d) => d.training);
    const rest = r.days.filter((d) => !d.training);

    expect(training.length).toBe(2);
    expect(training.map((d) => d.dayIndex)).toEqual([0, 3]);
    expect(rest.length).toBe(5);
    expect(rest.map((d) => d.dayIndex)).toEqual([1, 2, 4, 5, 6]);
    expect(rest.every((d) => d.label === "Descanso")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Bonus — display name resolution and rep clamping
// ---------------------------------------------------------------------------

describe("display name + reps", () => {
  it("uses the Spanish overlay name and clamps collapsed reps by maxReps", () => {
    const r = generate(
      prefs({ maxReps: 10 }),
      FIXTURE,
      FIXTURE_OVERLAY,
    );
    const press = r.days
      .flatMap((d) => d.exercises)
      .find((e) => e.exerciseId === "chest_press");
    expect(press).toBeDefined();
    expect(press!.esName).toBe("Press de pecho");
    // "10-15" -> "10" (collapsed) y el cap por maxReps=10 lo deja en "10".
    expect(press!.reps).toBe("10");
  });

  it("falls back to the English name when no overlay entry exists", () => {
    const r = generate(prefs({ seed: 4 }), FIXTURE, FIXTURE_OVERLAY);
    const noOverlay = r.days
      .flatMap((d) => d.exercises)
      .find((e) => e.exerciseId !== "chest_press");
    expect(noOverlay).toBeDefined();
    expect(noOverlay!.esName).toBe(noOverlay!.exerciseId.replaceAll("_", " "));
  });
});