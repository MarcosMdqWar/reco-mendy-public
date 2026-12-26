// app/api/peliculas/por-genero/route.js
// Exploración por géneros, sin película base (RF-5).
// Recomendaciones directas por géneros — sin película base.
// Recibe genre IDs, descubre películas y devuelve SSE stream.

const CACHE_TTL_MS = 30 * 60 * 1000; // 30 min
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

const SORT_OPTIONS = ["vote_average.desc", "popularity.desc", "vote_count.desc"];

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const genreParam = searchParams.get("genres"); // "28,12,14"
  const blocked    = new Set(
    (request.headers.get("X-Blocked-Ids") ?? "")
      .split(",").filter(Boolean).map(Number)
  );

  if (!genreParam) {
    return Response.json({ error: "Falta genres" }, { status: 400 });
  }

  const apiKey  = process.env.TMDB_API_KEY;
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const emit = (data) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
      };

      try {
        const genreList  = genreParam.split(",").filter(Boolean);
        // TMDb: coma (,) = AND (debe tener TODOS), pipe (|) = OR (cualquiera).
        // Con más de 3 géneros, AND no devuelve resultados → usar OR.
        const genreIds   = genreList.join(genreList.length > 3 ? "|" : ",");
        const randomSort = SORT_OPTIONS[Math.floor(Math.random() * SORT_OPTIONS.length)];
        const PAGES      = 4;
        const MAX_POOL   = 7;

        // Pool de páginas aleatorias para variedad
        const pool = Array.from({ length: MAX_POOL }, (_, i) => i + 1)
          .sort(() => Math.random() - 0.5)
          .slice(0, PAGES);

        const cacheKey = `${genreIds}-${randomSort}`;
        let allResults = cacheGet(discoverCache, cacheKey);

        if (!allResults) {
          const pages = await Promise.all(
            pool.map(page =>
              fetch(
                `https://api.themoviedb.org/3/discover/movie?api_key=${apiKey}` +
                `&with_genres=${genreIds}&sort_by=${randomSort}` +
                `&vote_count.gte=300&with_runtime.gte=60&page=${page}`
              ).then(r => r.json()).catch(() => ({ results: [] }))
            )
          );
          allResults = pages.flatMap(p => p.results || []);
          cacheSet(discoverCache, cacheKey, allResults);
        }

        // Filtrar bloqueados, deduplicar y shufflear
        const shuffle = arr => arr.map(m => ({ m, s: Math.random() })).sort((a, b) => a.s - b.s).map(x => x.m);
        const seen    = new Set();
        const candidates = shuffle(allResults)
          .filter(m => !blocked.has(m.id))
          .filter(m => { if (seen.has(m.id)) return false; seen.add(m.id); return true; })
          .slice(0, 20);

        // Score simple: rating + popularidad normalizada + random
        const maxPop = Math.max(...candidates.map(m => m.popularity || 1), 1);
        const scored = candidates.map(m => ({
          ...m,
          _score: (m.vote_average / 10) * 0.55 +
                  (m.popularity / maxPop)  * 0.25 +
                  Math.random()            * 0.20,
        })).sort((a, b) => b._score - a._score);

        // Emitir los top 6
        const BATCH_SIZE     = 6;
        const BATCH_DELAY_MS = 400;

        for (let i = 0; i < Math.min(scored.length, BATCH_SIZE); i++) {
          const m = scored[i];
          try {
            const [detailRes, creditsRes, keyRes] = await Promise.all([
              fetch(`https://api.themoviedb.org/3/movie/${m.id}?api_key=${apiKey}&language=es-MX`),
              fetch(`https://api.themoviedb.org/3/movie/${m.id}/credits?api_key=${apiKey}`),
              fetch(`https://api.themoviedb.org/3/movie/${m.id}/keywords?api_key=${apiKey}`),
            ]);
            const detail  = await detailRes.json();
            const credits = await creditsRes.json();
            const keyData = await keyRes.json();

            const director = credits.crew?.find(p => p.job === "Director")?.name ?? null;
            const cast     = credits.cast?.slice(0, 4).map(a => a.name) ?? [];
            const keywords = keyData.keywords?.slice(0, 10).map(k => k.name) ?? [];
            const genres   = detail.genres?.map(g => g.name) ?? [];
            const runtime  = detail.runtime
              ? `${Math.floor(detail.runtime / 60)}h ${detail.runtime % 60}m` : null;

            emit({
              id:         m.id,
              title:      detail.title || m.title,
              year:       detail.release_date ? new Date(detail.release_date).getFullYear() : null,
              poster:     m.poster_path ? `https://image.tmdb.org/t/p/w500${m.poster_path}` : null,
              overview:   detail.overview || null,
              genres,
              runtime,
              director,
              cast,
              keywords,
              popularity: Math.round(m.popularity),
              vote_average: m.vote_average?.toFixed(1),
              score:      Math.round(m._score * 100) / 100,
              profile:    "genre",
              reason:     `Coincide con géneros seleccionados · ★ ${m.vote_average?.toFixed(1)}`,
            });

            if (i < BATCH_SIZE - 1) {
              await new Promise(r => setTimeout(r, BATCH_DELAY_MS));
            }
          } catch { /* candidato inaccesible, saltar */ }
        }

      } catch (error) {
        console.error("Error en por-genero:", error);
        emit({ error: "Error al obtener recomendaciones por género" });
      } finally {
        controller.close();
      }
    }
  });

  return new Response(stream, {
    headers: {
      "Content-Type":  "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection":    "keep-alive",
    },
  });
}
