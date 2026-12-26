// lib/__tests__/gym-exercisedb-route.test.ts
// Tests for the ExerciseDB GIF proxy.
// Pattern mirrors videojuegos-routes.test.ts: mocked global fetch + a fresh
// module registry per test (vi.resetModules) so the module-level gifCache
// always starts clean. Env is read at call time by the route.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const OLD_ENV = { ...process.env };
const GIF_URL = "https://cdn.example.com/bench-press.gif";

async function loadRoute() {
  vi.resetModules();
  return await import("@/app/api/gym/exercisedb/route.js");
}

function jsonRequest(url: string): Request {
  return new Request(url);
}

describe("gym/exercisedb", () => {
  beforeEach(() => {
    process.env.EXERCISEDB_API_KEY = "fake-rapidapi-key";
  });
  afterEach(() => {
    process.env = { ...OLD_ENV };
    vi.unstubAllGlobals();
  });

  it("returns 200 with gifUrl for a valid id", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ gifUrl: GIF_URL }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const { GET } = await loadRoute();
    const res = await GET(jsonRequest("http://localhost/api/gym/exercisedb?id=bench-press"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ gifUrl: GIF_URL, fromCache: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("serves the second call from the module cache without hitting upstream", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ gifUrl: GIF_URL }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const { GET } = await loadRoute();
    const first = await GET(jsonRequest("http://localhost/api/gym/exercisedb?id=bench-press"));
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ gifUrl: GIF_URL, fromCache: false });
    const second = await GET(jsonRequest("http://localhost/api/gym/exercisedb?id=bench-press"));
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual({ gifUrl: GIF_URL, fromCache: true });
    // No second upstream request — served from the module cache.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("returns 503 {error} when EXERCISEDB_API_KEY is missing", async () => {
    delete process.env.EXERCISEDB_API_KEY;
    const { GET } = await loadRoute();
    const res = await GET(jsonRequest("http://localhost/api/gym/exercisedb?id=bench-press"));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: expect.any(String) });
  });

  it("returns 503 {error} when upstream responds non-ok, e.g. rate-limited 429", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 429 }));
    const { GET } = await loadRoute();
    const res = await GET(jsonRequest("http://localhost/api/gym/exercisedb?id=bench-press"));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: expect.any(String) });
  });

  it("returns 400 {error} for a missing id", async () => {
    const { GET } = await loadRoute();
    const res = await GET(jsonRequest("http://localhost/api/gym/exercisedb"));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: expect.any(String) });
  });

  it("returns 400 {error} for an invalid id", async () => {
    const { GET } = await loadRoute();
    const res = await GET(jsonRequest("http://localhost/api/gym/exercisedb?id=BAD_ID_!"));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: expect.any(String) });
  });
});