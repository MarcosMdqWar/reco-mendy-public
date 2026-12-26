// lib/__tests__/gym-reorder.test.ts
// Tests for swapDayContents: content swap, labels follow content, dayIndex
// stays pinned, inputs stay immutable, and edge guards hold.

import { describe, it, expect } from "vitest";
import { swapDayContents } from "@/lib/gym/reorder";
import type { Routine, RoutineExercise } from "@/lib/gym/types";

function makeExercise(id: string, esName: string): RoutineExercise {
  return {
    exerciseId: id,
    esName,
    sets: 3,
    reps: "8-12",
    primaryMuscles: ["chest"],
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

describe("swapDayContents — content swap", () => {
  it("turns dayIndex 1 into the training day carrying day 0 content, and day 0 into rest", () => {
    const swapped = swapDayContents(makeRoutine(), 0, 1);

    const d0 = dayByIndex(swapped, 0);
    const d1 = dayByIndex(swapped, 1);

    expect(d1.training).toBe(true);
    expect(d1.label).toBe("Push");
    expect(d1.exercises.map((e) => e.exerciseId)).toEqual(["push-1"]);

    expect(d0.training).toBe(false);
    expect(d0.exercises).toEqual([]);
  });
});

describe("swapDayContents — labels follow content", () => {
  it("moves the label with its content in a Push <-> rest swap", () => {
    const swapped = swapDayContents(makeRoutine(), 0, 1);
    expect(dayByIndex(swapped, 1).label).toBe("Push");
    expect(dayByIndex(swapped, 0).label).toBe("Descanso");
  });

  it("swaps exercises as whole arrays, preserving order", () => {
    const routine = makeRoutine();
    routine.days[0].exercises = [makeExercise("push-1", "Press banca"), makeExercise("push-2", "Aperturas")];
    const swapped = swapDayContents(routine, 0, 1);
    expect(dayByIndex(swapped, 1).exercises.map((e) => e.exerciseId)).toEqual(["push-1", "push-2"]);
  });
});

describe("swapDayContents — dayIndex pinned", () => {
  it("keeps both days at their original dayIndex after a swap", () => {
    const swapped = swapDayContents(makeRoutine(), 2, 3);
    expect(swapped.days.map((d) => d.dayIndex)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(dayByIndex(swapped, 2).label).toBe("Descanso");
    expect(dayByIndex(swapped, 3).label).toBe("Pull");
    expect(dayByIndex(swapped, 3).training).toBe(true);
  });
});

describe("swapDayContents — immutability", () => {
  it("does not mutate the input routine", () => {
    const routine = makeRoutine();
    const before = JSON.stringify(routine);
    swapDayContents(routine, 0, 1);
    expect(JSON.stringify(routine)).toBe(before);
  });

  it("returns a deep clone: mutating the result leaves the input untouched", () => {
    const routine = makeRoutine();
    const swapped = swapDayContents(routine, 0, 1);
    swapped.days[0].exercises.push(makeExercise("mutated", "Mutado"));
    expect(routine.days[0].exercises).toHaveLength(1);
    expect(routine.days[1].exercises).toHaveLength(0);
  });
});

describe("swapDayContents — edge guards", () => {
  it("is a no-op when indices are out of range", () => {
    const routine = makeRoutine();
    const swapped = swapDayContents(routine, 0, 7);
    expect(swapped.days.map((d) => ({ ...d, exercises: d.exercises.map((e) => e.exerciseId) }))).toEqual(
      routine.days.map((d) => ({ ...d, exercises: d.exercises.map((e) => e.exerciseId) })),
    );
  });

  it("is a no-op when both indices are the same", () => {
    const routine = makeRoutine();
    const swapped = swapDayContents(routine, 2, 2);
    expect(dayByIndex(swapped, 2).label).toBe("Pull");
    expect(dayByIndex(swapped, 2).exercises.map((e) => e.exerciseId)).toEqual(["pull-1"]);
  });

  it("swaps the extreme days 0 and 6", () => {
    const swapped = swapDayContents(makeRoutine(), 0, 6);
    expect(dayByIndex(swapped, 6).training).toBe(true);
    expect(dayByIndex(swapped, 6).label).toBe("Push");
    expect(dayByIndex(swapped, 0).training).toBe(false);
  });
});