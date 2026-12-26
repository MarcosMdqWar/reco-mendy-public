// lib/__tests__/gym-splits.test.ts
// Tests for the split templates and day clamping.

import { describe, it, expect } from "vitest";
import {
  SPLIT_TEMPLATES,
  SPLIT_RANGES,
  clampDaysPerWeek,
  spreadTrainingDays,
} from "@/lib/gym/splits";
import type { SplitType } from "@/lib/gym/types";

const ALL_SPLITS: SplitType[] = ["ppl", "full-body", "upper-lower", "push-pull", "bro"];

type SlotLike = { muscle: string; slots: number };

const toMap = (day: SlotLike[]): Record<string, number> => {
  const m: Record<string, number> = {};
  for (const s of day) m[s.muscle] = (m[s.muscle] ?? 0) + s.slots;
  return m;
};

describe("SPLIT_TEMPLATES", () => {
  it("exposes one day template per supported day-count in each split's range", () => {
    for (const split of ALL_SPLITS) {
      const { min, max } = SPLIT_RANGES[split];
      for (let days = min; days <= max; days++) {
        expect(SPLIT_TEMPLATES[split][days], `${split} @ ${days}d`).toBeDefined();
        expect(SPLIT_TEMPLATES[split][days].length).toBe(days);
      }
    }
  });

  it("PPL (3d) matches push/pull/legs", () => {
    const t = SPLIT_TEMPLATES.ppl[3];
    expect(toMap(t[0])).toEqual({ chest: 4, shoulders: 3, triceps: 2 });
    expect(toMap(t[1])).toEqual({ back: 4, biceps: 3, traps: 1, forearms: 1 });
    expect(toMap(t[2])).toEqual({ quads: 4, hamstrings: 2, glutes: 2, calves: 1 });
  });

  it("Full Body (2-3d) repeats the same 12-slot day", () => {
    const expected = {
      chest: 2,
      back: 2,
      shoulders: 1,
      quads: 2,
      hamstrings: 1,
      glutes: 1,
      biceps: 1,
      triceps: 1,
      abs: 1,
    };
    for (const days of [2, 3]) {
      for (const day of SPLIT_TEMPLATES["full-body"][days]) {
        expect(toMap(day)).toEqual(expected);
      }
    }
  });

  it("Upper/Lower (4d) matches the A/B day pairs", () => {
    const t = SPLIT_TEMPLATES["upper-lower"][4];
    expect(toMap(t[0])).toEqual({ chest: 3, back: 3, shoulders: 2, biceps: 2, triceps: 2 });
    expect(toMap(t[1])).toEqual({ quads: 4, hamstrings: 2, glutes: 2, calves: 2, abs: 1 });
    expect(toMap(t[2])).toEqual({ back: 3, chest: 3, shoulders: 2, triceps: 2, biceps: 2 });
    expect(toMap(t[3])).toEqual({ hamstrings: 3, quads: 3, glutes: 2, calves: 1, abs: 1 });
  });

  it("Push/Pull 3d aliases PPL and 4d repeats the push day", () => {
    expect(SPLIT_TEMPLATES["push-pull"][3]).toEqual(SPLIT_TEMPLATES.ppl[3]);
    const t = SPLIT_TEMPLATES["push-pull"][4];
    expect(t.length).toBe(4);
    expect(toMap(t[0])).toEqual({ chest: 4, shoulders: 3, triceps: 2 });
    expect(toMap(t[1])).toEqual({ back: 4, biceps: 3, traps: 1, forearms: 1 });
    expect(toMap(t[2])).toEqual({ quads: 4, hamstrings: 2, glutes: 2, calves: 1 });
    expect(toMap(t[3])).toEqual(toMap(t[0]));
  });

  it("Push/Pull 5d follows push/pull/legs/push/pull", () => {
    const t = SPLIT_TEMPLATES["push-pull"][5];
    expect(t.length).toBe(5);
    expect(toMap(t[0])).toEqual({ chest: 4, shoulders: 3, triceps: 2 });
    expect(toMap(t[1])).toEqual({ back: 4, biceps: 3, traps: 1, forearms: 1 });
    expect(toMap(t[2])).toEqual({ quads: 4, hamstrings: 2, glutes: 2, calves: 1 });
    expect(toMap(t[3])).toEqual(toMap(t[0]));
    expect(toMap(t[4])).toEqual(toMap(t[1]));
  });

  it("Bro (5d) matches the chest/back/shoulders/legs/arms split", () => {
    const t = SPLIT_TEMPLATES.bro[5];
    expect(toMap(t[0])).toEqual({ chest: 5, triceps: 2 });
    expect(toMap(t[1])).toEqual({ back: 5, biceps: 2 });
    expect(toMap(t[2])).toEqual({ shoulders: 4, traps: 2, abs: 1 });
    expect(toMap(t[3])).toEqual({ quads: 3, hamstrings: 2, glutes: 1, calves: 1 });
    expect(toMap(t[4])).toEqual({ biceps: 3, triceps: 3, forearms: 1 });
  });
});

describe("clampDaysPerWeek", () => {
  it("clamps into the split range and reports the clamped flag", () => {
    expect(clampDaysPerWeek("ppl", 1)).toEqual({ days: 3, clamped: true });
    expect(clampDaysPerWeek("ppl", 3)).toEqual({ days: 3, clamped: false });
    expect(clampDaysPerWeek("ppl", 7)).toEqual({ days: 3, clamped: true });
    expect(clampDaysPerWeek("full-body", 1)).toEqual({ days: 2, clamped: true });
    expect(clampDaysPerWeek("full-body", 2)).toEqual({ days: 2, clamped: false });
    expect(clampDaysPerWeek("full-body", 3)).toEqual({ days: 3, clamped: false });
    expect(clampDaysPerWeek("full-body", 4)).toEqual({ days: 3, clamped: true });
    expect(clampDaysPerWeek("upper-lower", 2)).toEqual({ days: 4, clamped: true });
    expect(clampDaysPerWeek("upper-lower", 4)).toEqual({ days: 4, clamped: false });
    expect(clampDaysPerWeek("push-pull", 1)).toEqual({ days: 3, clamped: true });
    expect(clampDaysPerWeek("push-pull", 5)).toEqual({ days: 5, clamped: false });
    expect(clampDaysPerWeek("bro", 3)).toEqual({ days: 5, clamped: true });
    expect(clampDaysPerWeek("bro", 5)).toEqual({ days: 5, clamped: false });
  });

  it("never throws for any split and day count", () => {
    for (const split of ALL_SPLITS) {
      for (let days = 0; days <= 10; days++) {
        expect(() => clampDaysPerWeek(split, days)).not.toThrow();
      }
    }
  });
});

describe("spreadTrainingDays", () => {
  it("spreads PPL 3 days to Lun/Mié/Vie (indexes 0, 2, 4) with Push@0, Pull@2, Legs@4", () => {
    expect(spreadTrainingDays("ppl", 3)).toEqual([0, -1, 1, -1, 2, -1, -1]);
  });

  it("spreads long splits with explicit non-consecutive patterns", () => {
    expect(spreadTrainingDays("full-body", 2)).toEqual([0, -1, -1, 1, -1, -1, -1]);
    expect(spreadTrainingDays("full-body", 3)).toEqual([0, -1, 1, -1, 2, -1, -1]);
    expect(spreadTrainingDays("upper-lower", 4)).toEqual([0, 1, -1, 2, 3, -1, -1]);
    expect(spreadTrainingDays("push-pull", 3)).toEqual([0, 1, 2, -1, -1, -1, -1]);
    expect(spreadTrainingDays("push-pull", 4)).toEqual([0, 1, -1, 2, 3, -1, -1]);
    expect(spreadTrainingDays("push-pull", 5)).toEqual([0, 1, 2, -1, 3, 4, -1]);
    expect(spreadTrainingDays("bro", 5)).toEqual([0, 1, 2, -1, 3, 4, -1]);
  });

  it("push-pull 5 inserts a rest day between the initial block and the final block", () => {
    const spread = spreadTrainingDays("push-pull", 5);
    expect(spread.length).toBe(7);
    expect(spread[3]).toBe(-1); // descanso entre Mié y Vie
    expect(spread.filter((v) => v >= 0)).toEqual([0, 1, 2, 3, 4]);
  });

  it("bro 5 returns 7 positions with rest at index 3", () => {
    const spread = spreadTrainingDays("bro", 5);
    expect(spread.length).toBe(7);
    expect(spread[3]).toBe(-1);
    expect(spread.filter((v) => v >= 0)).toEqual([0, 1, 2, 3, 4]);
  });

  it("PPL-3 stays exactly as before (unchanged)", () => {
    expect(spreadTrainingDays("ppl", 3)).toEqual([0, -1, 1, -1, 2, -1, -1]);
  });

  it("full-body 2 trains on [0, 3] (Lun/Jue)", () => {
    const spread = spreadTrainingDays("full-body", 2);
    const training = spread.map((v, i) => (v >= 0 ? i : -1)).filter((v) => v >= 0);
    expect(training).toEqual([0, 3]);
  });

  it("never throws and always returns 7 valid entries for any split/day combo", () => {
    for (const split of ALL_SPLITS) {
      for (let days = -1; days <= 10; days++) {
        const spread = spreadTrainingDays(split, days);
        expect(spread.length, `${split} @ ${days}d`).toBe(7);
        expect(
          spread.every((v) => v === -1 || (Number.isInteger(v) && v >= 0 && v <= 6)),
          `${split} @ ${days}d -> ${JSON.stringify(spread)}`,
        ).toBe(true);
      }
    }
  });
});