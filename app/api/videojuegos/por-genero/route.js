// app/api/videojuegos/por-genero/route.js
// Exploración por género/humor de videojuegos (RF-5).
// Exploración por género/humor de videojuegos — espejo de peliculas/por-genero con
// IGDB como fuente de datos. Acepta ?genres= (ids de género de IGDB separados por
// comas, el contrato de MediaPage/GenreSelector), ?genero= (un nombre de GAME_GENRES)
// o ?mood= (una clave de GAME_MOODS). Resuelve a ids de género de IGDB, consulta /games
// y emite objetos con forma de GameItem vía SSE con caché en memoria de 30 minutos.

import { igdbQuery, buildApicalypse, gameToItem } from "@/lib/igdb";
import { GAME_GENRES, GAME_MOODS } from "@/lib/genres";

const CACHE_TTL_MS = 30 * 60 * 1000; // 30 min — same as peliculas por-genero
const discoverCache = new Map();
function cacheGet(map, key) {
  const entry = map.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) { map.delete(key); return null; }
  return entry.data;
}
function cacheSet(map, key, data) {
  map.set(key, { data, expiresAt: Date.now() + CACHE_TTL_MS });
}

// Mismo conjunto de campos que buscar/detalles: el contrato GameItem completo en una sola consulta.
const FIELDS = [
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

const SORT_OPTIONS = ["rating desc", "total_rating desc", "rating_count desc"];

// Resuelve la selección de género de la solicitud a ids de género de IGDB:
//   ?genres=5,8    → ids numéricos (contrato de MediaPage/GenreSelector)
//   ?genero=Rol    → un solo nombre de GAME_GENRES (sin distinguir mayúsculas)
//   ?mood=retro    → clave de GAME_MOODS → sus ids de género
// Devuelve null cuando no hay nada resoluble.
function resolveGenreIds(searchParams) {
  const genresParam = searchParams.get("genres");
  if (genresParam) {
    const ids = genresParam
      .split(",")
      .map(Number)
      .filter(n => Number.isInteger(n) && n > 0);
    return ids.length ? ids : null;
  }

  const generoParam = searchParams.get("genero");
  if (generoParam) {
    const name = generoParam.trim().toLowerCase();
    const hit = GAME_GENRES.find(g => g.name.toLowerCase() === name);
    return hit ? [hit.id] : null;
  }

  const moodParam = searchParams.get("mood");
  if (moodParam) {
    const mood = GAME_MOODS[moodParam.trim().toLowerCase()];
    return mood ? [...mood.genres] : null;
  }

  return null;
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const blocked = new Set(
    (request.headers.get("X-Blocked-Ids") ?? "")
      .split(",").filter(Boolean).map(Number)
  );

  const genreIds = resolveGenreIds(searchParams);
  if (!genreIds) {
    return Response.json({ error: "Falta genres, genero o mood" }, { status: 400 });
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const emit = (data) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
      };

      try {
        // Opción de orden aleatoria + caché con clave por conjunto de géneros, como peliculas.
        const randomSort = SORT_OPTIONS[Math.floor(Math.random() * SORT_OPTIONS.length)];
        const cacheKey = `${genreIds.join(",")}-${randomSort}`;
        let pool = cacheGet(discoverCache, cacheKey);

        if (!pool) {
// genres = (...) es "any-of" (relación de array en IGDB), así que los 3
// géneros de un mood devuelven videojuegos que coincidan con cualquiera — la
// misma semántica OR que la ruta de peliculas usa para más de 3 géneros.
          pool = await igdbQuery(
            "games",
            buildApicalypse({
              fields: FIELDS,
              where: `genres = (${genreIds.join(",")}) & rating_count > 30 & category = null`,
              sort: randomSort,
              limit: 60,
            })
          );
          cacheSet(discoverCache, cacheKey, pool);
        }

        // Filtrar bloqueados, deduplicar y mezclar para variedad.
        const shuffle = arr => arr.map(g => ({ g, s: Math.random() })).sort((a, b) => a.s - b.s).map(x => x.g);
        const seen = new Set();
        const candidates = shuffle(pool)
          .filter(g => !blocked.has(g.id))
          .filter(g => { if (seen.has(g.id)) return false; seen.add(g.id); return true; })
          .slice(0, 20);

        // Puntaje simple: rating (0-100) normalizado + aleatorio, como peliculas.
        const scored = candidates.map(g => ({
          ...g,
          _score: ((g.rating ?? 0) / 100) * 0.6 + Math.random() * 0.4,
        })).sort((a, b) => b._score - a._score);

        // Emitir los 6 mejores GameItems vía SSE.
        const BATCH_SIZE = 6;
        const BATCH_DELAY_MS = 400;
        for (let i = 0; i < Math.min(scored.length, BATCH_SIZE); i++) {
          const g = scored[i];
          emit({
            ...gameToItem(g),
            rating: g.rating ? g.rating.toFixed(1) : null,
            score: Math.round(g._score * 100) / 100,
            profile: "genre",
            reason: `Coincide con géneros seleccionados · ★ ${g.rating ? g.rating.toFixed(1) : "—"}`,
          });
          if (i < BATCH_SIZE - 1) {
            await new Promise(r => setTimeout(r, BATCH_DELAY_MS));
          }
        }
      } catch (error) {
// lib/igdb.ts lanza un mensaje claro cuando faltan IGDB_CLIENT_ID/SECRET —
// exponerlo como el {error} consistente dentro del stream.
        if (String(error?.message ?? "").includes("not configured")) {
          emit({ error: "IGDB credentials not configured" });
        } else {
          console.error("Error en videojuegos/por-genero:", error);
          emit({ error: "Error al obtener recomendaciones por género" });
        }
      } finally {
        controller.close();
      }
    }
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection": "keep-alive",
    },
  });
}