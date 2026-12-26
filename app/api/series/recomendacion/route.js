// app/api/series/recomendacion/route.js
// Recomendaciones de series por perfiles + embeddings (RF-6, RF-8).
// Adaptación del recomendador de películas para series de TV.
// Diferencias clave vs películas:
//   - "saga" → "creator" (mismo creador/showrunner)
//   - discover usa /discover/tv y first_air_date en vez de primary_release_date
//   - keywords de TV vienen en "results" no "keywords"
//   - No hay colecciones → se reemplaza por red (network) en el perfil creator
import { getEmbedding, cosineSim } from "@/lib/embeddings";
import { getAuthUser, hasPlot } from '@/lib/api-auth';

// ── Cache en memoria ──────────────────────────────────────────────
const CACHE_TTL_MS = 60 * 60 * 1000;
const detailsCache = new Map();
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
// 5 perfiles adaptados para series de TV
// ─────────────────────────────────────────────
const PROFILES = [
  { name: "creator",   label: "Mismo creador",      weights: { creator: 0.7,  genre: 0.1,  actor: 0.1,  network: 0.05, rating: 0.05 } },
  { name: "genre",     label: "Mismo género",        weights: { creator: 0.05, genre: 0.6,  actor: 0.15, network: 0.05, rating: 0.15 } },
  { name: "cast",      label: "Elenco compartido",   weights: { creator: 0.05, genre: 0.2,  actor: 0.6,  network: 0.05, rating: 0.1  } },
  { name: "network",   label: "Misma plataforma",    weights: { creator: 0.05, genre: 0.25, actor: 0.1,  network: 0.5,  rating: 0.1  } },
  { name: "discovery", label: "Descubrimiento",      weights: { creator: 0.05, genre: 0.1,  actor: 0.05, network: 0.05, rating: 0.75 } },
];

const EMIT_THRESHOLD = {
  creator:   0.4,
  genre:     0.55,
  cast:      0.4,
  network:   0.4,
  discovery: 0.65,
};

function scoreCandidate(candidate, baseSerie, profile) {
  const w = profile.weights;
  let score = 0;
  const reasons = [];

  // Mismo creador
  const sharedCreators = (candidate.creators || []).filter(c =>
    (baseSerie.creators || []).includes(c)
  );
  if (sharedCreators.length > 0 && w.creator > 0) {
    score += w.creator;
    reasons.push(`Mismo creador (${sharedCreators[0]})`);
  }

  // Géneros en común
  const sharedGenres = (candidate.genres || []).filter(g =>
    (baseSerie.genres || []).includes(g)
  );
  if (sharedGenres.length > 0) {
    score += w.genre * Math.min(sharedGenres.length / 2, 1);
    reasons.push(`Género: ${sharedGenres.join(", ")}`);
  }

  // Actor en común — match por ID o nombre como fallback
  const baseActorIds   = baseSerie.actorIds  || [];
  const baseActorNames = baseSerie.actors || [];
  const sharedActors   = (candidate.actors || []).filter((name, i) => {
    const id = candidate.actorIds?.[i];
    return (id && baseActorIds.includes(id)) || (name && baseActorNames.includes(name));
  });
  if (sharedActors.length > 0) {
    score += w.actor * Math.min(sharedActors.length / 2, 1);
    reasons.push(`Actor: ${sharedActors[0]}`);
  }

  // Misma red/plataforma (Netflix, HBO, etc.)
  const sharedNetworks = (candidate.networks || []).filter(n =>
    (baseSerie.networks || []).includes(n)
  );
  if (sharedNetworks.length > 0 && w.network > 0) {
    score += w.network;
    reasons.push(`Red: ${sharedNetworks[0]}`);
  }

  // Rating normalizado
  score += w.rating * ((candidate.rating || 0) / 10);

  if (profile.name === "discovery") score += Math.random() * 0.1;
  if (profile.name === "genre")     score += Math.random() * 0.2;
  if (profile.name === "cast")      score += Math.random() * 0.1;

  if (reasons.length === 0) reasons.push("Valoración alta");
  return { score, reasons };
}

// ─────────────────────────────────────────────
// Rutina principal — devuelve SSE stream
// ─────────────────────────────────────────────
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const serieId = searchParams.get("id");
  if (!serieId) return Response.json({ error: "Falta id" }, { status: 400 });

  const apiKey  = process.env.TMDB_API_KEY;
  const baseUrl = process.env.INTERNAL_BASE_URL ?? `http://127.0.0.1:${process.env.PORT ?? 3000}`;

  // Mismo contrato que peliculas/recomendacion: el cliente manda blocklist +
  // watched en X-Blocked-Ids. Sin esto, las series bloqueadas o ya vistas
  // seguían apareciendo en "Ver similares".
  const blockedIds = new Set(
    (request.headers.get("X-Blocked-Ids") ?? "")
      .split(",").filter(Boolean).map(Number)
  );

  // Slot "Por trama" (embeddings) = Mid+/PRO; verificado server-side por rol.
  const plotUser = await getAuthUser(request);
  const isPlotAllowed = plotUser ? hasPlot(plotUser.role) : false;

  const encoder = new TextEncoder();
  const stream  = new ReadableStream({
    async start(controller) {
      const emit = (data) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
      };

      try {
        // ── 1. Serie base ──────────────────────────────────────────
        const baseRes   = await fetch(`${baseUrl}/api/series/detalles?id=${serieId}`);
        const baseSerie = await baseRes.json();

        const SORT_OPTIONS = ["vote_average.desc", "popularity.desc", "vote_count.desc"];
        const randomSort   = SORT_OPTIONS[Math.floor(Math.random() * SORT_OPTIONS.length)];
        const COMMON_PARAMS = `&sort_by=${randomSort}&vote_count.gte=200&with_runtime.gte=20`;

        // Genres + cast para el discover
        const [rawRes, creditsRes] = await Promise.all([
          fetch(`https://api.themoviedb.org/3/tv/${serieId}?api_key=${apiKey}`),
          fetch(`https://api.themoviedb.org/3/tv/${serieId}/credits?api_key=${apiKey}`),
        ]);
        const rawData     = await rawRes.json();
        const creditsData = await creditsRes.json();
        const genreId     = rawData.genres[0]?.id;
        const networkId   = rawData.networks?.[0]?.id;

        const topActors = (creditsData.cast || []).slice(0, 5).map(a => ({ id: a.id, name: a.name }));
        baseSerie.actorIds = topActors.map(a => a.id);

        // Embedding de la serie base (en paralelo con los discovers)
        const makeEmbeddingText = (overview, genres, keywords) =>
          [
            genres?.length   ? `Géneros: ${genres.join(", ")}.`       : null,
            keywords?.length ? `Palabras clave: ${keywords.join(", ")}.` : null,
            overview || null,
          ].filter(Boolean).join(" ");

        const baseEmbeddingPromise = getEmbedding(
          makeEmbeddingText(baseSerie.overview, baseSerie.genres, baseSerie.keywords)
        );

        // ── 2. Discovers ────────────────────────────────────────────
        const DISCOVER_PAGES = 3;
        const MAX_PAGE_POOL  = 6;

        const fetchDiscoverPages = async (params) => {
          const pool = Array.from({ length: MAX_PAGE_POOL }, (_, i) => i + 1)
            .sort(() => Math.random() - 0.5)
            .slice(0, DISCOVER_PAGES);
          const pages = await Promise.all(
            pool.map(page =>
              fetch(`https://api.themoviedb.org/3/discover/tv?api_key=${apiKey}` + params + `&page=${page}`)
                .then(r => r.json()).catch(() => ({ results: [] }))
            )
          );
          return pages.flatMap(p => p.results || []);
        };

        // Pool por era: ±20 años del primer aire
        const baseYear  = baseSerie.year || null;
        const eraParams = baseYear
          ? `&first_air_date.gte=${baseYear - 20}-01-01&first_air_date.lte=${baseYear + 20}-12-31`
          : "";

        const [genreResults, eraResults, castResults, networkResults] = await Promise.all([
          fetchDiscoverPages(`&with_genres=${genreId}` + COMMON_PARAMS),
          baseYear
            ? fetchDiscoverPages(`&with_genres=${genreId}` + COMMON_PARAMS + eraParams)
            : Promise.resolve([]),
          topActors[0]
            ? fetchDiscoverPages(`&with_cast=${topActors[0].id}` + COMMON_PARAMS)
            : Promise.resolve([]),
          // Pool extra por red/plataforma (HBO, Netflix, etc.)
          networkId
            ? fetchDiscoverPages(`&with_networks=${networkId}` + COMMON_PARAMS)
            : Promise.resolve([]),
        ]);

        const shuffle    = (arr) => arr.map(m => ({ m, sort: Math.random() })).sort((a,b) => a.sort-b.sort).map(({m}) => m);
        const dedup      = (arr) => arr.filter((m,i,a) => a.findIndex(x => x.id === m.id) === i);
        const baseFilter = (arr) => arr
          .filter(m => String(m.id) !== String(serieId))
          .filter(m => m.vote_count >= 200)
          .filter(m => !blockedIds.has(m.id));

        const isOldSerie    = baseYear && baseYear < 2010;
        const mergedResults = isOldSerie
          ? dedup([...shuffle(eraResults), ...shuffle(genreResults)])
          : dedup([...shuffle(genreResults), ...shuffle(eraResults)]);

        const candidates     = baseFilter(mergedResults).slice(0, 30);
        const castCandidates = baseFilter(shuffle(castResults)).slice(0, 30)
          .filter(m => !candidates.some(c => c.id === m.id));
        const networkCandidates = baseFilter(shuffle(networkResults)).slice(0, 15)
          .filter(m => !candidates.some(c => c.id === m.id));

        // ── 3. fetchDetail para series ──────────────────────────────
        const fetchDetail = async (show) => {
          const cached = cacheGet(detailsCache, String(show.id));
          if (cached) return {
            ...cached,
            poster: show.poster_path ? `https://image.tmdb.org/t/p/w500${show.poster_path}` : null,
          };
          try {
            const res  = await fetch(`${baseUrl}/api/series/detalles?id=${show.id}`);
            // No cachear payloads de error de TMDb (ver peliculas/recomendacion).
            if (!res.ok) return null;
            const data = await res.json();
            if (!data?.id) return null;
            const enriched = {
              ...data,
              keywords: data.keywords || [],
              poster: show.poster_path ? `https://image.tmdb.org/t/p/w500${show.poster_path}` : null,
            };
            cacheSet(detailsCache, String(show.id), enriched);
            return enriched;
          } catch { return null; }
        };

        // ── 4. Scoring progresivo en batches ────────────────────────
        const BATCH_SIZE     = 8;
        const BATCH_DELAY_MS = 600;
        const sleep = ms => new Promise(r => setTimeout(r, ms));

        const usedIds         = new Set();
        const filledProfiles  = new Set();
        const allEnriched     = [];
        const castEnriched    = [];
        const networkEnriched = [];

        const tryFillProfiles = (isLastBatch = false) => {
          for (const profile of PROFILES) {
            if (filledProfiles.has(profile.name)) continue;

            const pool = profile.name === "cast"
              ? [...allEnriched, ...castEnriched]
              : profile.name === "network"
              ? [...allEnriched, ...networkEnriched]
              : allEnriched;

            const ranked = pool
              .filter(c => !usedIds.has(c.id))
              .map(c => { const { score, reasons } = scoreCandidate(c, baseSerie, profile); return { candidate: c, score, reasons }; })
              .sort((a, b) => b.score - a.score);

            if (ranked.length === 0) continue;

            const best      = ranked[0];
            const threshold = EMIT_THRESHOLD[profile.name] ?? 0.3;

            if (best.score >= threshold || isLastBatch) {
              usedIds.add(best.candidate.id);
              filledProfiles.add(profile.name);

              emit({
                id:       best.candidate.id,
                title:    best.candidate.title,
                year:     best.candidate.year   || null,
                poster:   best.candidate.poster  || null,
                score:    Math.round(best.score * 100) / 100,
                profile:  profile.name,
                reason:   best.reasons.join(" · "),
                overview: best.candidate.overview || null,
                genres:   best.candidate.genres   || null,
                keywords: best.candidate.keywords || null,
                seasons:  best.candidate.seasons  || null,
                networks: best.candidate.networks || null,
              });
            }
          }
        };

        // Cast y network en background
        const castPromise = (async () => {
          for (let i = 0; i < castCandidates.length; i += BATCH_SIZE) {
            const results = await Promise.all(castCandidates.slice(i, i + BATCH_SIZE).map(fetchDetail));
            castEnriched.push(...results.filter(Boolean));
            if (i + BATCH_SIZE < castCandidates.length) await sleep(BATCH_DELAY_MS);
          }
        })();

        const networkPromise = (async () => {
          for (let i = 0; i < networkCandidates.length; i += BATCH_SIZE) {
            const results = await Promise.all(networkCandidates.slice(i, i + BATCH_SIZE).map(fetchDetail));
            networkEnriched.push(...results.filter(Boolean));
            if (i + BATCH_SIZE < networkCandidates.length) await sleep(BATCH_DELAY_MS);
          }
        })();

        // Loop principal
        for (let i = 0; i < candidates.length; i += BATCH_SIZE) {
          const results = await Promise.all(candidates.slice(i, i + BATCH_SIZE).map(fetchDetail));
          allEnriched.push(...results.filter(Boolean));
          const isLastBatch = i + BATCH_SIZE >= candidates.length;
          tryFillProfiles(isLastBatch);
          if (filledProfiles.size === PROFILES.length) break;
          if (!isLastBatch) await sleep(BATCH_DELAY_MS);
        }

        await Promise.all([castPromise, networkPromise]);
        if (filledProfiles.size < PROFILES.length) tryFillProfiles(true);

        // ── 5. Slot semántico: "plot" via embeddings ─────────────────
        const baseEmbedding = await baseEmbeddingPromise;
        if (baseEmbedding && isPlotAllowed) {
          const plotCandidates = [...allEnriched, ...castEnriched, ...networkEnriched]
            .filter(c => !usedIds.has(c.id))
            .filter(c => c.overview);

          const withEmbeddings = await Promise.all(
            plotCandidates.map(async (c) => {
              const vector = await getEmbedding(makeEmbeddingText(c.overview, c.genres, c.keywords));
              return { candidate: c, similarity: cosineSim(baseEmbedding, vector) };
            })
          );

          withEmbeddings.sort((a, b) => b.similarity - a.similarity);
          const bestPlot = withEmbeddings[0];

          if (bestPlot && bestPlot.similarity > 0) {
            emit({
              id:       bestPlot.candidate.id,
              title:    bestPlot.candidate.title,
              year:     bestPlot.candidate.year   || null,
              poster:   bestPlot.candidate.poster  || null,
              score:    Math.round(bestPlot.similarity * 100) / 100,
              profile:  "plot",
              reason:   `Trama (similitud: ${(bestPlot.similarity * 100).toFixed(0)}%)`,
              overview: bestPlot.candidate.overview || null,
              keywords: bestPlot.candidate.keywords || null,
              seasons:  bestPlot.candidate.seasons  || null,
            });
          }
        }

      } catch (error) {
        console.error(error);
        emit({ error: "Error en recomendación de series" });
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
