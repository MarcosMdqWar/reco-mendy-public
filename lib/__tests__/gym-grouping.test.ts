// lib/__tests__/gym-grouping.test.ts
// Tests for lib/gym/grouping.ts — groupExercisesFor.
//
// Modes:
//   - groupByMuscle = false: corridas CONTIGUAS de la etiqueta de display.
//   - groupByMuscle = true: agrupación GLOBAL — todos los ejercicios del mismo
//     músculo juntos, preservando el orden relativo dentro de cada grupo.

import { describe, it, expect } from "vitest";
import { groupExercisesFor } from "@/lib/gym/grouping";
import type { RoutineExercise } from "@/lib/gym/types";

function ex(id: string, muscle: string | undefined): RoutineExercise {
  return {
    exerciseId: id,
    esName: id.replaceAll("_", " "),
    sets: 3,
    reps: "8",
    primaryMuscles: muscle === undefined ? [] : [muscle],
    equipment: null,
    instructions: ["Do it."],
  };
}

const MUSCLE_CODES: Record<string, string> = {
  Pecho: "P",
  Espalda: "E",
  Bíceps: "B",
};

describe("groupExercisesFor — contiguous mode (groupByMuscle=false)", () => {
  it("keeps interleaved same-muscle runs as separate groups (engine interleaving fiel)", () => {
    const exercises = [ex("chest_a", "chest"), ex("lat_a", "lats"), ex("chest_b", "chest")];
    const groups = groupExercisesFor(exercises, false);

    expect(groups.map((g) => g.label)).toEqual(["Pecho", "Espalda", "Pecho"]);
    expect(groups[0].exercises.map((e) => e.exerciseId)).toEqual(["chest_a"]);
    expect(groups[1].exercises.map((e) => e.exerciseId)).toEqual(["lat_a"]);
    expect(groups[2].exercises.map((e) => e.exerciseId)).toEqual(["chest_b"]);
  });

  it("merges contiguous same-muscle exercises into one group", () => {
    const exercises = [ex("chest_a", "chest"), ex("chest_b", "chest"), ex("lat_a", "lats")];
    const groups = groupExercisesFor(exercises, false);

    expect(groups.map((g) => g.label)).toEqual(["Pecho", "Espalda"]);
    expect(groups[0].exercises.map((e) => e.exerciseId)).toEqual(["chest_a", "chest_b"]);
  });
});

describe("groupExercisesFor — global mode (groupByMuscle=true)", () => {
  it("merges SAME-muscle exercises across the whole day into a single group", () => {
    const exercises = [
      ex("chest_a", "chest"),
      ex("lat_a", "lats"),
      ex("chest_b", "chest"),
      ex("triceps_a", "triceps"),
      ex("chest_c", "chest"),
    ];
    const groups = groupExercisesFor(exercises, true);

    // Orden de grupos por primera aparición: Pecho, Espalda, Tríceps.
    expect(groups.map((g) => g.label)).toEqual(["Pecho", "Espalda", "Tríceps"]);
    expect(groups[0].exercises.map((e) => e.exerciseId)).toEqual([
      "chest_a",
      "chest_b",
      "chest_c",
    ]);
    expect(groups[1].exercises.map((e) => e.exerciseId)).toEqual(["lat_a"]);
    expect(groups[2].exercises.map((e) => e.exerciseId)).toEqual(["triceps_a"]);
  });

  it("preserves relative order within each muscle group", () => {
    const exercises = [
      ex("chest_1", "chest"),
      ex("back_1", "lats"),
      ex("chest_2", "chest"),
      ex("back_2", "lats"),
      ex("chest_3", "chest"),
    ];
    const groups = groupExercisesFor(exercises, true);

    expect(groups[0].exercises.map((e) => e.exerciseId)).toEqual(["chest_1", "chest_2", "chest_3"]);
    expect(groups[1].exercises.map((e) => e.exerciseId)).toEqual(["back_1", "back_2"]);
  });

  it("merges raw names that share a display label (quadriceps -> Cuádriceps)", () => {
    const exercises = [
      ex("quad_a", "quadriceps"),
      ex("chest_a", "chest"),
      ex("quad_b", "quadriceps"),
    ];
    const groups = groupExercisesFor(exercises, true);

    expect(groups.map((g) => g.label)).toEqual(["Cuádriceps", "Pecho"]);
    expect(groups[0].exercises.map((e) => e.exerciseId)).toEqual(["quad_a", "quad_b"]);
  });

  it("carries the display code into each group header", () => {
    const groups = groupExercisesFor([ex("chest_a", "chest"), ex("lat_a", "lats")], true);
    expect(groups[0].code).toBe(MUSCLE_CODES["Pecho"]);
    expect(groups[1].code).toBe(MUSCLE_CODES["Espalda"]);
  });
});

describe("groupExercisesFor — edge cases (both modes)", () => {
  it("returns [] for an empty day", () => {
    expect(groupExercisesFor([], true)).toEqual([]);
    expect(groupExercisesFor([], false)).toEqual([]);
  });

  it("falls back to the raw muscle label with neutral color for unmapped muscles", () => {
    const unknown = ex("weird", "not-a-real-muscle");
    const groups = groupExercisesFor([unknown, ex("chest_a", "chest"), unknown], true);

    expect(groups.length).toBe(2);
    expect(groups[0].label).toBe("not-a-real-muscle");
    expect(groups[0].color).toBe("#8c91a0");
    expect(groups[0].code).toBeUndefined();
    expect(groups[0].exercises.map((e) => e.exerciseId)).toEqual(["weird", "weird"]);
  });

  it("falls back to the esName label when the exercise has no muscle mapping", () => {
    const noMuscle = ex("free_flow", undefined);
    const groups = groupExercisesFor([noMuscle], true);

    expect(groups.length).toBe(1);
    expect(groups[0].label).toBe("free flow");
    expect(groups[0].color).toBe("#8c91a0");
    expect(groups[0].code).toBeUndefined();
  });

  it("does not mutate its input array", () => {
    const exercises = [ex("chest_a", "chest"), ex("lat_a", "lats")];
    const snapshot = [...exercises];
    groupExercisesFor(exercises, true);
    groupExercisesFor(exercises, false);
    expect(exercises).toEqual(snapshot);
  });
});