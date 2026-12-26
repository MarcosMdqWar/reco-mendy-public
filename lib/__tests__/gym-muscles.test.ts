// lib/__tests__/gym-muscles.test.ts
// Tests for muscle display helpers: all 13 codes/colors present and distinct,
// Spanish labels mapped, and unknown names fall back to the raw label with a
// neutral color.

import { describe, it, expect } from "vitest";
import {
  MUSCLE_CODES,
  MUSCLE_COLORS,
  MUSCLE_ES,
  MUSCLE_LABELS_ES,
  muscleDisplayFor,
} from "@/lib/gym/muscles";
import { TAXONOMY } from "@/lib/gym/exercises";
import type { MuscleGroup } from "@/lib/gym/types";

const GROUPS: MuscleGroup[] = [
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

describe("MUSCLE_COLORS / MUSCLE_CODES", () => {
  it("covers all 13 groups with distinct dark-theme colors", () => {
    expect(Object.keys(MUSCLE_COLORS)).toHaveLength(13);
    const colors = new Set(Object.values(MUSCLE_COLORS));
    expect(colors.size).toBe(13);
    for (const c of colors) {
      expect(c).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it("covers all 13 groups with distinct letter codes", () => {
    expect(Object.keys(MUSCLE_CODES)).toHaveLength(13);
    const codes = new Set(Object.values(MUSCLE_CODES));
    expect(codes.size).toBe(13);
  });

  it("maps every group label to its Spanish label via MUSCLE_ES", () => {
    for (const g of GROUPS) {
      for (const raw of TAXONOMY[g]) {
        expect(MUSCLE_ES[raw]).toBe(MUSCLE_LABELS_ES[g]);
      }
    }
  });
});

describe("muscleDisplayFor", () => {
  it("maps a known raw muscle to group, Spanish label, color and code", () => {
    const d = muscleDisplayFor("chest");
    expect(d.group).toBe("chest");
    expect(d.label).toBe("Pecho");
    expect(d.color).toBe(MUSCLE_COLORS.chest);
    expect(d.code).toBe("P");
  });

  it("maps taxonomy aliases (lats -> Espalda, quadriceps -> Cuádriceps)", () => {
    const back = muscleDisplayFor("lats");
    expect(back.group).toBe("back");
    expect(back.label).toBe("Espalda");
    expect(back.code).toBe("E");

    const quads = muscleDisplayFor("quadriceps");
    expect(quads.group).toBe("quads");
    expect(quads.label).toBe("Cuádriceps");
    expect(quads.code).toBe("C");
  });

  it("falls back to raw name, neutral color, no code and no group when unmapped", () => {
    const d = muscleDisplayFor("adductors");
    expect(d.group).toBeUndefined();
    expect(d.label).toBe("adductors");
    expect(d.color).toBe("#8c91a0");
    expect(d.code).toBeUndefined();
  });

  it("MUSCLE_ES leaves unmapped names absent (raw fallback)", () => {
    expect(MUSCLE_ES["adductors"]).toBeUndefined();
  });
});