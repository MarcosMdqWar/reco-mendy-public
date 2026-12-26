// lib/__tests__/gym-replace.test.ts
// Pruebas de las primitivas puras de reemplazo de ejercicio (botón ♻ del ExerciseModal):
// findAlternative (misma etiqueta de display, excluye el actual y los usados en el día,
// determinista) y replaceExercise (swap IN PLACE con herencia de sets/reps, inmutabilidad).
// Mismo patrón que gym-edits.test.ts: fixtures + asserts de inmutabilidad + guards de bordes.

import { describe, it, expect } from "vitest";
import { findAlternative, replaceExercise } from "@/lib/gym/replace";
import type { Exercise, Routine, RoutineExercise } from "@/lib/gym/types";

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
    equipment: "barbell",
    instructions: ["Do it."],
  };
}

function makeCatalogEntry(
  id: string,
  name: string,
  primaryMuscles: string[] = ["chest"],
): Exercise {
  return {
    id,
    name,
    esName: name,
    force: null,
    level: "beginner",
    mechanic: null,
    equipment: "barbell",
    primaryMuscles,
    secondaryMuscles: [],
    instructions: ["Do it."],
    category: "strength",
  };
}

function makeRoutine(): Routine {
  return {
    days: [
      { dayIndex: 0, label: "Push", training: true, exercises: [makeExercise("press-1", "Press banca", 4)] },
      { dayIndex: 2, label: "Pull", training: true, exercises: [makeExercise("pull-1", "Dominadas")] },
      { dayIndex: 4, label: "Legs", training: true, exercises: [makeExercise("legs-1", "Sentadilla", 5, ["quadriceps"])] },
    ],
    meta: { split: "ppl", daysPerWeek: 3, seed: 1 },
  };
}

const dayByIndex = (routine: Routine, index: number) =>
  routine.days.find((d) => d.dayIndex === index)!;

describe("findAlternative", () => {
  it("returns the first candidate sharing the same display label as the current exercise", () => {
    const current = makeExercise("press-1", "Press banca");
    const pool = [
      makeCatalogEntry("aperturas", "Aperturas", ["chest"]),
      makeCatalogEntry("cruces", "Cruces", ["chest"]),
      makeCatalogEntry("sentadilla", "Sentadilla", ["quadriceps"]),
    ];
    const alt = findAlternative(current, pool, new Set(["press-1"]));
    expect(alt?.id).toBe("aperturas");
  });

  it("excludes the current exercise itself", () => {
    const current = makeExercise("press-1", "Press banca");
    const pool = [
      makeCatalogEntry("press-1", "Press banca", ["chest"]),
      makeCatalogEntry("aperturas", "Aperturas", ["chest"]),
    ];
    const alt = findAlternative(current, pool, new Set([]));
    expect(alt?.id).toBe("aperturas");
  });

  it("excludes ids already used in the day", () => {
    const current = makeExercise("press-1", "Press banca");
    const pool = [
      makeCatalogEntry("aperturas", "Aperturas", ["chest"]),
      makeCatalogEntry("cruces", "Cruces", ["chest"]),
      makeCatalogEntry("press-inclinado", "Press inclinado", ["chest"]),
    ];
    const alt = findAlternative(current, pool, new Set(["aperturas"]));
    expect(alt?.id).toBe("cruces");
  });

  it("is deterministic — first match in pool order wins, even with more matches after", () => {
    const current = makeExercise("press-1", "Press banca");
    const pool = [
      makeCatalogEntry("cruces", "Cruces", ["chest"]),
      makeCatalogEntry("aperturas", "Aperturas", ["chest"]),
      makeCatalogEntry("press-inclinado", "Press inclinado", ["chest"]),
    ];
    const a = findAlternative(current, pool, new Set([]));
    const b = findAlternative(current, pool, new Set([]));
    expect(a?.id).toBe("cruces");
    expect(b?.id).toBe("cruces");
  });

  it("returns undefined when no candidate shares the label", () => {
    const current = makeExercise("press-1", "Press banca");
    const pool = [
      makeCatalogEntry("sentadilla", "Sentadilla", ["quadriceps"]),
      makeCatalogEntry("dominadas", "Dominadas", ["lats"]),
    ];
    expect(findAlternative(current, pool, new Set([]))).toBeUndefined();
  });

  it("returns undefined when every same-label candidate is used in the day", () => {
    const current = makeExercise("press-1", "Press banca");
    const pool = [makeCatalogEntry("aperturas", "Aperturas", ["chest"])];
    expect(findAlternative(current, pool, new Set(["aperturas"]))).toBeUndefined();
  });

  it("groups by display label, so equivalent raw muscle names match the same label", () => {
    const current = makeExercise("press-1", "Press banca", 4, ["chest"]);
    const pool = [
      makeCatalogEntry("peck-deck", "Peck deck", ["chest"]),
      makeCatalogEntry("sentadilla", "Sentadilla", ["quadriceps"]),
    ];
    const alt = findAlternative(current, pool, new Set(["press-1"]));
    expect(alt?.id).toBe("peck-deck");
  });
});

describe("replaceExercise", () => {
  it("swaps the exercise IN PLACE in the same index of the day containing it", () => {
    const routine = makeRoutine();
    routine.days[0].exercises.push(makeExercise("press-2", "Press militar", 3, ["shoulders"]));
    const replacement = makeExercise("aperturas", "Aperturas", 99, ["chest"]);
    const next = replaceExercise(routine, "press-1", replacement);
    expect(dayByIndex(next, 0).exercises.map((e) => e.exerciseId)).toEqual(["aperturas", "press-2"]);
  });

  it("preserves the day's training flag and label", () => {
    const next = replaceExercise(makeRoutine(), "press-1", makeExercise("aperturas", "Aperturas"));
    const day = dayByIndex(next, 0);
    expect(day.training).toBe(true);
    expect(day.label).toBe("Push");
  });

  it("inherits sets/reps from the REMOVED exercise, ignoring the replacement's volume", () => {
    const routine = makeRoutine();
    routine.days[0].exercises[0] = makeExercise("press-1", "Press banca", 4, ["chest"]);
    routine.days[0].exercises[0].reps = "10";
    const replacement = makeExercise("aperturas", "Aperturas", 9, ["chest"]);
    replacement.reps = "20";
    const next = replaceExercise(routine, "press-1", replacement);
    const replaced = dayByIndex(next, 0).exercises[0];
    expect(replaced.sets).toBe(4);
    expect(replaced.reps).toBe("10");
    expect(replaced.esName).toBe("Aperturas");
    expect(replaced.exerciseId).toBe("aperturas");
  });

  it("keeps the replacement's other fields (muscles, equipment, instructions)", () => {
    const replacement = makeExercise("aperturas", "Aperturas", 3, ["chest"]);
    replacement.equipment = "cable";
    replacement.instructions = ["Step 1.", "Step 2."];
    const next = replaceExercise(makeRoutine(), "press-1", replacement);
    const replaced = dayByIndex(next, 0).exercises[0];
    expect(replaced.primaryMuscles).toEqual(["chest"]);
    expect(replaced.equipment).toBe("cable");
    expect(replaced.instructions).toEqual(["Step 1.", "Step 2."]);
  });

  it("finds the FIRST day by dayIndex order when the id appears in more than one day", () => {
    const routine = makeRoutine();
    routine.days[1].exercises = [makeExercise("legs-1", "Sentadilla", 5, ["quadriceps"])];
    const next = replaceExercise(routine, "legs-1", makeExercise("prensa", "Prensa", 9, ["quadriceps"]));
    // dayIndex 2 is BEFORE dayIndex 4 — the day containing the id first in order wins.
    expect(dayByIndex(next, 2).exercises.map((e) => e.exerciseId)).toEqual(["prensa"]);
    expect(dayByIndex(next, 4).exercises.map((e) => e.exerciseId)).toEqual(["legs-1"]);
  });

  it("is a no-op when the exercise id is not found (day untouched)", () => {
    const routine = makeRoutine();
    const next = replaceExercise(routine, "unknown", makeExercise("aperturas", "Aperturas"));
    expect(dayByIndex(next, 0).exercises.map((e) => e.exerciseId)).toEqual(["press-1"]);
    expect(dayByIndex(next, 2).exercises.map((e) => e.exerciseId)).toEqual(["pull-1"]);
  });

  it("does not mutate the input routine", () => {
    const routine = makeRoutine();
    const before = JSON.stringify(routine);
    replaceExercise(routine, "press-1", makeExercise("aperturas", "Aperturas"));
    expect(JSON.stringify(routine)).toBe(before);
  });

  it("does not share array references with the replacement", () => {
    const replacement = makeExercise("aperturas", "Aperturas", 3, ["chest"]);
    const next = replaceExercise(makeRoutine(), "press-1", replacement);
    replacement.primaryMuscles.push("triceps");
    replacement.instructions.push("extra");
    const replaced = dayByIndex(next, 0).exercises[0];
    expect(replaced.primaryMuscles).toEqual(["chest"]);
    expect(replaced.instructions).toEqual(["Do it."]);
    expect(replacement.primaryMuscles).toEqual(["chest", "triceps"]);
  });
});