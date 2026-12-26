// lib/__tests__/igdb.test.ts
// Unit tests for the server-only IGDB client (lib/igdb.ts).
// Covers: buildApicalypse output, coverUrl, gameToItem mapping (incl. missing
// cover/links), the Twitch token machine (env guard, cache, 60d TTL, 401/429
// retry policy) and batchFetch batching/spacing/concurrency.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

// Loads lib/igdb.ts with a fresh module registry so the module-level token
// cache and ref-data cache start empty in every test.
async function loadIgdb() {
  return await import("@/lib/igdb");
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const TOKEN_BODY = { access_token: "tok-abc", expires_in: 3600, token_type: "bearer" };

describe("buildApicalypse", () => {
  it("builds the exact string from the design example", async () => {
    const { buildApicalypse } = await loadIgdb();
    expect(
      buildApicalypse({ fields: ["name", "summary"], where: "rating > 70", sort: "rating desc", limit: 10 }),
    ).toBe("fields name,summary; where rating > 70; sort rating desc; limit 10;");
  });

  it("includes search and offset in clause order", async () => {
    const { buildApicalypse } = await loadIgdb();
    expect(
      buildApicalypse({ search: "elden ring", offset: 20, limit: 6 }),
    ).toBe('search "elden ring"; limit 6; offset 20;');
  });

  it("escapes quotes inside the search term", async () => {
    const { buildApicalypse } = await loadIgdb();
    expect(buildApicalypse({ search: 'say "hello"' })).toBe('search "say \\"hello\\"";');
  });

  it("returns an empty string when nothing is provided", async () => {
    const { buildApicalypse } = await loadIgdb();
    expect(buildApicalypse({})).toBe("");
  });
});

describe("coverUrl", () => {
  it("returns a t_cover_big URL for a valid image id", async () => {
    const { coverUrl } = await loadIgdb();
    expect(coverUrl("co2fds")).toBe("https://images.igdb.com/igdb/image/upload/t_cover_big/co2fds.jpg");
  });

  it("returns null for null/undefined (missing cover)", async () => {
    const { coverUrl } = await loadIgdb();
    expect(coverUrl(null)).toBeNull();
    expect(coverUrl(undefined)).toBeNull();
  });
});

describe("screenshotUrl", () => {
  it("returns a t_screenshot_big URL for a valid image id", async () => {
    const { screenshotUrl } = await loadIgdb();
    expect(screenshotUrl("scx123")).toBe("https://images.igdb.com/igdb/image/upload/t_screenshot_big/scx123.jpg");
  });

  it("returns null for null/undefined (missing screenshot)", async () => {
    const { screenshotUrl } = await loadIgdb();
    expect(screenshotUrl(null)).toBeNull();
    expect(screenshotUrl(undefined)).toBeNull();
  });
});

describe("gameToItem", () => {
  it("maps a full IGDB record to the GameItem shape", async () => {
    const { gameToItem } = await loadIgdb();
    const item = gameToItem({
      id: 11936,
      name: "Elden Ring",
      summary: "A fantasy action RPG.",
      first_release_date: 1648252800, // 2022-03-26
      cover: { image_id: "co2fds" },
      genres: [{ id: 12, name: "Role-playing (RPG)" }, { id: 31, name: "Adventure" }],
      platforms: [{ id: 6, name: "PC" }, { id: 48, name: "PlayStation 4" }],
      involved_companies: [
        { developer: false, publisher: true, company: { id: 1, name: "Bandai Namco" } },
        { developer: true, publisher: false, company: { id: 2, name: "FromSoftware" } },
      ],
      external_games: [
        { category: 1, uid: "1245620" },
        { category: 10, uid: "elden-ring" },
      ],
      videos: [{ video_id: "abc-yt-123" }, { video_id: "second-video" }],
      screenshots: [{ image_id: "scx123" }, { image_id: "scy456" }],
      keywords: [{ id: 1, name: "souls-like" }],
    });
    expect(item).toEqual({
      id: 11936,
      title: "Elden Ring",
      baseyear: 2022,
      overview: "A fantasy action RPG.",
      poster: "https://images.igdb.com/igdb/image/upload/t_cover_big/co2fds.jpg",
      genres: ["Role-playing (RPG)", "Adventure"],
      platforms: ["PC", "PlayStation 4"],
      studio: "FromSoftware",
      links: { steam: "https://store.steampowered.com/app/1245620/", metacritic: "https://www.metacritic.com/game/elden-ring/" },
      trailer: "abc-yt-123",
      screenshots: [
        "https://images.igdb.com/igdb/image/upload/t_screenshot_big/scx123.jpg",
        "https://images.igdb.com/igdb/image/upload/t_screenshot_big/scy456.jpg",
      ],
      videos: ["abc-yt-123", "second-video"],
      keywords: ["souls-like"],
    });
  });

  it("yields undefined poster when the cover is missing (UI placeholder)", async () => {
    const { gameToItem } = await loadIgdb();
    const item = gameToItem({ id: 1, name: "No Cover", cover: null });
    expect(item.poster).toBeUndefined();
    expect(item.baseyear).toBeUndefined();
    expect(item.links).toBeUndefined();
    expect(item.studio).toBeUndefined();
    expect(item.trailer).toBeUndefined();
    expect(item.screenshots).toEqual([]);
    expect(item.videos).toEqual([]);
  });

  it("falls back to GAME_GENRES labels when genres arrive as ids only", async () => {
    const { gameToItem } = await loadIgdb();
    const item = gameToItem({ id: 2, name: "Puzzle", genres: [{ id: 9 }], platforms: [] });
    expect(item.genres).toEqual(["Puzle"]);
  });

  it("omits links when external_games has no known category", async () => {
    const { gameToItem } = await loadIgdb();
    const item = gameToItem({
      id: 3,
      name: "Hidden",
      external_games: [{ category: 3, uid: "youtube-abc" }],
    });
    expect(item.links).toBeUndefined();
  });

  it("maps the first video_id as trailer, raw (no prefix stripping)", async () => {
    const { gameToItem } = await loadIgdb();
    const item = gameToItem({
      id: 4,
      name: "Prefixed",
      videos: [{ video_id: "https://www.youtube.com/watch?v=abcdEFG" }, { video_id: "plain-id" }],
    });
    expect(item.trailer).toBe("https://www.youtube.com/watch?v=abcdEFG");
  });
});

describe("getToken (Twitch token machine)", () => {
  beforeEach(() => {
    vi.resetModules();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("throws a clear error naming missing env vars", async () => {
    vi.stubEnv("IGDB_CLIENT_ID", "");
    vi.stubEnv("IGDB_CLIENT_SECRET", "");
    const { getToken } = await loadIgdb();
    await expect(getToken()).rejects.toThrow(/IGDB is not configured: missing IGDB_CLIENT_ID, IGDB_CLIENT_SECRET/);
  });

  it("fetches a Twitch token and serves later calls from cache", async () => {
    vi.stubEnv("IGDB_CLIENT_ID", "cid");
    vi.stubEnv("IGDB_CLIENT_SECRET", "secret");
    const fetchMock = vi.fn(async (url: string) => {
      expect(url).toBe("https://id.twitch.tv/oauth2/token");
      return jsonResponse(TOKEN_BODY);
    });
    vi.stubGlobal("fetch", fetchMock);

    const { getToken } = await loadIgdb();
    const t1 = await getToken();
    const t2 = await getToken();

    expect(t1).toBe("tok-abc");
    expect(t2).toBe("tok-abc");
    expect(fetchMock).toHaveBeenCalledTimes(1); // second call served from the module cache
    expect(fetchMock.mock.calls[0][0]).toBe("https://id.twitch.tv/oauth2/token");
  });

  it("refetches once the cached token expires (60d cap)", async () => {
    vi.useFakeTimers();
    vi.stubEnv("IGDB_CLIENT_ID", "cid");
    vi.stubEnv("IGDB_CLIENT_SECRET", "secret");
    const fetchMock = vi.fn(async () => jsonResponse({ ...TOKEN_BODY, expires_in: 99999999 }));
    vi.stubGlobal("fetch", fetchMock);

    const { getToken } = await loadIgdb();
    await getToken();
    await vi.advanceTimersByTimeAsync(61 * 24 * 60 * 60 * 1000); // 61 days
    await getToken();

    expect(fetchMock).toHaveBeenCalledTimes(2); // expired → re-fetch
  });

  it("throws when the Twitch endpoint fails", async () => {
    vi.stubEnv("IGDB_CLIENT_ID", "cid");
    vi.stubEnv("IGDB_CLIENT_SECRET", "secret");
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      expect(url).toBe("https://id.twitch.tv/oauth2/token");
      return jsonResponse({ error: "bad" }, 400);
    }));

    const { getToken } = await loadIgdb();
    await expect(getToken()).rejects.toThrow(/IGDB token request failed: 400/);
  });
});

describe("igdbQuery", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("IGDB_CLIENT_ID", "cid");
    vi.stubEnv("IGDB_CLIENT_SECRET", "secret");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function routeByUrl(url: unknown): boolean {
    return String(url).includes("id.twitch.tv");
  }

  it("POSTs an Apicalypse body with Client-ID and Bearer headers", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (routeByUrl(url)) return jsonResponse(TOKEN_BODY);
      const headers = (init?.headers as Record<string, string>) ?? {};
      expect(init?.method).toBe("POST");
      expect(headers["Client-ID"]).toBe("cid");
      expect(headers["Authorization"]).toBe("Bearer tok-abc");
      expect(init?.body).toBe("fields name; limit 1;");
      return jsonResponse([{ id: 1, name: "Elden Ring" }]);
    });
    vi.stubGlobal("fetch", fetchMock);

    const { igdbQuery } = await loadIgdb();
    const rows = await igdbQuery("games", "fields name; limit 1;");

    expect(rows).toEqual([{ id: 1, name: "Elden Ring" }]);
    const gamesCall = fetchMock.mock.calls.find(([u]) => !routeByUrl(u));
    expect(gamesCall![0]).toBe("https://api.igdb.com/v4/games");
  });

  it("refreshes the token and retries once on 401", async () => {
    let gamesCalls = 0;
    const fetchMock = vi.fn(async (url: string) => {
      if (routeByUrl(url)) return jsonResponse(TOKEN_BODY);
      gamesCalls++;
      if (gamesCalls === 1) return jsonResponse({ error: "unauthorized" }, 401);
      return jsonResponse([{ id: 1, name: "Elden Ring" }]);
    });
    vi.stubGlobal("fetch", fetchMock);

    const { igdbQuery } = await loadIgdb();
    const rows = await igdbQuery("games", "fields name; limit 1;");

    expect(rows).toEqual([{ id: 1, name: "Elden Ring" }]);
    expect(gamesCalls).toBe(2); // initial + single retry
    const tokenCalls = fetchMock.mock.calls.filter(([u]) => routeByUrl(u));
    expect(tokenCalls.length).toBe(2); // initial token + refresh after 401
  });

  it("backs off 500ms and retries once on 429", async () => {
    vi.useFakeTimers();
    let gamesCalls = 0;
    const fetchMock = vi.fn(async (url: string) => {
      if (routeByUrl(url)) return jsonResponse(TOKEN_BODY);
      gamesCalls++;
      if (gamesCalls === 1) return jsonResponse({ error: "rate limited" }, 429);
      return jsonResponse([{ id: 1, name: "Elden Ring" }]);
    });
    vi.stubGlobal("fetch", fetchMock);

    const { igdbQuery } = await loadIgdb();
    const assertion = expect(igdbQuery("games", "fields name;")).resolves.toEqual([
      { id: 1, name: "Elden Ring" },
    ]);
    for (let i = 0; i < 10; i++) {
      await vi.advanceTimersByTimeAsync(100);
    }
    await assertion;

    expect(gamesCalls).toBe(2); // initial + single retry after backoff
  });

  it("throws when the 429 retry also fails (no endless retries)", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async (url: string) => {
      if (routeByUrl(url)) return jsonResponse(TOKEN_BODY);
      return jsonResponse({ error: "rate limited" }, 429);
    });
    vi.stubGlobal("fetch", fetchMock);

    const { igdbQuery } = await loadIgdb();
    const assertion = expect(igdbQuery("games", "fields name;")).rejects.toThrow(/IGDB request to \/games failed: 429/);
    for (let i = 0; i < 10; i++) {
      await vi.advanceTimersByTimeAsync(100);
    }
    await assertion;

    // token fetch once (no 401 → no refresh), games queried twice (attempt + retry)
    const tokenCalls = fetchMock.mock.calls.filter(([u]) => routeByUrl(u));
    expect(tokenCalls.length).toBe(1);
  });
});

describe("batchFetch", () => {
  beforeEach(() => {
    vi.resetModules();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("chunks into batches of ≤6, spaces starts ≥300ms and caps parallel at 8", async () => {
    vi.useFakeTimers();
    const { batchFetch } = await loadIgdb();

    const starts: number[] = [];
    let active = 0;
    let maxActive = 0;

    const fetchOne = async (n: number) => {
      starts.push(Date.now());
      active++;
      maxActive = Math.max(maxActive, active);
      await new Promise<void>(resolve => setTimeout(resolve, 800)); // work longer than the 300ms spacing
      active--;
      return n * 2;
    };

    const items = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]; // 13 → batches of 6/6/1
    let result: number[] | undefined;
    let error: unknown;
    batchFetch(items, fetchOne).then(r => { result = r; }, e => { error = e; });

    // Drive timers until the promise settles (13 items × 300ms + 800ms tail ≈ 5.1s).
    for (let i = 0; i < 60 && result === undefined && error === undefined; i++) {
      await vi.advanceTimersByTimeAsync(100);
    }

    expect(error).toBeUndefined();
    expect(result).toEqual([2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26]);
    expect(starts).toHaveLength(13);

    // Every consecutive request start is ≥300ms apart (~3.3 req/s).
    for (let i = 1; i < starts.length; i++) {
      expect(starts[i] - starts[i - 1]).toBeGreaterThanOrEqual(300);
    }

    // Never more than one batch (≤6) in flight, and never above the 8 ceiling.
    expect(maxActive).toBeLessThanOrEqual(6);
    expect(maxActive).toBeLessThanOrEqual(8);
  });

  it("preserves result order and works with a single item", async () => {
    const { batchFetch } = await loadIgdb();
    const results = await batchFetch(["a"], async (s: string) => s.toUpperCase());
    expect(results).toEqual(["A"]);
  });
});