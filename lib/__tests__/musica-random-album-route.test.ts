// lib/__tests__/musica-random-album-route.test.ts
// Contrato del branch de álbumes de /api/musica/random:
// clásicos históricos rotados + álbumes actuales populares (sin oscuros).
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { HISTORIC_ALBUMS } from "@/lib/historic-albums";

async function loadRoute() {
  vi.resetModules();
  return await import("@/app/api/musica/random/route.js");
}

function jsonRes(data: unknown) {
  return { ok: true, json: async () => data } as unknown as Response;
}

// 40 tracks -> 40 álbumes; los 20..39 quedan fuera del pool de actuales.
const TRACKS = Array.from({ length: 40 }, (_, i) => ({
  id: 1000 + i,
  title: `Track ${i}`,
  artist: { id: 500 + i, name: `Artist ${i}` },
  album: {
    id: 9000 + i,
    title: `Album ${i}`,
    cover_big: `https://img/${9000 + i}.jpg`,
  },
}));

let tracks: unknown[] = TRACKS;
let classicsAvailable = true;

const classicIdFor = (artist: string, title: string) =>
  20000 + HISTORIC_ALBUMS.findIndex(
    (entry) => entry.artist === artist && entry.title === title
  );

function fetchMock() {
  return vi.fn(async (url: string) => {
    const u = String(url);
    if (u.includes("/chart/0/tracks")) return jsonRes({ data: tracks });
    if (u.includes("/search/album")) {
      if (!classicsAvailable) return jsonRes({ data: [] });
      const q = new URL(u).searchParams.get("q") || "";
      const entry = HISTORIC_ALBUMS.find((e) => q === `${e.artist} ${e.title}`);
      if (!entry) return jsonRes({ data: [] });
      const id = classicIdFor(entry.artist, entry.title);
      return jsonRes({
        data: [
          {
            id,
            title: entry.title,
            artist: { name: entry.artist },
            cover_big: `https://img/${id}.jpg`,
            record_type: "album",
          },
        ],
      });
    }
    if (/\/album\/\d+/.test(u)) return jsonRes({ genres: { data: [{ name: "Pop" }] } });
    return jsonRes({});
  });
}

function req(type = "album") {
  return new Request(`http://localhost/api/musica/random?type=${type}`);
}

describe("musica/random (album)", () => {
  beforeEach(() => {
    tracks = TRACKS;
    classicsAvailable = true;
    vi.stubGlobal("fetch", fetchMock());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("includes iconic albums and the user's favorites", () => {
    const titles = HISTORIC_ALBUMS.map((entry) => entry.title);
    expect(titles).toContain("Abbey Road");
    expect(titles).toContain("Madvillainy");
    expect(titles).toContain("Die Lit");
    expect(titles).toContain("SILENT HILL2 Original Soundtrack");
    expect(titles).toContain("Close to the Edge");
  });

  it("has no duplicate artist+title entries", () => {
    const keys = HISTORIC_ALBUMS.map((entry) => `${entry.artist}|${entry.title}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("always includes at least one historic album", async () => {
    const { GET } = await loadRoute();
    vi.spyOn(Math, "random").mockReturnValue(0.99); // cuota mínima de clásicos

    const data = await (await GET(req())).json();

    expect(data).toHaveLength(3);
    expect(data.some((item: { id: number }) => item.id >= 20000)).toBe(true);
  });

  it("serves favorites first and advances the rotation", async () => {
    const { GET } = await loadRoute();
    vi.spyOn(Math, "random").mockReturnValue(0); // cuota máxima, cursor en 0

    const first = await (await GET(req())).json();
    expect(first.map((item: { title: string }) => item.title)).toEqual([
      "Die Lit",
      "SILENT HILL2 Original Soundtrack",
      "Close to the Edge",
    ]);
    for (const item of first) {
      expect(item.id).toBeGreaterThanOrEqual(20000);
    }

    const second = await (await GET(req())).json();
    expect(second[0].title).toBe("Dawn FM");
  });

  it("caps modern albums to the most popular slice when classics are unavailable", async () => {
    classicsAvailable = false;
    const { GET } = await loadRoute();
    vi.spyOn(Math, "random").mockReturnValue(0.999);

    const data = await (await GET(req())).json();

    expect(data).toHaveLength(3);
    for (const item of data) {
      expect(item.id).toBeGreaterThanOrEqual(9000);
      expect(item.id).toBeLessThanOrEqual(9019);
    }
  });

  it("dedupes albums that appear on several chart tracks", async () => {
    classicsAvailable = false;
    tracks = [
      { id: 1, title: "T1", artist: { id: 1, name: "A1" }, album: { id: 9000, title: "Alb A", cover_big: "x" } },
      { id: 2, title: "T2", artist: { id: 1, name: "A1" }, album: { id: 9000, title: "Alb A", cover_big: "x" } },
      { id: 3, title: "T3", artist: { id: 2, name: "A2" }, album: { id: 9001, title: "Alb B", cover_big: "y" } },
      { id: 4, title: "T4", artist: { id: 3, name: "A3" }, album: { id: 9002, title: "Alb C", cover_big: "z" } },
    ];
    const { GET } = await loadRoute();
    vi.spyOn(Math, "random").mockReturnValue(0);

    const data = await (await GET(req())).json();

    expect(data.map((item: { id: number }) => item.id).sort()).toEqual([9000, 9001, 9002]);
  });

  it("returns 3 unique albums in the MediaPage response shape", async () => {
    const { GET } = await loadRoute();
    vi.spyOn(Math, "random").mockReturnValue(0);

    const data = await (await GET(req())).json();

    expect(data).toHaveLength(3);
    expect(new Set(data.map((d: { id: number }) => d.id)).size).toBe(3);

    const first = data[0];
    expect(first).toMatchObject({
      title: expect.any(String),
      album: expect.any(String),
      artist: expect.any(String),
      genres: ["Pop"],
      duration: null,
      preview: null,
    });
    expect(first.poster).toMatch(/^https:\/\/img\//);
  });

  it("falls back to a default genre when the album has none", async () => {
    classicsAvailable = false;
    tracks = [{ id: 1, title: "T1", artist: { id: 1, name: "A1" }, album: { id: 9000, title: "Alb", cover_big: "x" } }];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const u = String(url);
        if (u.includes("/chart/0/tracks")) return jsonRes({ data: tracks });
        if (/\/album\/\d+/.test(u)) return jsonRes({ genres: { data: [] } });
        return jsonRes({});
      })
    );
    const { GET } = await loadRoute();
    vi.spyOn(Math, "random").mockReturnValue(0);

    const data = await (await GET(req())).json();

    expect(data).toHaveLength(1);
    expect(data[0].genres).toEqual(["Música"]);
  });

  it("varies the modern fill between calls", async () => {
    classicsAvailable = false;
    const { GET } = await loadRoute();
    const randomSpy = vi.spyOn(Math, "random").mockReturnValue(0);
    const first = (await (await GET(req())).json()).map((d: { id: number }) => d.id);

    randomSpy.mockReturnValue(0.9);
    const second = (await (await GET(req())).json()).map((d: { id: number }) => d.id);

    expect(first).not.toEqual(second);
  });
});
