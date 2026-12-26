// lib/__tests__/peliculas-buscar-route.test.ts
// Tests for app/api/peliculas/buscar/route.js.
//
// TMDb devuelve siempre la misma lista para una consulta. Para que "Buscar"
// no muestre eternamente los mismos 3 resultados, el route debe conservar el
// primer hit (relevancia) y sortear los 2 restantes del pool — mismo criterio
// que /api/musica/buscar. Además el pool debe respetar la blocklist del
// usuario (header X-Block-Search).

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const OLD_ENV = { ...process.env };

async function loadRoute() {
  vi.resetModules();
  return await import("@/app/api/peliculas/buscar/route.js");
}

function jsonRes(data: unknown) {
  return { ok: true, json: async () => data } as unknown as Response;
}

// 6 resultados, ordenados por relevancia (el primero es el "top").
const MOVIES = Array.from({ length: 6 }, (_, i) => ({
  id: i + 1,
  title: `Movie ${i + 1}`,
  overview: `Overview ${i + 1}`,
  release_date: `200${i}-01-01`,
  poster_path: `/p${i + 1}.jpg`,
  popularity: 100 - i,
  vote_average: 9 - i * 0.5,
}));

function fetchMock() {
  return vi.fn(async (url: string) => {
    const u = String(url);
    if (u.includes("/search/movie")) return jsonRes({ results: MOVIES });
    if (u.includes("/credits"))
      return jsonRes({ crew: [{ job: "Director", name: "Dir" }], cast: [{ name: "Actor" }] });
    if (u.includes("/keywords")) return jsonRes({ keywords: [{ name: "kw" }] });
    if (/\/movie\/\d+\?/.test(u))
      return jsonRes({ genres: [{ name: "Drama" }], runtime: 120, overview: "det" });
    return jsonRes({});
  });
}

function req(headers: Record<string, string> = {}) {
  return new Request("http://localhost/api/peliculas/buscar?movie=test", { headers });
}

describe("peliculas/buscar", () => {
  beforeEach(() => {
    process.env.TMDB_API_KEY = "test-key";
    vi.stubGlobal("fetch", fetchMock());
  });
  afterEach(() => {
    process.env = { ...OLD_ENV };
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("returns 400 when ?movie= is missing", async () => {
    const { GET } = await loadRoute();
    const res = await GET(new Request("http://localhost/api/peliculas/buscar"));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Falta el parámetro movie" });
  });

  it("keeps the most relevant result first and returns 3 unique items from the pool", async () => {
    const { GET } = await loadRoute();
    const data = await (await GET(req())).json();
    expect(data).toHaveLength(3);
    expect(data[0].id).toBe(1);
    const ids = data.map((m: { id: number }) => m.id);
    expect(new Set(ids).size).toBe(3);
    for (const id of ids) {
      expect(id).toBeGreaterThanOrEqual(1);
      expect(id).toBeLessThanOrEqual(6);
    }
  });

  it("randomizes the 2 extra picks from the pool", async () => {
    const { GET } = await loadRoute();

    const seqs = [
      [0.9, 0.1, 0.5, 0.2, 0.7],
      [0.1, 0.9, 0.2, 0.5, 0.7],
    ];
    let seqIndex = 0;
    let pos = 0;
    vi.spyOn(Math, "random").mockImplementation(() => {
      const seq = seqs[seqIndex] ?? [];
      return seq[pos++] ?? 0.5;
    });

    const first = (await (await GET(req())).json()).map((m: { id: number }) => m.id);
    seqIndex = 1;
    pos = 0;
    const second = (await (await GET(req())).json()).map((m: { id: number }) => m.id);

    expect(first[0]).toBe(1);
    expect(second[0]).toBe(1);
    expect(first).not.toEqual(second);
  });

  it("excludes blocklisted movies from the pool", async () => {
    const { GET } = await loadRoute();
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const ids = (await (await GET(req({ "X-Block-Search": "2,3" }))).json()).map(
      (m: { id: number }) => m.id
    );
    expect(ids).not.toContain(2);
    expect(ids).not.toContain(3);
    expect(ids[0]).toBe(1);
  });

  it("promotes the first non-blocked movie when the top hit is blocklisted", async () => {
    const { GET } = await loadRoute();
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const ids = (await (await GET(req({ "X-Block-Search": "1" }))).json()).map(
      (m: { id: number }) => m.id
    );
    expect(ids[0]).toBe(2);
    expect(ids).not.toContain(1);
  });

  it("returns 404 when every result is blocklisted", async () => {
    const { GET } = await loadRoute();
    const res = await GET(req({ "X-Block-Search": "1,2,3,4,5,6" }));
    expect(res.status).toBe(404);
  });
});
