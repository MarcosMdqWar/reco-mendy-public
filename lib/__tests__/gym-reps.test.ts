// lib/__tests__/gym-reps.test.ts
// Pruebas de collapseReps — regla del usuario: un rango "8-10" / "12-15" / "20-30 seg"
// se colapsa a su PRIMER número ("8" / "12" / "20 seg"). Valores ya únicos ("10",
// "15 seg") se devuelven sin cambios. Idempotente para uso seguro en display.

import { describe, it, expect } from "vitest";
import { collapseReps } from "@/lib/gym/reps";

describe("collapseReps — rangos a valor único (primer número)", () => {
  it('collapses "8-10" to "8"', () => {
    expect(collapseReps("8-10")).toBe("8");
  });

  it('collapses "8-12" to "8"', () => {
    expect(collapseReps("8-12")).toBe("8");
  });

  it('collapses "12-15" to "12"', () => {
    expect(collapseReps("12-15")).toBe("12");
  });

  it('collapses "20-30 seg" to "20 seg"', () => {
    expect(collapseReps("20-30 seg")).toBe("20 seg");
  });

  it('collapses "1-2 min" to "1 min"', () => {
    expect(collapseReps("1-2 min")).toBe("1 min");
  });

  it('collapses ranges with spaces around the dash', () => {
    expect(collapseReps("8 - 10")).toBe("8");
    expect(collapseReps("15 - 20 seg")).toBe("15 seg");
  });
});

describe("collapseReps — valores ya únicos sin cambios", () => {
  it('keeps "10" unchanged', () => {
    expect(collapseReps("10")).toBe("10");
  });

  it('keeps "15 seg" unchanged', () => {
    expect(collapseReps("15 seg")).toBe("15 seg");
  });

  it("keeps weird/unparseable input unchanged", () => {
    expect(collapseReps("")).toBe("");
    expect(collapseReps("repeticiones")).toBe("repeticiones");
    expect(collapseReps(" 8-10 ")).toBe(" 8-10 ");
    expect(collapseReps("8-10 reps")).toBe("8-10 reps");
  });
});

describe("collapseReps — idempotente", () => {
  it("returns the same value when applied twice", () => {
    for (const input of ["8-12", "12", "20-30 seg", "1-2 min", "10", "15 seg"]) {
      expect(collapseReps(collapseReps(input))).toBe(collapseReps(input));
    }
  });
});