// lib/igdb.ts
// Server-only IGDB client: Twitch OAuth token machine + Apicalypse POST queries.
//
// IMPORTANT: never import this module from client code. It reads server-only
// environment variables (IGDB_CLIENT_ID / IGDB_CLIENT_SECRET) and caches the
// access token in module memory. A runtime guard fails fast if this module is
// ever evaluated inside a browser bundle.
//
// IGDB API: https://api-docs.igdb.com/
// - Token:   POST https://id.twitch.tv/oauth2/token (client-credentials grant)
// - Query:   POST https://api.igdb.com/v4/{endpoint} with an Apicalypse body
// - Headers: Client-ID + Authorization: Bearer <token>

import { GAME_GENRES } from "@/lib/genres";

// ── Constants ────────────────────────────────────────────────────

const API_BASE = "https://api.igdb.com/v4";
const TOKEN_URL = "https://id.twitch.tv/oauth2/token";
const IMAGE_URL = "https://images.igdb.com/igdb/image/upload/t_cover_big";
const SCREENSHOT_URL = "https://images.igdb.com/igdb/image/upload/t_screenshot_big";
const TOKEN_MAX_TTL_MS = 60 * 24 * 60 * 60 * 1000; // cap the Twitch token at 60 days
const RATE_LIMIT_BACKOFF_MS = 500; // 429 → wait before a single retry

// IGDB external_game.category enum (legacy values).
const EXTERNAL_GAME = { STEAM: 1, METACRITIC: 10 } as const;

// ── Types ────────────────────────────────────────────────────────

export interface GameItem {
  id: number;
  title: string;
  baseyear?: number;
  overview?: string;
  poster?: string;
  genres?: string[];
  platforms?: string[];
  studio?: string;
  links?: { steam?: string; metacritic?: string };
  trailer?: string;
  screenshots?: string[];
  videos?: string[];
  keywords?: string[];
}

// Minimal shape of an IGDB /games record with the nested fields we request.
// Nested objects arrive with `name` only when the caller requested it via
// Apicalypse (e.g. `fields genres.name`); otherwise they may only carry `id`.
export interface IgdbGame {
  id: number;
  name?: string;
  summary?: string;
  first_release_date?: number; // Unix seconds
  cover?: { image_id?: string } | null;
  genres?: Array<{ id?: number; name?: string }>;
  platforms?: Array<{ id?: number; name?: string }>;
  involved_companies?: Array<{
    developer?: boolean;
    publisher?: boolean;
    company?: { id?: number; name?: string };
  }>;
  external_games?: Array<{ category?: number; uid?: string }>;
  screenshots?: Array<{ image_id?: string }> | null;
  videos?: Array<{ video_id?: string }>;
  keywords?: Array<{ id?: number; name?: string }>;
}

// ── Token machine (Twitch OAuth client-credentials) ──────────────

interface TokenCacheEntry {
  token: string;
  expiresAt: number;
}

let tokenCache: TokenCacheEntry | null = null;

function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function requireClientId(): string {
  if (typeof window !== "undefined") {
    throw new Error("lib/igdb.ts is server-only — do not import it from client code.");
  }
  const id = process.env.IGDB_CLIENT_ID;
  if (!id) {
    throw new Error(
      "IGDB is not configured: set IGDB_CLIENT_ID in the server environment (see .env.example).",
    );
  }
  return id;
}

// Returns the cached access token, or fetches a fresh one from Twitch.
// Throws a clear error naming the missing env var(s) when not configured.
export async function getToken(): Promise<string> {
  if (typeof window !== "undefined") {
    throw new Error("lib/igdb.ts is server-only — do not import it from client code.");
  }
  const clientId = process.env.IGDB_CLIENT_ID;
  const clientSecret = process.env.IGDB_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    const missing = [clientId ? null : "IGDB_CLIENT_ID", clientSecret ? null : "IGDB_CLIENT_SECRET"]
      .filter(Boolean)
      .join(", ");
    throw new Error(
      `IGDB is not configured: missing ${missing} in the server environment (see .env.example).`,
    );
  }

  if (tokenCache && tokenCache.expiresAt > Date.now()) {
    return tokenCache.token;
  }

  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "client_credentials",
    }),
  });

  if (!res.ok) {
    throw new Error(`IGDB token request failed: ${res.status} ${res.statusText}`);
  }

  const data = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) {
    throw new Error("IGDB token request returned no access_token.");
  }

  // Trust the server-reported TTL but never hold a token beyond 60 days.
  const ttlMs = Math.min((data.expires_in ?? TOKEN_MAX_TTL_MS) * 1000, TOKEN_MAX_TTL_MS);
  tokenCache = { token: data.access_token, expiresAt: Date.now() + ttlMs };
  return tokenCache.token;
}

// ── Apicalypse query builder ─────────────────────────────────────

export interface ApicalypseQuery {
  fields?: string[];
  search?: string;
  where?: string;
  sort?: string;
  limit?: number;
  offset?: number;
}

// Builds an Apicalypse string, e.g.:
//   `fields name,summary; where rating > 70; sort rating desc; limit 10;`
export function buildApicalypse(q: ApicalypseQuery): string {
  const parts: string[] = [];
  if (q.fields && q.fields.length > 0) parts.push(`fields ${q.fields.join(",")};`);
  if (q.search) parts.push(`search "${q.search.replace(/"/g, '\\"')}";`);
  if (q.where) parts.push(`where ${q.where};`);
  if (q.sort) parts.push(`sort ${q.sort};`);
  if (typeof q.limit === "number") parts.push(`limit ${q.limit};`);
  if (typeof q.offset === "number") parts.push(`offset ${q.offset};`);
  return parts.join(" ");
}

// ── Low-level query with retry policy ───────────────────────
//
// 401 → drop the cached token, fetch a fresh one, retry once.
// 429 → 500 ms backoff, then retry once.
// A second failure (same status) throws; the caller turns it into {error}.

async function rawQuery(
  endpoint: string,
  body: string,
  clientId: string,
  token: string,
): Promise<Response> {
  return fetch(`${API_BASE}/${endpoint}`, {
    method: "POST",
    headers: {
      "Client-ID": clientId,
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      "Content-Type": "text/plain",
    },
    body,
  });
}

export async function igdbQuery<T>(endpoint: string, apicalypse: string): Promise<T[]> {
  const clientId = requireClientId();
  const token = await getToken();

  let res = await rawQuery(endpoint, apicalypse, clientId, token);

  if (res.status === 401) {
    // Stale token: invalidate the cache, fetch a fresh one and retry once.
    tokenCache = null;
    const freshToken = await getToken();
    res = await rawQuery(endpoint, apicalypse, clientId, freshToken);
  }

  if (res.status === 429) {
    await delay(RATE_LIMIT_BACKOFF_MS);
    res = await rawQuery(endpoint, apicalypse, clientId, token);
  }

  if (!res.ok) {
    throw new Error(`IGDB request to /${endpoint} failed: ${res.status} ${res.statusText}`);
  }

  return (await res.json()) as T[];
}

// ── Batching (rate-limit aware) ─────────────────────────────
//
// Chunks `items` into batches of ≤6, reserves a ≥300 ms start slot between
// every request (~3.3 req/s vs IGDB's ~4 rps budget) and never exceeds
// `maxParallel` in-flight requests (IGDB's concurrency ceiling is 8).
// 401/429 handling is delegated to `fetchOne` (typically igdbQuery).

export interface BatchOptions {
  batchSize?: number;
  spacingMs?: number;
  maxParallel?: number;
}

export async function batchFetch<T, R>(
  items: T[],
  fetchOne: (item: T) => Promise<R>,
  opts: BatchOptions = {},
): Promise<R[]> {
  const { batchSize = 6, spacingMs = 300, maxParallel = 8 } = opts;
  const results: R[] = [];
  const startTimes: number[] = [];
  let inFlight = 0;

  const run = async (item: T): Promise<R> => {
    while (inFlight >= maxParallel) await delay(25);
    inFlight++;
    try {
      // Reserve the next start slot atomically (no await before push).
      const now = Date.now();
      const prev = startTimes.length > 0 ? startTimes[startTimes.length - 1] : 0;
      const slot = Math.max(now, prev + spacingMs);
      startTimes.push(slot);
      if (slot - now > 0) await delay(slot - now);
      return await fetchOne(item);
    } finally {
      inFlight--;
    }
  };

  for (let i = 0; i < items.length; i += batchSize) {
    const batch = items.slice(i, i + batchSize);
    results.push(...(await Promise.all(batch.map(run))));
  }

  return results;
}

// ── Reference data cache (genres/platforms/companies, 24 h TTL) ──

const REF_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const refCache = new Map<string, { data: unknown; expiresAt: number }>();

export async function getRefData<T extends { id: number }>(
  endpoint: string,
  fields = "id,name",
): Promise<T[]> {
  const cached = refCache.get(endpoint);
  if (cached && cached.expiresAt > Date.now()) return cached.data as T[];
  const rows = await igdbQuery<T>(
    endpoint,
    buildApicalypse({ fields: fields.split(","), limit: 500 }),
  );
  refCache.set(endpoint, { data: rows, expiresAt: Date.now() + REF_CACHE_TTL_MS });
  return rows;
}

export function getGenres(): Promise<{ id: number; name: string }[]> {
  return getRefData<{ id: number; name: string }>("genres");
}

export function getPlatforms(): Promise<{ id: number; name: string }[]> {
  return getRefData<{ id: number; name: string }>("platforms");
}

// ── Mapping helpers ──────────────────────────────────────────────

// Static fallback so genre ids without a nested `name` still map to a label.
const GENRE_NAME_BY_ID = new Map(GAME_GENRES.map(g => [g.id, g.name]));

export function coverUrl(imageId: string | null | undefined): string | null {
  if (!imageId) return null;
  return `${IMAGE_URL}/${imageId}.jpg`;
}

// Same as coverUrl but for in-game screenshots (t_screenshot_big).
export function screenshotUrl(imageId: string | null | undefined): string | null {
  if (!imageId) return null;
  return `${SCREENSHOT_URL}/${imageId}.jpg`;
}

// Prefers the developer, then the publisher, then any involved company.
function pickStudio(g: IgdbGame): string | undefined {
  const companies = g.involved_companies ?? [];
  if (companies.length === 0) return undefined;
  const developer = companies.find(c => c.developer && c.company?.name);
  if (developer?.company?.name) return developer.company.name;
  const publisher = companies.find(c => c.publisher && c.company?.name);
  if (publisher?.company?.name) return publisher.company.name;
  const first = companies.find(c => c.company?.name);
  return first?.company?.name;
}

// Maps external_game entries to store links. uid is numeric for Steam and a
// slug for Metacritic. Returns undefined when no known external game exists.
function pickLinks(g: IgdbGame): { steam?: string; metacritic?: string } | undefined {
  const links: { steam?: string; metacritic?: string } = {};
  for (const eg of g.external_games ?? []) {
    if (!eg.uid) continue;
    if (eg.category === EXTERNAL_GAME.STEAM) {
      links.steam = `https://store.steampowered.com/app/${eg.uid}/`;
    } else if (eg.category === EXTERNAL_GAME.METACRITIC) {
      links.metacritic = `https://www.metacritic.com/game/${eg.uid}/`;
    }
  }
  return links.steam || links.metacritic ? links : undefined;
}

// Maps an IGDB /games record to the client GameItem shape
// name→title, cover→poster (t_cover_big), first_release_date→baseyear,
// summary→overview, videos[0].video_id→trailer; genres/platforms/studio are
// plain strings. A missing cover yields an undefined poster so the UI renders
// its placeholder.
export function gameToItem(g: IgdbGame): GameItem {
  const genres = (g.genres ?? [])
    .map(gen => gen.name ?? GENRE_NAME_BY_ID.get(gen.id ?? -1))
    .filter((name): name is string => Boolean(name));
  const platforms = (g.platforms ?? [])
    .map(p => p.name)
    .filter((name): name is string => Boolean(name));

  const year = g.first_release_date ? new Date(g.first_release_date * 1000).getFullYear() : NaN;

  return {
    id: g.id,
    title: g.name ?? `Game ${g.id}`,
    baseyear: Number.isNaN(year) ? undefined : year,
    overview: g.summary,
    poster: coverUrl(g.cover?.image_id) ?? undefined,
    genres,
    platforms,
    studio: pickStudio(g),
    links: pickLinks(g),
    trailer: g.videos?.[0]?.video_id || undefined,
    screenshots: (g.screenshots ?? [])
      .map(s => screenshotUrl(s.image_id))
      .filter((url): url is string => Boolean(url)),
    videos: (g.videos ?? [])
      .map(v => v.video_id)
      .filter((id): id is string => Boolean(id)),
    keywords: (g.keywords ?? [])
      .map(k => k.name)
      .filter((name): name is string => Boolean(name)),
  };
}