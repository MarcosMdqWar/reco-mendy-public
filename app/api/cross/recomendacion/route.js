// app/api/cross/recomendacion/route.js
// Recomendación cruzada por embeddings (RF-6, RF-8).
// Película → series, serie → películas, videojuegos → películas + series,
// música → artista similar. Feature PRO: solo usuarios con rol 'pro'.
// Flujo:
//   1. Auth PRO (cookie pb_token)
//   2. Embedding del contenido base (overview + géneros + keywords) con nomic-embed-text
//   3. Discover del tipo destino (género + era ±20 años)
//   4. Enriquecer candidatos y scorear por cosineSim contra el base
//   5. Emitir el mejor candidato por SSE
import { getEmbedding, cosineSim } from "@/lib/embeddings";
import PocketBase from "pocketbase";

async function isProUser(request) {
  try {
    const token = request.cookies?.get?.('pb_token')?.value;
    if (!token) return false;
    const pb = new PocketBase(process.env.NEXT_PUBLIC_POCKETBASE_URL ?? 'http://127.0.0.1:8090');
    pb.authStore.save(token, null);
    const user = await pb.collection('users').authRefresh();
    return user.record.role === 'pro';
  } catch {
    return false;
  }
}

// Texto que se embebe para cada contenido (mismo formato que el slot "plot")
const makeEmbeddingText = (overview, genres, keywords) =>
  [
    genres?.length ? `Géneros: ${genres.join(", ")}.` : null,
    keywords?.length ? `Palabras clave (en ingles): ${keywords.join(", ")}.` : null,
    overview || null,
  ].filter(Boolean).join(" ");

// Valid sources. `to` is the single opposite type for peliculas/series;
// videojuegos targets BOTH pools (merged) so `to` stays null for it.
// musica recommends a similar artist (Deezer related artists).
const VALID_FROM = ["peliculas", "series", "videojuegos", "musica"];

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const fromId = searchParams.get("fromId");
  const from   = searchParams.get("from"); // "peliculas" | "series" | "videojuegos" | "musica"
  if (!fromId || !from) {
    return Response.json({ error: "Faltan fromId/from" }, { status: 400 });
  }
  if (!VALID_FROM.includes(from)) {
    return Response.json({ error: "from inválido" }, { status: 400 });
  }
  const to = from === "peliculas" ? "series" : from === "series" ? "peliculas" : null;
  const isVideoGames = from === "videojuegos";
  const isMusic = from === "musica";

  // ── Guard PRO ──
  if (!(await isProUser(request))) {
    return Response.json({ error: "Exclusivo usuarios PRO" }, { status: 403 });
  }

  const apiKey  = process.env.TMDB_API_KEY;
  const baseUrl = process.env.INTERNAL_BASE_URL ?? `http://127.0.0.1:${process.env.PORT ?? 3000}`;
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const emit = (data) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
      };

      try {
        // ── Música: artista similar (Deezer related artists) ──
        if (isMusic) {
          const musicType = searchParams.get("type") === "album" ? "album" : "track";
          try {
            const baseRes = await fetch(
              `${baseUrl}/api/musica/detalles?id=${fromId}&type=${musicType}`
            );
            if (!baseRes.ok) {
              emit({ error: "No se encontró la canción base" });
              return;
            }
            const baseItem = await baseRes.json();
            const artistId = baseItem.artist_id;
            if (!artistId) {
              emit({ error: "No se encontró el artista de la canción base" });
              return;
            }

            const related = await fetch(
              `https://api.deezer.com/artist/${artistId}/related?limit=8`
            ).then((r) => r.json()).catch(() => null);
            const relatedArtists = (related?.data || []).filter(
              (a) => String(a.id) !== String(artistId)
            );
            if (relatedArtists.length === 0) {
              emit({ error: "No se encontraron artistas similares" });
              return;
            }

            const shuffled = relatedArtists
              .map((a) => ({ a, s: Math.random() }))
              .sort((x, y) => x.s - y.s)
              .map((x) => x.a);

            let picked = null;
            for (const artist of shuffled.slice(0, 4)) {
              const path = musicType === "album"
                ? `artist/${artist.id}/albums?limit=5`
                : `artist/${artist.id}/top?limit=5`;
              const pool = await fetch(`https://api.deezer.com/${path}`)
                .then((r) => r.json())
                .catch(() => null);
              const items = (pool?.data || []).filter(
                (t) => String(t.id) !== String(fromId)
              );
              if (items.length > 0) {
                picked = { artist, item: items[Math.floor(Math.random() * items.length)] };
                break;
              }
              await new Promise((r) => setTimeout(r, 120));
            }
            if (!picked) {
              emit({ error: "No se encontró una coincidencia" });
              return;
            }

            const detailRes = await fetch(
              `${baseUrl}/api/musica/detalles?id=${picked.item.id}&type=${musicType}`
            );
            if (!detailRes.ok) {
              emit({ error: "No se pudo cargar la recomendación" });
              return;
            }
            const detail = await detailRes.json();
            emit({
              ...detail,
              year: detail.release_date ? String(detail.release_date).slice(0, 4) : null,
              profile: "cross",
              reason: `Artista similar (${picked.artist.name})`,
              mediaType: "musica",
            });
          } catch {
            emit({ error: "Error al buscar artistas similares" });
          }
          return;
        }

        // ── 1. Contenido base ──────────────────────────────
        const baseRes = await fetch(`${baseUrl}/api/${from}/detalles?id=${fromId}`);
        const baseItem = await baseRes.json();

        // ── 2. Embedding base ──────────────────────────────
        const baseEmbedding = await getEmbedding(
          makeEmbeddingText(baseItem.overview, baseItem.genres, baseItem.keywords)
        );
        if (!baseEmbedding) {
          emit({ error: "No se pudo generar el embedding del contenido base" });
          return;
        }

        // ── 3b. Videojuegos → merged peliculas + series target pools ──
        // IGDB genre IDs are incompatible with TMDb genre IDs, so the pools
        // are NOT genre-filtered: similarity is embedding-only.
        if (isVideoGames) {
          const SPECS = [
            { path: "discover/movie", route: "peliculas", mediaType: "peliculas",
              common: "&sort_by=popularity.desc&vote_count.gte=400&with_runtime.gte=60",
              dateField: "primary_release_date" },
            { path: "discover/tv", route: "series", mediaType: "series",
              common: "&sort_by=popularity.desc&vote_count.gte=200&with_runtime.gte=20",
              dateField: "first_air_date" },
          ];
          const baseYear = baseItem.year || baseItem.baseyear || null;
          const DISCOVER_PAGES = 3;
          const MAX_PAGE_POOL  = 6;
          const shuffle = (arr) => arr.map(m => ({ m, s: Math.random() })).sort((a, b) => a.s - b.s).map(x => x.m);

          const fetchDiscoverPages = async (path, params) => {
            const pool = Array.from({ length: MAX_PAGE_POOL }, (_, i) => i + 1)
              .sort(() => Math.random() - 0.5)
              .slice(0, DISCOVER_PAGES);
            const pages = await Promise.all(
              pool.map(page =>
                fetch(`https://api.themoviedb.org/3/${path}?api_key=${apiKey}` + params + `&page=${page}`)
                  .then(r => r.json()).catch(() => ({ results: [] }))
              )
            );
            return pages.flatMap(p => p.results || []);
          };

          const poolResults = await Promise.all(
            SPECS.map(async spec => {
              const eraParams = baseYear
                ? `&${spec.dateField}.gte=${baseYear - 20}-01-01&${spec.dateField}.lte=${baseYear + 20}-12-31`
                : "";
              const pages = await fetchDiscoverPages(spec.path, spec.common + eraParams);
              return pages.map(p => ({ ...p, _route: spec.route, _mediaType: spec.mediaType }));
            })
          );

          const dedup = (arr) => arr.filter((m, i, a) => a.findIndex(x => x.id === m.id) === i);
          const merged = dedup([...shuffle(poolResults[0]), ...shuffle(poolResults[1])]);
          const candidates = merged
            .filter(m => String(m.id) !== String(fromId))
            .slice(0, 24);

          // ── Enriquecer candidatos (detalle de su tipo destino) ──
          const BATCH_SIZE = 8;
          const BATCH_DELAY_MS = 600;
          const sleep = ms => new Promise(r => setTimeout(r, ms));

          const fetchDetail = async (item) => {
            try {
              const res = await fetch(`${baseUrl}/api/${item._route}/detalles?id=${item.id}`);
              // Descartar respuestas de error: sin id no es un detalle válido.
              if (!res.ok) return null;
              const data = await res.json();
              if (!data?.id) return null;
              return {
                ...data,
                id: item.id,
                mediaType: item._mediaType,
                poster: item.poster_path ? `https://image.tmdb.org/t/p/w500${item.poster_path}` : null,
              };
            } catch { return null; }
          };

          let best = null;
          let bestSim = -1;
          for (let i = 0; i < candidates.length; i += BATCH_SIZE) {
            const batch = candidates.slice(i, i + BATCH_SIZE);
            const results = (await Promise.all(batch.map(fetchDetail))).filter(Boolean);
            for (const c of results) {
              const vector = await getEmbedding(
                makeEmbeddingText(c.overview, c.genres, c.keywords)
              );
              if (!vector) continue;
              const sim = cosineSim(baseEmbedding, vector);
              if (sim > bestSim) {
                bestSim = sim;
                best = c;
              }
            }
            if (i + BATCH_SIZE < candidates.length) await sleep(BATCH_DELAY_MS);
          }

          if (best && bestSim > 0) {
            emit({
              id:       best.id,
              title:    best.title,
              year:     best.year || null,
              poster:   best.poster || null,
              overview: best.overview || null,
              genres:   best.genres || null,
              score:    Math.round(bestSim * 100) / 100,
              profile:  "cross",
              reason:   `Similitud de trama (${(bestSim * 100).toFixed(0)}%)`,
              cast:     best.cast || best.actors || null,
              keywords: best.keywords || null,
              runtime:  best.runtime ?? null,
              seasons:  best.seasons ?? null,
              networks: best.networks ?? null,
              creators: best.creators ?? null,
              vote_average: best.vote_average ?? best.rating ?? null,
              popularity:   best.popularity ?? null,
              mediaType:    best.mediaType, // client opens the right modal
            });
          } else {
            emit({ error: "No se encontró una coincidencia suficientemente fuerte" });
          }
          return;
        }

        // ── 3. Discover del tipo destino ───────────────────
        const isMovieDest = to === "peliculas";
        const discoverPath = isMovieDest ? "discover/movie" : "discover/tv";
        const COMMON_PARAMS =
          `&sort_by=popularity.desc&vote_count.gte=${isMovieDest ? 400 : 200}` +
          (isMovieDest ? "&with_runtime.gte=60" : "&with_runtime.gte=20");

        const DISCOVER_PAGES = 3;
        const MAX_PAGE_POOL  = 6;
        const shuffle = (arr) => arr.map(m => ({ m, s: Math.random() })).sort((a, b) => a.s - b.s).map(x => x.m);

        const fetchDiscoverPages = async (params) => {
          const pool = Array.from({ length: MAX_PAGE_POOL }, (_, i) => i + 1)
            .sort(() => Math.random() - 0.5)
            .slice(0, DISCOVER_PAGES);
          const pages = await Promise.all(
            pool.map(page =>
              fetch(`https://api.themoviedb.org/3/${discoverPath}?api_key=${apiKey}` + params + `&page=${page}`)
                .then(r => r.json()).catch(() => ({ results: [] }))
            )
          );
          return pages.flatMap(p => p.results || []);
        };

        const baseYear  = baseItem.year || null;
        const eraParams = baseYear
          ? (isMovieDest
              ? `&primary_release_date.gte=${baseYear - 20}-01-01&primary_release_date.lte=${baseYear + 20}-12-31`
              : `&first_air_date.gte=${baseYear - 20}-01-01&first_air_date.lte=${baseYear + 20}-12-31`)
          : "";

        // Usar el primer género del contenido base para filtrar el discover destino.
        // Los detalles expusieron nombres; TMDb discover recibe IDs, así que cruzamos
        // por el endpoint de géneros de TMDb si el base no trae ids. (Ver nota abajo.)
        let genreIdForDiscover = null;
        if (baseItem.genres?.length) {
          const genreListRes = await fetch(
            `https://api.themoviedb.org/3/genre/${isMovieDest ? "movie" : "tv"}/list?api_key=${apiKey}&language=es-MX`
          ).then(r => r.json()).catch(() => ({ genres: [] }));
          const match = (genreListRes.genres || []).find(g => g.name === baseItem.genres[0]);
          genreIdForDiscover = match?.id ?? null;
        }

        const poolResults = await Promise.all([
          genreIdForDiscover
            ? fetchDiscoverPages(`&with_genres=${genreIdForDiscover}` + COMMON_PARAMS)
            : Promise.resolve([]),
          baseYear
            ? fetchDiscoverPages(`&with_genres=${genreIdForDiscover ?? ""}` + COMMON_PARAMS + eraParams)
            : Promise.resolve([]),
        ]);

        const dedup = (arr) => arr.filter((m, i, a) => a.findIndex(x => x.id === m.id) === i);
        const merged = dedup([...shuffle(poolResults[0]), ...shuffle(poolResults[1])]);
        const candidates = merged
          .filter(m => String(m.id) !== String(fromId))
          .slice(0, 24);

        // ── 4. Enriquecer candidatos (detalles del tipo destino) ──
        const BATCH_SIZE = 8;
        const BATCH_DELAY_MS = 600;
        const sleep = ms => new Promise(r => setTimeout(r, ms));

        const fetchDetail = async (item) => {
          try {
            const res = await fetch(`${baseUrl}/api/${to}/detalles?id=${item.id}`);
            const data = await res.json();
            return {
              ...data,
              id: item.id,
              poster: item.poster_path ? `https://image.tmdb.org/t/p/w500${item.poster_path}` : null,
            };
          } catch { return null; }
        };

        let best = null;
        let bestSim = -1;
        for (let i = 0; i < candidates.length; i += BATCH_SIZE) {
          const batch = candidates.slice(i, i + BATCH_SIZE);
          const results = (await Promise.all(batch.map(fetchDetail))).filter(Boolean);
          for (const c of results) {
            const vector = await getEmbedding(
              makeEmbeddingText(c.overview, c.genres, c.keywords)
            );
            if (!vector) continue;
            const sim = cosineSim(baseEmbedding, vector);
            if (sim > bestSim) {
              bestSim = sim;
              best = c;
            }
          }
          if (i + BATCH_SIZE < candidates.length) await sleep(BATCH_DELAY_MS);
        }

        if (best && bestSim > 0) {
          emit({
            id:       best.id,
            title:    best.title,
            year:     best.year || null,
            poster:   best.poster || null,
            overview: best.overview || null,
            genres:   best.genres || null,
            score:    Math.round(bestSim * 100) / 100,
            profile:  "cross",
            reason:   `Similitud de trama (${(bestSim * 100).toFixed(0)}%)`,
            cast:     best.cast || best.actors || null,
            keywords: best.keywords || null,
            // campos de serie para que el modal sepa que es una serie
            runtime:  best.runtime ?? null,
            seasons:  best.seasons ?? null,
            networks: best.networks ?? null,
            creators: best.creators ?? null,
            vote_average: best.vote_average ?? best.rating ?? null,
            popularity:   best.popularity ?? null,
          });
        } else {
          emit({ error: "No se encontró una coincidencia suficientemente fuerte" });
        }
      } catch (error) {
        console.error("Error en cross/recomendacion:", error);
        emit({ error: "Error en recomendación cruzada" });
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
