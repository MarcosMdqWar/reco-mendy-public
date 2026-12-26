// lib/__tests__/gym-exercises.test.ts
// Pruebas de helpers de catálogo: freeExerciseDbImageUrl genera
// la URL estática de GitHub raw del dataset free-exercise-db, encodeando el id.

import { describe, expect, it } from "vitest";
import { freeExerciseDbImageUrl } from "@/lib/gym/exercises";

describe("freeExerciseDbImageUrl", () => {
  it("genera la URL raw de GitHub para un id del catálogo", () => {
    expect(freeExerciseDbImageUrl("Ab_Crunch_Machine")).toBe(
      "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/Ab_Crunch_Machine/0.jpg"
    );
  });

  it("mantiene ids con slash/números sin romper la URL (encodeURIComponent)", () => {
    expect(freeExerciseDbImageUrl("3_4_Sit-Up")).toBe(
      "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/3_4_Sit-Up/0.jpg"
    );
  });

  it("encoda caracteres especiales si aparecieran", () => {
    expect(freeExerciseDbImageUrl("A B/C")).toContain("exercises/A%20B%2FC/0.jpg");
  });

  it("genera la segunda foto del dataset con index=1", () => {
    expect(freeExerciseDbImageUrl("Ab_Crunch_Machine", 1)).toBe(
      "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/Ab_Crunch_Machine/1.jpg"
    );
  });

  it("usa index=0 por defecto", () => {
    expect(freeExerciseDbImageUrl("Deadlift", 0)).toBe(
      "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/Deadlift/0.jpg"
    );
  });
});
