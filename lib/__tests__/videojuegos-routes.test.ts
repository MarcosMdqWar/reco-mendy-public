// lib/__tests__/videojuegos-routes.test.ts
// Tests for the JSON routes (app/api/videojuegos/*).
// These routes hit IGDB only when credentials exist; without them lib/igdb.ts
// throws and the routes MUST map that to a consistent 500 {error}. The tests
// below delete the env vars to prove that guard, plus the pure validation paths
// (400 missing params, 404 blocked id) that never touch IGDB at all.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const OLD_ENV = { ...process.env };

// Fresh module registry per test so module-level caches (detalles Map) and
// any captured state start clean. Env vars are read at call time by lib/igdb.
async function loadRoute(name: string) {
  vi.resetModules();
  return await import(`@/app/api/videojuegos/${name}/route.js`);
}

function jsonRequest(url: string, headers: Record<string, string> = {}): Request {
  return new Request(url, { headers });
}

describe("videojuegos/buscar", () => {
  beforeEach(() => {
    delete process.env.IGDB_CLIENT_ID;
    delete process.env.IGDB_CLIENT_SECRET;
  });
  afterEach(() => {
    process.env = { ...OLD_ENV };
  });

  it("returns 400 when ?game= is missing", async () => {
    const { GET } = await loadRoute("buscar");
    const res = await GET(jsonRequest("http://localhost/api/videojuegos/buscar"));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Falta el parámetro game" });
  });

  it("returns 500 {error} instead of crashing when IGDB credentials are missing", async () => {
    const { GET } = await loadRoute("buscar");
    const res = await GET(jsonRequest("http://localhost/api/videojuegos/buscar?game=elden+ring"));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "IGDB credentials not configured" });
  });
});

describe("videojuegos/detalles", () => {
  beforeEach(() => {
    delete process.env.IGDB_CLIENT_ID;
    delete process.env.IGDB_CLIENT_SECRET;
  });
  afterEach(() => {
    process.env = { ...OLD_ENV };
  });

  it("returns 400 when ?id= is missing or not numeric", async () => {
    const { GET } = await loadRoute("detalles");
    expect((await GET(jsonRequest("http://localhost/api/videojuegos/detalles"))).status).toBe(400);
    expect((await GET(jsonRequest("http://localhost/api/videojuegos/detalles?id=abc"))).status).toBe(400);
  });

  it("returns 404 for a blocked id without touching IGDB", async () => {
    const { GET } = await loadRoute("detalles");
    const res = await GET(
      jsonRequest("http://localhost/api/videojuegos/detalles?id=42", { "X-Blocked-Ids": "7,42,99" })
    );
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "No se encontró el videojuego." });
  });

  it("returns 500 {error} instead of crashing when IGDB credentials are missing", async () => {
    const { GET } = await loadRoute("detalles");
    const res = await GET(jsonRequest("http://localhost/api/videojuegos/detalles?id=11936"));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "IGDB credentials not configured" });
  });
});

describe("videojuegos/random", () => {
  beforeEach(() => {
    delete process.env.IGDB_CLIENT_ID;
    delete process.env.IGDB_CLIENT_SECRET;
  });
  afterEach(() => {
    process.env = { ...OLD_ENV };
  });

  it("returns 500 {error} instead of crashing when IGDB credentials are missing", async () => {
    const { GET } = await loadRoute("random");
    const res = await GET(jsonRequest("http://localhost/api/videojuegos/random"));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "IGDB credentials not configured" });
  });
});

describe("videojuegos/por-genero", () => {
  beforeEach(() => {
    delete process.env.IGDB_CLIENT_ID;
    delete process.env.IGDB_CLIENT_SECRET;
  });
  afterEach(() => {
    process.env = { ...OLD_ENV };
  });

  it("returns 400 when genres/genero/mood are all missing", async () => {
    const { GET } = await loadRoute("por-genero");
    const res = await GET(jsonRequest("http://localhost/api/videojuegos/por-genero"));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Falta genres, genero o mood" });
  });

  it("returns 400 when ?genero= is not a known GAME_GENRES name", async () => {
    const { GET } = await loadRoute("por-genero");
    const res = await GET(jsonRequest("http://localhost/api/videojuegos/por-genero?genero=inexistente"));
    expect(res.status).toBe(400);
  });

  it("returns 400 when ?mood= is not a known GAME_MOODS key", async () => {
    const { GET } = await loadRoute("por-genero");
    const res = await GET(jsonRequest("http://localhost/api/videojuegos/por-genero?mood=noexiste"));
    expect(res.status).toBe(400);
  });

  it("resolves ?genero= and ?mood= to valid selections (200 SSE) and resolves ?genres= numeric ids", async () => {
    const { GET } = await loadRoute("por-genero");
    // These all resolve to valid genre id sets; without credentials the stream
    // must still close cleanly after emitting the consistent credential error.
    for (const url of [
      "http://localhost/api/videojuegos/por-genero?genres=5,8",
      "http://localhost/api/videojuegos/por-genero?genero=rol",
      "http://localhost/api/videojuegos/por-genero?mood=retro",
    ]) {
      const res = await GET(jsonRequest(url));
      expect(res.status).toBe(200);
      const text = await res.text();
      expect(text).toContain("IGDB credentials not configured");
    }
  });
});

// Mocked PocketBase for the recomendacion usage gate. `state` is mutable so
// each test can set the user's role/daily_count.
const pbMock = vi.hoisted(() => {
  const state = { role: "free", daily_count: 8, last_reset: new Date().toISOString() };
  return {
    state,
    authStore: { save: vi.fn() },
    collection: vi.fn().mockReturnValue({
      authRefresh: vi.fn().mockImplementation(async () => ({ record: state })),
    }),
  };
});
vi.mock("pocketbase", () => ({
  // regular function so `new PocketBase(...)` works (arrow fns aren't constructors)
  default: vi.fn(function () { return pbMock; }),
}));

describe("videojuegos/recomendacion", () => {
  beforeEach(() => {
    delete process.env.IGDB_CLIENT_ID;
    delete process.env.IGDB_CLIENT_SECRET;
  });
  afterEach(() => {
    process.env = { ...OLD_ENV };
  });

  it("returns 400 when ?id= is missing or not numeric", async () => {
    const { GET } = await loadRoute("recomendacion");
    expect((await GET(jsonRequest("http://localhost/api/videojuegos/recomendacion"))).status).toBe(400);
    expect((await GET(jsonRequest("http://localhost/api/videojuegos/recomendacion?id=abc"))).status).toBe(400);
  });

  it("returns 401 from the usage gate when no pb_token cookie is present", async () => {
    const { GET } = await loadRoute("recomendacion");
    const res = await GET(jsonRequest("http://localhost/api/videojuegos/recomendacion?id=11936"));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "No autorizado" });
  });

  it("returns 429 quota error when daily_count exceeds the role limit", async () => {
    pbMock.state.role = "free";
    pbMock.state.daily_count = 8; // free limit is 7
    const { GET } = await loadRoute("recomendacion");
    const res = await GET(
      jsonRequest("http://localhost/api/videojuegos/recomendacion?id=11936", { Cookie: "pb_token=fake-token" })
    );
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({
      error: "Límite diario alcanzado (7 recomendaciones). Volvé mañana o cambiá de plan.",
    });
  });

  it("passes the gate under the limit and emits the credential error in-stream when IGDB is missing", async () => {
    pbMock.state.role = "free";
    pbMock.state.daily_count = 3; // under the limit → gate passes
    const { GET } = await loadRoute("recomendacion");
    const res = await GET(
      jsonRequest("http://localhost/api/videojuegos/recomendacion?id=11936", { Cookie: "pb_token=fake-token" })
    );
    expect(res.status).toBe(200); // SSE stream starts
    const text = await res.text();
    expect(text).toContain("IGDB credentials not configured");
  });

  it("allows pro users regardless of daily_count", async () => {
    pbMock.state.role = "pro";
    pbMock.state.daily_count = 999; // Infinity limit → never exceeded
    const { GET } = await loadRoute("recomendacion");
    const res = await GET(
      jsonRequest("http://localhost/api/videojuegos/recomendacion?id=11936", { Cookie: "pb_token=fake-token" })
    );
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain("IGDB credentials not configured");
  });
});

describe("videojuegos/explicacion", () => {
  beforeEach(() => {
    pbMock.state.role = "mid";
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns 400 when title/base are missing", async () => {
    const { POST } = await loadRoute("explicacion");
    const res = await POST(
      new Request("http://localhost/api/videojuegos/explicacion", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: "pb_token=fake-token" },
        body: JSON.stringify({ title: "Hollow Knight" }),
      })
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Faltan parámetros" });
  });

  it("returns 400 on invalid JSON body", async () => {
    const { POST } = await loadRoute("explicacion");
    const res = await POST(
      new Request("http://localhost/api/videojuegos/explicacion", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: "pb_token=fake-token" },
        body: "{not json",
      })
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "JSON inválido" });
  });

  it("returns 500 when Ollama is unreachable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("ECONNREFUSED")));
    const { POST } = await loadRoute("explicacion");
    const res = await POST(
      new Request("http://localhost/api/videojuegos/explicacion", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: "pb_token=fake-token" },
        body: JSON.stringify({ title: "Hollow Knight", base: "Metroid" }),
      })
    );
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "No se pudo conectar con Ollama" });
  });
});

describe("videojuegos/por-prompt", () => {
  beforeEach(() => {
    pbMock.state.role = "mid";
  });

  it("returns 400 on invalid JSON body", async () => {
    const { POST } = await loadRoute("por-prompt");
    const res = await POST(
      new Request("http://localhost/api/videojuegos/por-prompt", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: "pb_token=fake-token" },
        body: "nope",
      })
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "JSON inválido" });
  });

  it("returns 400 when prompt is missing", async () => {
    const { POST } = await loadRoute("por-prompt");
    const res = await POST(
      new Request("http://localhost/api/videojuegos/por-prompt", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: "pb_token=fake-token" },
        body: JSON.stringify({}),
      })
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Falta el prompt" });
  });

  it("returns 400 when prompt is too short", async () => {
    const { POST } = await loadRoute("por-prompt");
    const res = await POST(
      new Request("http://localhost/api/videojuegos/por-prompt", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: "pb_token=fake-token" },
        body: JSON.stringify({ prompt: "rol" }),
      })
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "El prompt es demasiado corto" });
  });
});

async function loadCrossRoute() {
  vi.resetModules();
  return await import("@/app/api/cross/recomendacion/route.js");
}

describe("cross/recomendacion (from=videojuegos)", () => {
  it("returns 400 when fromId/from are missing", async () => {
    const { GET } = await loadCrossRoute();
    expect((await GET(jsonRequest("http://localhost/api/cross/recomendacion"))).status).toBe(400);
    expect((await GET(jsonRequest("http://localhost/api/cross/recomendacion?from=videojuegos"))).status).toBe(400);
  });

  it("returns 400 for an invalid from value", async () => {
    const { GET } = await loadCrossRoute();
    const res = await GET(jsonRequest("http://localhost/api/cross/recomendacion?from=libros&fromId=1"));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "from inválido" });
  });

  it("returns 403 (PRO gate) for from=videojuegos without a session cookie", async () => {
    const { GET } = await loadCrossRoute();
    const res = await GET(jsonRequest("http://localhost/api/cross/recomendacion?from=videojuegos&fromId=11936"));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Exclusivo usuarios PRO" });
  });

  it("keeps from=peliculas regression: 403 for free users, 400 invalid still guarded", async () => {
    const { GET } = await loadCrossRoute();
    // No cookie → isProUser false → 403 (same as before the change)
    const res = await GET(jsonRequest("http://localhost/api/cross/recomendacion?from=peliculas&fromId=550"));
    expect(res.status).toBe(403);
  });
});