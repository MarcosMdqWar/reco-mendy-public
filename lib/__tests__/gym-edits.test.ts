// lib/__tests__/gym-edits.test.ts
// Pruebas de las primitivas puras de edición de ejercicios:
// moveExercise / removeExercise / addExerciseToDay / catalogExerciseToRoutine /
// updateExerciseSetsReps / setsByMuscleGroup. Mismo patrón que gym-reorder.test.ts:
// fixtures + asserts de inmutabilidad + guards de bordes.

import { describe, it, expect } from "vitest";
import {
  addExerciseToDay,
  catalogExerciseToRoutine,
  DEFAULT_MANUAL_REPS,
  DEFAULT_MANUAL_SETS,
  MANUAL_LABEL,
  moveExercise,
  moveExerciseToIndex,
  removeExercise,
  reorderExercise,
  updateExerciseSetsReps,
} from "@/lib/gym/edits";
import { setsByMuscleGroup } from "@/lib/gym/sets";
import type { Exercise, OverlayEntry, Routine, RoutineExercise } from "@/lib/gym/types";

function makeExercise(
  id: string,
  esName: string,
  sets = 3,
  primaryMuscles: string[] = ["chest"],
): RoutineExercise {
  return {
    exerciseId: id,
    esName,
    sets,
    reps: "8-12",
    primaryMuscles,
    equipment: null,
    instructions: [],
  };
}

function makeRoutine(): Routine {
  return {
    days: [
      { dayIndex: 0, label: "Push", training: true, exercises: [makeExercise("push-1", "Press banca")] },
      { dayIndex: 1, label: "Descanso", training: false, exercises: [] },
      { dayIndex: 2, label: "Pull", training: true, exercises: [makeExercise("pull-1", "Dominadas")] },
      { dayIndex: 3, label: "Descanso", training: false, exercises: [] },
      { dayIndex: 4, label: "Legs", training: true, exercises: [makeExercise("legs-1", "Sentadilla")] },
      { dayIndex: 5, label: "Descanso", training: false, exercises: [] },
      { dayIndex: 6, label: "Descanso", training: false, exercises: [] },
    ],
    meta: { split: "ppl", daysPerWeek: 3, seed: 1 },
  };
}

const dayByIndex = (routine: Routine, index: number) =>
  routine.days.find((d) => d.dayIndex === index)!;

describe("moveExercise", () => {
  it("moves the exercise from the source day to the end of the target day", () => {
    const moved = moveExercise(makeRoutine(), 0, 2, "push-1");
    expect(dayByIndex(moved, 0).exercises.map((e) => e.exerciseId)).toEqual([]);
    expect(dayByIndex(moved, 2).exercises.map((e) => e.exerciseId)).toEqual(["pull-1", "push-1"]);
  });

  it("drops onto a rest day convert it to a training day with the manual label", () => {
    const moved = moveExercise(makeRoutine(), 0, 1, "push-1");
    const target = dayByIndex(moved, 1);
    expect(target.training).toBe(true);
    expect(target.label).toBe(MANUAL_LABEL);
    expect(target.exercises.map((e) => e.exerciseId)).toEqual(["push-1"]);
  });

  it("keeps the source day's training flag and label when it becomes empty", () => {
    const moved = moveExercise(makeRoutine(), 0, 2, "push-1");
    const source = dayByIndex(moved, 0);
    expect(source.training).toBe(true);
    expect(source.label).toBe("Push");
    expect(source.exercises).toEqual([]);
  });

  it("is a no-op for a same-day drop", () => {
    const moved = moveExercise(makeRoutine(), 0, 0, "push-1");
    expect(dayByIndex(moved, 0).exercises.map((e) => e.exerciseId)).toEqual(["push-1"]);
  });

  it("is a no-op when the exercise id is not in the source day", () => {
    const moved = moveExercise(makeRoutine(), 0, 2, "unknown");
    expect(dayByIndex(moved, 0).exercises.map((e) => e.exerciseId)).toEqual(["push-1"]);
    expect(dayByIndex(moved, 2).exercises.map((e) => e.exerciseId)).toEqual(["pull-1"]);
  });

  it("is a no-op when indices are out of range", () => {
    const moved = moveExercise(makeRoutine(), 0, 7, "push-1");
    expect(dayByIndex(moved, 0).exercises.map((e) => e.exerciseId)).toEqual(["push-1"]);
  });

  it("does not mutate the input routine", () => {
    const routine = makeRoutine();
    const before = JSON.stringify(routine);
    moveExercise(routine, 0, 2, "push-1");
    expect(JSON.stringify(routine)).toBe(before);
  });
});

describe("reorderExercise (within-day reorder)", () => {
  // Día 0 con N ejercicios en orden de ids.
  function routineWithDay(ids: string[]): Routine {
    const r = makeRoutine();
    r.days[0].exercises = ids.map((id) => makeExercise(id, `Ej ${id}`));
    return r;
  }

  const ids = (r: Routine, day: number) => dayByIndex(r, day).exercises.map((e) => e.exerciseId);

  it("moves an exercise UP (lower index), shifting the others down", () => {
    const moved = reorderExercise(routineWithDay(["a", "b", "c"]), 0, 2, 0);
    expect(ids(moved, 0)).toEqual(["c", "a", "b"]);
  });

  it("moves an exercise DOWN (higher index), shifting the others up", () => {
    const moved = reorderExercise(routineWithDay(["a", "b", "c"]), 0, 0, 2);
    expect(ids(moved, 0)).toEqual(["b", "c", "a"]);
  });

  it("allows a drop at the end (toIndex === length)", () => {
    const moved = reorderExercise(routineWithDay(["a", "b", "c"]), 0, 0, 3);
    expect(ids(moved, 0)).toEqual(["b", "c", "a"]);
  });

  it("is a no-op for the same index", () => {
    const moved = reorderExercise(routineWithDay(["a", "b", "c"]), 0, 1, 1);
    expect(ids(moved, 0)).toEqual(["a", "b", "c"]);
  });

  it("is a no-op when fromIndex is out of range", () => {
    const moved = reorderExercise(routineWithDay(["a", "b", "c"]), 0, 5, 0);
    expect(ids(moved, 0)).toEqual(["a", "b", "c"]);
  });

  it("is a no-op when toIndex is out of range", () => {
    const moved = reorderExercise(routineWithDay(["a", "b", "c"]), 0, 0, 9);
    expect(ids(moved, 0)).toEqual(["a", "b", "c"]);
  });

  it("is a no-op for an unknown day", () => {
    const moved = reorderExercise(routineWithDay(["a", "b", "c"]), 9, 0, 2);
    expect(ids(moved, 0)).toEqual(["a", "b", "c"]);
  });

  it("does not mutate the input routine", () => {
    const routine = routineWithDay(["a", "b", "c"]);
    const before = JSON.stringify(routine);
    reorderExercise(routine, 0, 0, 2);
    expect(JSON.stringify(routine)).toBe(before);
  });
});

describe("moveExerciseToIndex (cross-day drop at a position)", () => {
  it("inserts the exercise at a specific index of the target day", () => {
    const moved = moveExerciseToIndex(makeRoutine(), 0, 2, "push-1", 0);
    expect(dayByIndex(moved, 0).exercises.map((e) => e.exerciseId)).toEqual([]);
    expect(dayByIndex(moved, 2).exercises.map((e) => e.exerciseId)).toEqual(["push-1", "pull-1"]);
  });

  it("converts a rest day into a training day with the manual label", () => {
    const moved = moveExerciseToIndex(makeRoutine(), 0, 1, "push-1", 0);
    const target = dayByIndex(moved, 1);
    expect(target.training).toBe(true);
    expect(target.label).toBe(MANUAL_LABEL);
    expect(target.exercises.map((e) => e.exerciseId)).toEqual(["push-1"]);
  });

  it("is a no-op for a same-day drop (reorderExercise handles that)", () => {
    const moved = moveExerciseToIndex(makeRoutine(), 0, 0, "push-1", 0);
    expect(dayByIndex(moved, 0).exercises.map((e) => e.exerciseId)).toEqual(["push-1"]);
  });

  it("clamps an out-of-range toIndex to the array bounds", () => {
    const appended = moveExerciseToIndex(makeRoutine(), 0, 2, "push-1", 9);
    expect(dayByIndex(appended, 2).exercises.map((e) => e.exerciseId)).toEqual(["pull-1", "push-1"]);
    const prepended = moveExerciseToIndex(makeRoutine(), 0, 2, "push-1", -1);
    expect(dayByIndex(prepended, 2).exercises.map((e) => e.exerciseId)).toEqual(["push-1", "pull-1"]);
  });

  it("is a no-op when the exercise id is not in the source day", () => {
    const moved = moveExerciseToIndex(makeRoutine(), 0, 2, "unknown", 0);
    expect(dayByIndex(moved, 0).exercises.map((e) => e.exerciseId)).toEqual(["push-1"]);
    expect(dayByIndex(moved, 2).exercises.map((e) => e.exerciseId)).toEqual(["pull-1"]);
  });

  it("does not mutate the input routine", () => {
    const routine = makeRoutine();
    const before = JSON.stringify(routine);
    moveExerciseToIndex(routine, 0, 2, "push-1", 0);
    expect(JSON.stringify(routine)).toBe(before);
  });
});

describe("removeExercise (x button)", () => {
  it("removes the exercise by id from the given day", () => {
    const removed = removeExercise(makeRoutine(), 2, "pull-1");
    expect(dayByIndex(removed, 2).exercises).toEqual([]);
  });

  it("keeps the day's training flag and label with 0 exercises (re-add via +)", () => {
    const removed = removeExercise(makeRoutine(), 2, "pull-1");
    const day = dayByIndex(removed, 2);
    expect(day.training).toBe(true);
    expect(day.label).toBe("Pull");
  });

  it("is a no-op for an unknown exercise id", () => {
    const removed = removeExercise(makeRoutine(), 2, "unknown");
    expect(dayByIndex(removed, 2).exercises.map((e) => e.exerciseId)).toEqual(["pull-1"]);
  });

  it("does not mutate the input routine", () => {
    const routine = makeRoutine();
    const before = JSON.stringify(routine);
    removeExercise(routine, 2, "pull-1");
    expect(JSON.stringify(routine)).toBe(before);
  });
});

describe("updateExerciseSetsReps (✎ editar series y repeticiones)", () => {
  it("changes sets and reps of the exercise in the given day, keeping other days intact", () => {
    const updated = updateExerciseSetsReps(makeRoutine(), 0, "push-1", 5, "10");
    const ex = dayByIndex(updated, 0).exercises[0];
    expect(ex.sets).toBe(5);
    expect(ex.reps).toBe("10");
    // El resto de los días queda intacto.
    expect(dayByIndex(updated, 2).exercises.map((e) => e.exerciseId)).toEqual(["pull-1"]);
    expect(dayByIndex(updated, 4).exercises.map((e) => e.exerciseId)).toEqual(["legs-1"]);
    expect(dayByIndex(updated, 2).exercises[0].sets).toBe(3);
  });

  it("does not mutate the input routine", () => {
    const routine = makeRoutine();
    const before = JSON.stringify(routine);
    updateExerciseSetsReps(routine, 0, "push-1", 5, "10");
    expect(JSON.stringify(routine)).toBe(before);
  });

  it("collapses a reps range to a single value (same rule as the rest)", () => {
    const updated = updateExerciseSetsReps(makeRoutine(), 0, "push-1", 4, "10-12");
    expect(dayByIndex(updated, 0).exercises[0].reps).toBe("10");
  });

  it("keeps single reps values and supports seg/min suffixes", () => {
    const withSeg = updateExerciseSetsReps(makeRoutine(), 0, "push-1", 3, "20-30 seg");
    expect(dayByIndex(withSeg, 0).exercises[0].reps).toBe("20 seg");
    const withMin = updateExerciseSetsReps(makeRoutine(), 0, "push-1", 3, "1-2 min");
    expect(dayByIndex(withMin, 0).exercises[0].reps).toBe("1 min");
  });

  it("clamps sets below 1 to 1", () => {
    const zero = updateExerciseSetsReps(makeRoutine(), 0, "push-1", 0, "8");
    expect(dayByIndex(zero, 0).exercises[0].sets).toBe(1);
    const negative = updateExerciseSetsReps(makeRoutine(), 0, "push-1", -3, "8");
    expect(dayByIndex(negative, 0).exercises[0].sets).toBe(1);
  });

  it("clamps NaN sets to 1", () => {
    const updated = updateExerciseSetsReps(makeRoutine(), 0, "push-1", NaN, "8");
    expect(dayByIndex(updated, 0).exercises[0].sets).toBe(1);
  });

  it("is a no-op for an unknown exercise id", () => {
    const updated = updateExerciseSetsReps(makeRoutine(), 0, "unknown", 5, "10");
    expect(dayByIndex(updated, 0).exercises[0].sets).toBe(3);
    expect(dayByIndex(updated, 0).exercises[0].reps).toBe("8-12");
    expect(dayByIndex(updated, 0).exercises.map((e) => e.exerciseId)).toEqual(["push-1"]);
  });

  it("is a no-op for an unknown day index", () => {
    const updated = updateExerciseSetsReps(makeRoutine(), 9, "push-1", 5, "10");
    expect(dayByIndex(updated, 0).exercises[0].sets).toBe(3);
    expect(dayByIndex(updated, 0).exercises[0].reps).toBe("8-12");
  });

  it("keeps the day's training flag and label", () => {
    const updated = updateExerciseSetsReps(makeRoutine(), 2, "pull-1", 4, "6");
    const day = dayByIndex(updated, 2);
    expect(day.training).toBe(true);
    expect(day.label).toBe("Pull");
  });
});

describe("addExerciseToDay (+ button)", () => {
  it("appends the exercise to the end of a training day", () => {
    const added = addExerciseToDay(makeRoutine(), 0, makeExercise("push-2", "Aperturas"));
    expect(dayByIndex(added, 0).exercises.map((e) => e.exerciseId)).toEqual(["push-1", "push-2"]);
  });

  it("converts a rest day into a training day with the manual label", () => {
    const added = addExerciseToDay(makeRoutine(), 1, makeExercise("push-2", "Aperturas"));
    const day = dayByIndex(added, 1);
    expect(day.training).toBe(true);
    expect(day.label).toBe(MANUAL_LABEL);
    expect(day.exercises.map((e) => e.exerciseId)).toEqual(["push-2"]);
  });

  it("does not mutate the input routine (arrays are cloned)", () => {
    const routine = makeRoutine();
    const before = JSON.stringify(routine);
    const added = addExerciseToDay(routine, 0, makeExercise("push-2", "Aperturas"));
    added.days[0].exercises[0].primaryMuscles.push("mutated");
    expect(JSON.stringify(routine)).toBe(before);
  });
});

describe("catalogExerciseToRoutine (overlay resolution)", () => {
  const OVERLAY: OverlayEntry[] = [
    {
      freeExerciseDbId: "chest_press",
      esName: "Press de pecho",
      esMuscleLabels: ["Pecho"],
      sets: 4,
      reps: "10-15",
      exercisedbId: "chest-press",
    },
  ];

  function catalogEntry(overrides: Partial<Exercise> = {}): Exercise {
    return {
      id: "chest_press",
      name: "Chest Press",
      force: null,
      level: "beginner",
      mechanic: null,
      equipment: "barbell",
      primaryMuscles: ["chest"],
      secondaryMuscles: [],
      instructions: ["Do it."],
      category: "strength",
      ...overrides,
    };
  }

  it("uses overlay esName/sets/reps when an overlay entry exists", () => {
    const routine = catalogExerciseToRoutine(catalogEntry(), OVERLAY);
    expect(routine.esName).toBe("Press de pecho");
    expect(routine.sets).toBe(4);
    // El rango "10-15" del overlay se colapsa al primer número.
    expect(routine.reps).toBe("10");
    expect(routine.exerciseId).toBe("chest_press");
  });

  it("falls back to raw name and default sets/reps without an overlay entry", () => {
    const routine = catalogExerciseToRoutine(catalogEntry({ id: "no_overlay" }), OVERLAY);
    expect(routine.esName).toBe("Chest Press");
    expect(routine.sets).toBe(DEFAULT_MANUAL_SETS);
    expect(routine.reps).toBe(DEFAULT_MANUAL_REPS);
  });

  it("prefers catalog esName/sets/reps over the fallback defaults", () => {
    const routine = catalogExerciseToRoutine(
      catalogEntry({ id: "no_overlay", esName: "Press Español", sets: 5, reps: "6-10" }),
      OVERLAY,
    );
    expect(routine.esName).toBe("Press Español");
    expect(routine.sets).toBe(5);
    // "6-10" se colapsa a "6".
    expect(routine.reps).toBe("6");
  });

  it("does not share arrays with the source entry", () => {
    const routine = catalogExerciseToRoutine(catalogEntry(), OVERLAY);
    routine.primaryMuscles.push("mutated");
    routine.instructions.push("mutated");
    expect(catalogEntry().primaryMuscles).toEqual(["chest"]);
    expect(catalogEntry().instructions).toEqual(["Do it."]);
  });
});

describe("setsByMuscleGroup", () => {
  it("sums sets per muscle group across all training days", () => {
    const routine = makeRoutine();
    // Push: 3 sets chest · Pull: 3 sets chest · Legs: 3 sets chest -> all chest
    const totals = setsByMuscleGroup(routine);
    expect(totals).toEqual([{ label: "Pecho", color: "#ff6b6b", code: "P", sets: 9 }]);
  });

  it("aggregates different muscle groups with their Spanish labels and colors", () => {
    const routine = makeRoutine();
    routine.days[0].exercises = [makeExercise("chest-1", "Press banca", 4)];
    routine.days[2].exercises = [makeExercise("lats-1", "Dominadas", 3, ["lats"])];
    routine.days[4].exercises = [makeExercise("quad-1", "Sentadilla", 2, ["quadriceps"])];
    const totals = setsByMuscleGroup(routine);
    expect(totals).toEqual([
      { label: "Pecho", color: "#ff6b6b", code: "P", sets: 4 },
      { label: "Espalda", color: "#4ecdc4", code: "E", sets: 3 },
      { label: "Cuádriceps", color: "#34d399", code: "C", sets: 2 },
    ]);
  });

  it("groups unmapped muscles under a neutral color with the raw label", () => {
    const routine = makeRoutine();
    routine.days[0].exercises = [makeExercise("neck-1", "Encogimientos", 3, ["neck"])];
    routine.days[2].exercises = [];
    routine.days[4].exercises = [];
    const totals = setsByMuscleGroup(routine);
    expect(totals).toEqual([{ label: "neck", color: "#8c91a0", sets: 3 }]);
  });

  it("skips rest days and returns [] for an empty routine", () => {
    const restOnly: Routine = {
      days: [1, 3, 5].map((i) => ({
        dayIndex: i,
        label: "Descanso",
        training: false,
        exercises: [],
      })),
      meta: { split: "ppl", daysPerWeek: 0, seed: 1 },
    };
    expect(setsByMuscleGroup(restOnly)).toEqual([]);
  });

  it("sorts by sets desc, then label asc (deterministic)", () => {
    const routine = makeRoutine();
    routine.days[0].exercises = [makeExercise("chest-1", "Press", 1, ["chest"])];
    routine.days[2].exercises = [makeExercise("lats-1", "Dominadas", 5, ["lats"])];
    routine.days[4].exercises = [makeExercise("biceps-1", "Curl", 3, ["biceps"])];
    const totals = setsByMuscleGroup(routine);
    expect(totals.map((t) => t.label)).toEqual(["Espalda", "Bíceps", "Pecho"]);
  });
});