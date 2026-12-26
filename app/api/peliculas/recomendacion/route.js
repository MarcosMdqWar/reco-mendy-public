// Recomendacion/route.js
// Recomendaciones de películas por perfiles + embeddings (RF-6, RF-8).
// Ruta de API para recomendaciones de películas basada en múltiples perfiles.
// El endpoint recibe un movieId y devuelve stream de recomendaciones con su razón principal.
// Se llama a embeddings.js para recomendación con IA
import { getEmbedding, cosineSim } from "@/lib/embeddings";
import { getAuthUser, hasPlot } from '@/lib/api-auth';
// ── Cache en memoria ──────────────────────────────────────────────
// Vive a nivel de módulo → persiste entre requests en el mismo proceso de Node.
//   - detailsCache: evita re-fetchear detalles de películas ya vistas
//   - recoCache: almacena las recomendaciones calculadas
//   -TTL de 1 hora para no servir datos demasiado viejos.
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hora //recoCache
const detailsCache = new Map(); // movieId → { data, expiresAt }
function cacheGet(map, key) {
  const entry = map.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) { map.delete(key); return null; }
  return entry.data;
}
function cacheSet(map, key, data) {
  map.set(key, { data, expiresAt: Date.now() + CACHE_TTL_MS });
}
// ─────────────────────────────────────────────
// Algoritmo y comunicación con TMDb de forma asíncrona para optimizar tiempos de respuesta.
// 5 perfiles, cada uno con sus propios pesos.
// ─────────────────────────────────────────────
const PROFILES = [
  { name: "saga", label: "Misma saga", weights: { collection: 0.8, director: 0.06, genre: 0.02, actor: 0.01, rating: 0.11 }, },
  { name: "director", label: "Mismo director", weights: { collection: 0.1, director: 0.6, genre: 0.15, actor: 0.1, rating: 0.05 }, },
  { name: "genre", label: "Mismo género", weights: { collection: 0.05, director: 0.1, genre: 0.6, actor: 0.15, rating: 0.1 }, },
  { name: "cast", label: "Elenco compartido", weights: { collection: 0.05, director: 0.1, genre: 0.2, actor: 0.55, rating: 0.1 }, },
  { name: "discovery", label: "Descubrimiento", weights: { collection: 0.0, director: 0.05, genre: 0.15, actor: 0.05, rating: 0.75 }, },// Prioriza rating + factor aleatorio
];

// Streaming de resultados [Optimización de tiempo de respuesta]
// Score mínimo para emitir un resultado antes de ver todos los candidatos.
// Perfiles con señal fuerte (saga, director) pueden emitir con el primer candidato bueno.
// Perfiles débiles (genre, discovery) esperan a tener más candidatos.
const EMIT_THRESHOLD = {
  saga: 0.4,  // si hay una película de la misma saga, es obvia → emitir rápido
  director: 0.4,  // mismo director es señal fuerte
  genre: 0.55, // género solo no es tan determinante → esperar un poco más
  cast: 0.4,
  discovery: 0.65,  // discovery prioriza rating alto → esperar candidato realmente bueno
};

// Devuelve { score, reasons[] } — reasons refleja lo que REALMENTE coincidió
function scoreCandidate(candidate, baseMovie, profile) {
  const w = profile.weights;
  let score = 0;
  const reasons = [];
  if ( // Saga
    w.collection > 0 &&
    baseMovie.collection &&
    candidate.collectionId === baseMovie.collection.id
  ) {
    score += w.collection;
    reasons.push("Misma saga");
  }
  if ( // Director (solo si ambos tienen un director conocido y coinciden)
    candidate.director &&
    baseMovie.director &&
    candidate.director !== "Desconocido" &&
    baseMovie.director !== "Desconocido" &&
    candidate.director === baseMovie.director
  ) {
    score += w.director;
    reasons.push(`Mismo director (${candidate.director})`);
  }
  const sharedGenres = (candidate.genres || []).filter(g =>
    (baseMovie.genres || []).includes(g)
  );
  if (sharedGenres.length > 0) {
    score += w.genre * Math.min(sharedGenres.length / 2, 1);
    reasons.push(`Género: ${sharedGenres.join(", ")}`);
  }
  // Actor en común — match por ID o por nombre como fallback
  const baseActorIds = baseMovie.actorIds || [];
  const baseActorNames = baseMovie.actors || [];
  const sharedActors = (candidate.actors || []).filter((name, i) => {
    const id = candidate.actorIds?.[i];
    return (id && baseActorIds.includes(id)) || (name && baseActorNames.includes(name));
  });
  if (sharedActors.length > 0) {
    score += w.actor * Math.min(sharedActors.length / 2, 1);
    reasons.push(`Actor: ${sharedActors[0]}`);
  }

  score += w.rating * ((candidate.rating || 0) / 10); // Rating normalizado (TMDb va de 0 a 10)
  // Factores aleatorios
  if (profile.name === "discovery") score += Math.random() * 0.1;
  if (profile.name === "genre") score += Math.random() * 0.2;
  if (profile.name === "cast") score += Math.random() * 0.1;

  if (reasons.length === 0) reasons.push("Valoración alta");
  return { score, reasons };
}

// ──────────────────────────────────────────────────────────────────────────────────────────
// Rutina principal — devuelve SSE stream
// ──────────────────────────────────────────────────────────────────────────────────────────
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const movieId = searchParams.get("id");
  if (!movieId) return Response.json({ error: "Falta id" }, { status: 400 });

  const apiKey = process.env.TMDB_API_KEY;
  // Self-fetch interno: siempre localhost, nunca la IP de la LAN ni el host
  // del túnel (esas cambian según la red donde se corra la demo).
  const baseUrl = process.env.INTERNAL_BASE_URL ?? `http://127.0.0.1:${process.env.PORT ?? 3000}`;

  const plotUser = await getAuthUser(request);
  const isPlotAllowed = plotUser ? hasPlot(plotUser.role) : false;

  const blockedIds = new Set(
    (request.headers.get('X-Blocked-Ids') ?? '')
      .split(',').filter(Boolean).map(Number)
  );

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      // Emite un resultado por SSE al frontend
      const emit = (data) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
      };

      try {
        // ──────────────────────────────────────────────────────────────────────────────────────────
        // ── 1. Película base ──────────────────────────────
        const baseRes = await fetch(`${baseUrl}/api/peliculas/detalles?id=${movieId}`);
        const baseMovie = await baseRes.json();
        const SORT_OPTIONS = [
          "vote_average.desc", // Calidad / Crítica
          "popularity.desc",   // Populares / Mainstream
          "vote_count.desc"    // Blockbusters / Clásicos muy vistos
        ];
        const randomSort = SORT_OPTIONS[Math.floor(Math.random() * SORT_OPTIONS.length)];

        // ── Datos de la película base (géneros + actores con ID) ──
        // Votos mínimos (400) y duración mínima (60min) para asegurar calidad
        // y evitar cortos, documentales o películas muy poco vistas.
        const COMMON_PARAMS =
          `&sort_by=${randomSort}&vote_count.gte=400&with_runtime.gte=60`;

        const [rawRes, creditsRes] = await Promise.all([
          // Hacer ambos fetches en paralelo y ahorrar tiempo.
          // El primero obtiene los detalles generales (incluyendo géneros),
          // el segundo obtiene el reparto con sus IDs reales de TMDb (crucial para "cast").
          fetch(`https://api.themoviedb.org/3/movie/${movieId}?api_key=${apiKey}&language=es-MX`),
          fetch(`https://api.themoviedb.org/3/movie/${movieId}/credits?api_key=${apiKey}&language=es-MX`),
        ]);
        const rawData = await rawRes.json();
        const creditsData = await creditsRes.json();
        const genreId = rawData.genres[0]?.id;
        const topActors = (creditsData.cast || []).slice(0, 5).map(a => ({
          id: a.id,
          name: a.name,
        })); // Actores principales con su ID real de TMDb
        // Inyectar actorIds en baseMovie para que scoreCandidate pueda usarlos
        baseMovie.actorIds = topActors.map(a => a.id);

        //embedding para baseEmbedding
        const makeEmbeddingText = (overview, genres, keywords) =>
          [
            genres?.length ? `Géneros: ${genres.join(", ")}.` : null,
            keywords?.length ? `Palabras clave (en ingles): ${keywords.join(", ")}.` : null,
            overview || null,
          ].filter(Boolean).join(" ");
        const baseEmbeddingPromise = getEmbedding(makeEmbeddingText(baseMovie.overview, baseMovie.genres, baseMovie.keywords));

        //──────────────────────────────────────────────────────────────────────────────────────────
        // ── 2. Fetch de discovers para tener variedad real ──────────────
        // Dos pools por género: uno general y uno filtrado por era (±20 años de la película base).
        // Esto evita que películas modernas muy valoradas dominen
        // el pool cuando se busca una película vieja.
        const DISCOVER_PAGES = 3; // TMDb devuelve 20 por página → ~60 candidatos por pool
        const MAX_PAGE_POOL = 8; // Mas variedad al aleatorizar las paginas seleccionadas 

        const fetchDiscoverPages = async (params) => {
          const pool = Array.from({ length: MAX_PAGE_POOL }, (_, i) => i + 1)
            .sort(() => Math.random() - 0.5)
            .slice(0, DISCOVER_PAGES);

          const pages = await Promise.all(
            pool.map(page =>
              fetch(
                `https://api.themoviedb.org/3/discover/movie?api_key=${apiKey}&language=es-MX` +
                params + `&page=${page}`
              ).then(r => r.json()).catch(() => ({ results: [] }))
            )
          );
          return pages.flatMap(p => p.results || []);
        };
        // Pool por era: si la película base tiene año, filtrar ±20 años
        const baseYear = baseMovie.year || null;
        const eraParams = baseYear
          ? `&primary_release_date.gte=${baseYear - 20}-01-01` +
          `&primary_release_date.lte=${baseYear + 20}-12-31`
          : "";

        // La saga se fetchea en paralelo con los discovers para no perder tiempo
        const [genreResults, eraResults, castResults, sagaData] = await Promise.all([
          fetchDiscoverPages(`&with_genres=${genreId}` + COMMON_PARAMS),
          baseYear
            ? fetchDiscoverPages(`&with_genres=${genreId}` + COMMON_PARAMS + eraParams)
            : Promise.resolve([]),
          topActors[0]
            ? fetchDiscoverPages(`&with_cast=${topActors[0].id}` + COMMON_PARAMS)
            : Promise.resolve([]),
          baseMovie.collection
            ? fetch(`https://api.themoviedb.org/3/collection/${baseMovie.collection.id}?api_key=${apiKey}&language=es-MX`)
              .then(r => r.json()).catch(() => null)
            : Promise.resolve(null),
        ]);

        // "Helpers"
        const shuffle = (arr) => arr
          .map(m => ({ m, sort: Math.random() }))
          .sort((a, b) => a.sort - b.sort)
          .map(({ m }) => m);
        const dedup = (arr) => arr.filter((m, i, a) => a.findIndex(x => x.id === m.id) === i);
        const baseFilter = (arr) => arr
          .filter(m => String(m.id) !== String(movieId))
          .filter(m => m.vote_count >= 400)
          .filter(m => !blockedIds.has(m.id)) //BLOQUEOS*
        // Para películas viejas (antes del 2000): era primero → modernas menos frecuentes
        // Para películas modernas: pool general primero
        const isOldMovie = baseYear && baseYear < 2000;
        const mergedResults = isOldMovie
          ? dedup([...shuffle(eraResults), ...shuffle(genreResults)])
          : dedup([...shuffle(genreResults), ...shuffle(eraResults)]);
        const candidates = baseFilter(mergedResults).slice(0, 30);
        // Pool exclusivo para el slot "cast": películas del actor principal
        // Se mantiene separado para no sesgar los otros 4 slots
        const castCandidates = baseFilter(shuffle(castResults)).slice(0, 30)
          .filter(m => !candidates.some(c => c.id === m.id)); // sin duplicados del pool general

        //──────────────────────────────────────────────────────────────────────────────────────────
        // ── 3. Saga: agregar al pool inmediatamente ───────────────
        // El pool de candidatos principal arranca con las películas de la saga
        // para que el perfil "saga" las encuentre en el primer batch
        const sagaPool = [];
        if (sagaData?.parts) {
          sagaData.parts
            .filter(p => String(p.id) !== String(movieId))
            .slice(0, 1) // máximo 1 película de la saga en el pool (arbitrario)
            .forEach(part => {
              sagaPool.push({
                id: part.id,
                title: part.title,
                genres: baseMovie.genres,
                director: baseMovie.director,
                actors: [],
                actorIds: [],
                collectionId: baseMovie.collection.id,
                year: part.release_date ? new Date(part.release_date).getFullYear() : null,
                overview: part.overview,
                poster: part.poster_path ? `https://image.tmdb.org/t/p/w500${part.poster_path}` : null,
                // backdrop: part.backdrop_path
                //   ? `https://image.tmdb.org/t/p/w780${movie.backdrop_path}`
                //   : null,
                // logo: part.logo_path
                //   ? `https://image.tmdb.org/t/p/w92${movie.logo_path}`
                //   : null,
                // images: part.images || [],
                // budget: part.budget || 0,
                // revenue: part.revenue || 0,
                // adult: part.adult || false,
                // videos: part.videos || [],
                // video: part.video || false,
                // vote_count: part.vote_count || 0,
              });
            });
        }

        //──────────────────────────────────────────────────────────────────────────────────────────
        // ── 4. Enriquecer candidatos con detalles en batches ────────────
        // TMDb plan gratuito: ~20 req/seg. Cada /detalles hace 2 requests
        // (movie + credits), así que con batch de 10 usamos ~20 req/seg → justo en el límite
        const BATCH_SIZE = 10;
        const BATCH_DELAY_MS = 600;
        // Ver: Seguir haciendo pruebas para seleccionar peliculas por batches
        // y evitar la limitación de tmdb, que no permite hacer muchas peticiones en paralelo 
        // (rate limit). En front ir cargando de a poco las peliculas si es posible

        const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
        // fetchDetail con cache: si ya tenemos los detalles de esta película, no volvemos a pedirlos
        const fetchDetail = async (movie) => {
          const cached = cacheGet(detailsCache, String(movie.id));
          if (cached) return {
            ...cached,
            collectionId: cached.collection?.id ?? null,
            poster: movie.poster_path
              ? `https://image.tmdb.org/t/p/w500${movie.poster_path}` : null
          };
          try {
            const res = await fetch(`${baseUrl}/api/peliculas/detalles?id=${movie.id}`);
            // Un 429/500 de TMDb devuelve {error} o {status_code}: sin este
            // guard se cacheaba el error por 1h y ese registro podía ganar un
            // slot de perfil con title undefined.
            if (!res.ok) return null;
            const data = await res.json();
            if (!data?.id) return null;
            const enrichedData = {
              ...data,
              keywords: data.keywords || [], // viene desde detalles/route.js
              collectionId: data.collection?.id ?? null,
              poster: movie.poster_path ? `https://image.tmdb.org/t/p/w500${movie.poster_path}` : null,
            };
            cacheSet(detailsCache, String(movie.id), enrichedData);
            return enrichedData;
          } catch {
            return null;
          }
        };

        // Estado del scoring progresivo
        const usedIds = new Set();
        const usedCollections = new Set(); // evita 2 películas de la misma saga entre resultados
        const filledProfiles = new Set();
        const allEnriched = [...sagaPool]; // saga entra directo sin fetchDetail
        const castEnriched = []; // se llena en background mientras corre el loop principal

        // Intenta llenar perfiles pendientes con los candidatos enriquecidos hasta ahora.
        // isLastBatch = true → llenar aunque el score sea bajo (no hay más candidatos)
        const tryFillProfiles = (isLastBatch = false) => {
          for (const profile of PROFILES) {
            if (filledProfiles.has(profile.name)) continue;

            // Cast usa su propio pool además del general
            const pool = profile.name === "cast"
              ? [...allEnriched, ...castEnriched]
              : allEnriched;

            const ranked = pool
              .filter(c => !usedIds.has(c.id))
              // Si ya hay una película de esa colección en resultados, excluir
              .filter(c => !c.collectionId || !usedCollections.has(c.collectionId))
              // Los perfiles que NO son "saga" excluyen películas de la colección base
              .filter(c =>
                profile.name === "saga"
                  ? true
                  : !baseMovie.collection || c.collectionId !== baseMovie.collection.id
              )
              .map(c => { const { score, reasons } = scoreCandidate(c, baseMovie, profile); return { candidate: c, score, reasons }; })
              .sort((a, b) => b.score - a.score);

            if (ranked.length === 0) continue;

            const best = ranked[0];
            const threshold = EMIT_THRESHOLD[profile.name] ?? 0.3;

            // Emitir si supera el umbral O si es el último batch (no hay más candidatos)
            if (best.score >= threshold || isLastBatch) {
              usedIds.add(best.candidate.id);
              if (best.candidate.collectionId) usedCollections.add(best.candidate.collectionId);
              filledProfiles.add(profile.name);

              emit({
                id: best.candidate.id,
                title: best.candidate.title,
                year: best.candidate.year || null,
                poster: best.candidate.poster || null,
                score: Math.round(best.score * 100) / 100,
                profile: profile.name,
                reason: best.reasons.join(" · "), // razones reales, no el label del perfil
                overview: best.candidate.overview || null, // campo para la explicación
                genres: best.candidate.genres || null, // campo para la explicación
                cast: best.candidate.cast || null,
                popularity: best.popularity || 0,
                rating: best.vote_average || 0,
                runtime: best.runtime || 0,
                keywords: best.candidate.keywords || null, // keywords para la explicación y embeddings
                // Campos de enriquecimiento opcionales: imágenes, videos, enlaces.
              });
            }
          }
        };

        // Cast enrichment corre en background para no bloquear el loop principal
        const castPromise = (async () => {
          for (let i = 0; i < castCandidates.length; i += BATCH_SIZE) {
            const batch = castCandidates.slice(i, i + BATCH_SIZE);
            const results = await Promise.all(batch.map(fetchDetail));
            castEnriched.push(...results.filter(Boolean));
            if (i + BATCH_SIZE < castCandidates.length) await sleep(BATCH_DELAY_MS);
          }
        })();

        // Loop principal: enriquecer candidates y scorear después de cada batch
        for (let i = 0; i < candidates.length; i += BATCH_SIZE) {
          const batch = candidates.slice(i, i + BATCH_SIZE);
          const results = await Promise.all(batch.map(fetchDetail));
          allEnriched.push(...results.filter(Boolean));

          const isLastBatch = i + BATCH_SIZE >= candidates.length;
          tryFillProfiles(isLastBatch);

          if (filledProfiles.size === PROFILES.length) break; // todos llenos → terminar antes
          if (!isLastBatch) await sleep(BATCH_DELAY_MS);
        }

        // Esperar cast y hacer un último intento por si faltó algún perfil
        await castPromise;
        if (filledProfiles.size < PROFILES.length) {
          tryFillProfiles(true);
        }

        // 5. Slot semantico: "plot" via embeddings
        // Busca pelicula similar por trama usando cosine similarity entre overviews.
        // Se calcula despues de los 5 slots principales.
        const baseEmbedding = await baseEmbeddingPromise;
        if (baseEmbedding && isPlotAllowed) {
          // Candidatos disponibles: todos los enriquecidos que no ganaron un slot anterior
          const plotCandidates = [...allEnriched, ...castEnriched]
            .filter(c => !usedIds.has(c.id))
            .filter(c => !c.collectionId || !usedCollections.has(c.collectionId))
            .filter(c => c.overview); // necesitamos el texto para embeddear

          // Obtener embeddings de todos los candidatos en paralelo
          // El cache de embeddings evita re-computar si ya fueron procesados antes
          const withEmbeddings = await Promise.all(
            plotCandidates.map(async (c) => {
              const vector = await getEmbedding(makeEmbeddingText(c.overview, c.genres, c.keywords));
              return { candidate: c, similarity: cosineSim(baseEmbedding, vector) };
            })
          );

          // Ordenar por similitud semántica y emitir el mejor
          withEmbeddings.sort((a, b) => b.similarity - a.similarity);
          const bestPlot = withEmbeddings[0];

          if (bestPlot && bestPlot.similarity > 0) {
            emit({
              id: bestPlot.candidate.id,
              title: bestPlot.candidate.title,
              year: bestPlot.candidate.year || null,
              poster: bestPlot.candidate.poster || null,
              score: Math.round(bestPlot.similarity * 100) / 100,
              profile: "plot",
              reason: `Trama (similitud: ${(bestPlot.similarity * 100).toFixed(0)}%)`,
              overview: bestPlot.candidate.overview || null,
              popularity: bestPlot.popularity || null,
              keywords: bestPlot.candidate.keywords || null,
              cast: bestPlot.candidate.cast || null,
              // Campos de enriquecimiento opcionales.
            });
          }
        }

        // 6. Slot Embedding + LLM — no implementado en esta versión.

      } catch (error) {
        console.error(error);
        emit({ error: "Error en recomendación" });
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