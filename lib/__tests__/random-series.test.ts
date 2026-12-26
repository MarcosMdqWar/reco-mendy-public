// lib/__tests__/random-series.test.ts
import { describe, it, expect, beforeEach, vi } from "vitest";

const FAVORITES = [
  { id: 60625, name: "Rick y Morty" },
  { id: 7217, name: "Casados con Hijos (Argentina)" },
  { id: 126506, name: "Smiling Friends" },
  { id: 1398, name: "Los Soprano" },
  { id: 31132, name: "Un Show Más" },
  { id: 7842, name: "Tom y Jerry (clásico)" },
  { id: 1920, name: "Twin Peaks" },
  { id: 890, name: "Neon Genesis Evangelion" },
  { id: 71446, name: "La Casa de Papel" },
  { id: 2004, name: "Malcolm el de en Medio" },
];

async function load() {
  vi.resetModules();
  return await import("@/lib/random-series");
}

describe("random-series", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("includes the user's favorite series", async () => {
    const { randomSeriesIds } = await load();
    for (const { id, name } of FAVORITES) {
      expect(randomSeriesIds, name).toContain(id);
    }
  });

  it("has no duplicate ids", async () => {
    const { randomSeriesIds } = await load();
    expect(new Set(randomSeriesIds).size).toBe(randomSeriesIds.length);
  });

  it("covers every series before repeating", async () => {
    const { randomSeriesIds, getRandomSeriesId } = await load();
    const total = randomSeriesIds.length;

    const seen: number[] = [];
    for (let i = 0; i < total; i++) seen.push(getRandomSeriesId());

    expect(seen).toHaveLength(total);
    expect(new Set(seen).size).toBe(total);
    for (const id of seen) expect(randomSeriesIds).toContain(id);
  });

  it("starts a fresh cycle after the catalog is exhausted", async () => {
    const { randomSeriesIds, getRandomSeriesId } = await load();
    const total = randomSeriesIds.length;

    for (let i = 0; i < total; i++) getRandomSeriesId();
    const nextCycle = Array.from({ length: total }, () => getRandomSeriesId());

    expect(new Set(nextCycle).size).toBe(total);
    for (const id of nextCycle) expect(randomSeriesIds).toContain(id);
  });
});
