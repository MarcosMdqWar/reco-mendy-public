// lib/random-games.ts
// Random IGDB games for /api/videojuegos/random.
// Mirrors the project pattern: lib/random-movies.ts / lib/random-series.ts
// hold the random logic and the route only calls the helper.
// Unlike movies/series (curated TMDb id lists), games use a quality pool
// query against IGDB: main games (category = null in IGDB v4) with a solid
// rating and enough votes, sorted by rating desc. A random offset inside
// IGDB's cap keeps variety without depending on a curated list.

import { igdbQuery, buildApicalypse, gameToItem } from "@/lib/igdb";
import type { IgdbGame } from "@/lib/igdb";

// Single Apicalypse field set covering every GameItem field.
const RANDOM_GAME_FIELDS = [
  "name",
  "summary",
  "first_release_date",
  "cover.image_id",
  "genres.name",
  "platforms.name",
  "involved_companies.company.name",
  "involved_companies.developer",
  "involved_companies.publisher",
  "external_games.uid",
  "external_games.category",
  "keywords.name",
  "videos.video_id",
  "screenshots.image_id",
];

// Random offset within a quality pool: main games (category 0) with a solid
// rating and enough votes, sorted by rating desc. 800 is well inside IGDB's
// offset cap and far below the pool size, so the batch is never empty in
// practice; callers still guard the pathological case.
const MAX_OFFSET = 800;
const BATCH_LIMIT = 10;

// NOTE: in IGDB v4 the `category` enum stores main games as `null` (it used
// to be 0). Filtering with `category = 0` returns an empty array silently —
// always use `category = null` here.
const QUALITY_WHERE = "category = null & rating > 60 & rating_count > 50";

export interface RandomGameOptions {
  count?: number;
}

// Fetches a random-quality batch from IGDB and returns up to `count` games
// as GameItem-shaped objects (already mapped via gameToItem).
export async function getRandomGames(options: RandomGameOptions = {}): Promise<ReturnType<typeof gameToItem>[]> {
  const { count = 2 } = options;
  const offset = Math.floor(Math.random() * MAX_OFFSET);
  const games = await igdbQuery<IgdbGame>(
    "games",
    buildApicalypse({
      fields: RANDOM_GAME_FIELDS,
      where: QUALITY_WHERE,
      sort: "rating desc",
      limit: BATCH_LIMIT,
      offset,
    })
  );

  // Shuffle the batch for variety, then slice the requested count.
  const shuffled = games
    .map(g => ({ g, s: Math.random() }))
    .sort((a, b) => a.s - b.s)
    .slice(0, count)
    .map(x => x.g);

  return shuffled.map(gameToItem);
}