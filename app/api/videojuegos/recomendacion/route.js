// app/api/videojuegos/recomendacion/route.js
// Recomendaciones de videojuegos vía SSE (RF-6, RF-8).
// Recomendaciones de videojuegos vía SSE, espejo de peliculas/recomendacion con
// IGDB como fuente de datos. Mismo contrato que peliculas: 5 perfiles (franchise,
// studio, genre, platform, discovery) más un slot "plot" vía embeddings.
// Un gate de uso en el servidor verifica el daily_count del usuario
// (usuarios de PocketBase) y rechaza solicitudes sobre el límite con error 429.
//
// NOTA sobre la semántica del gate: el cliente compartido (MediaPage.checkUsage) ya
// DESCUENTA cada recomendación del daily_count ANTES de llamar a esta ruta,
// por lo que el conteo almacenado incluye la solicitud actual. Por eso el gate
// rechaza solo cuando count > limit — espejo de la verificación `count >= limit`
// de usage/route.ts para un contador que aún NO fue descontado. Esto evita
// cobrar dos veces a los usuarios de videojuegos (lo que haría un espejo completo
// ingenuo) mientras sigue rechazando llamadas directas a la API sobre el límite.
//
// El slot 6 (pase de LLM sobre el embedding) no está implementado: el recomendador
// usa los cinco perfiles más el slot de trama.

import { getEmbedding, cosineSim } from "@/lib/embeddings";
import PocketBase from "pocketbase";
import { igdbQuery, buildApicalypse, gameToItem } from "@/lib/igdb";

const LIMITS = { free: 7, mid: 20, pro: Infinity };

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
  "rating",
  "rating_count",
  "total_rating",
  "franchises.name",
];

// Lee pb_token de las cookies de NextRequest, con fallback al header Cookie
// crudo para que la ruta siga siendo testeable con un Request simple.
function getPbToken(request) {
  const fromCookies = request.cookies?.get?.("pb_token")?.value;
  if (fromCookies) return fromCookies;
  const header = request.headers?.get?.("cookie") ?? "";
  const match = header.match(/(?:^|;\s*)pb_token=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

// Gate de conteo diario en el servidor (solo verificación, ver nota del header). Espejo
// de los límites por rol de /api/auth/usage: free 7, mid 20, pro ilimitado.
async function usageGate(request) {
  try {
    const token = getPbToken(request);
    if (!token) return { ok: false, status: 401, error: "No autorizado" };

    const pb = new PocketBase(process.env.NEXT_PUBLIC_POCKETBASE_URL ?? "http://127.0.0.1:8090");
    pb.authStore.save(token, null);
    const user = await pb.collection("users").authRefresh();
    const record = user.record;

    const role = record.role ?? "free";
    const limit = LIMITS[role] ?? LIMITS.free;

    // Semántica de reinicio por día nuevo idéntica a usage/route.ts.
    const lastReset = record.last_reset ? new Date(record.last_reset) : null;
    const isNewDay = !lastReset || lastReset.toDateString() !== new Date().toDateString();
    const count = isNewDay ? 0 : (record.daily_count ?? 0);

    if (count > limit) {
      return {
        ok: false,
        status: 429,
        error: `Límite diario alcanzado (${limit} recomendaciones). Volvé mañana o cambiá de plan.`,
      };
    }
    return { ok: true, role };
  } catch (err) {
    console.error("Error en usage gate de videojuegos:", err);
    return { ok: false, status: 500, error: "Error al verificar límites" };
  }
}

// Puntaje por perfil sobre el pool de candidatos. Devuelve null cuando el
// candidato no califica para el perfil. El rating de IGDB va de 0-100, por lo que se
// normaliza a 0-1 dividiendo por 100.
function scoreCandidate(g, base, profile) {
  const rating = (g.rating ?? 0) / 100;

  if (profile.name === "franchise") {
    // Protección contra crossovers / compilaciones con exceso de franquicias en IGDB
    // (ej. Marvel vs. Capcom tiene 10 franquicias de personajes y genera falsos positivos).
    if ((base.franchises ?? []).length >= 4) return null;
    const shared = (g.franchises ?? []).filter(f =>
      (base.franchises ?? []).some(b => b && f && b.id === f.id)
    );
    if (shared.length === 0) return null;
    const name = shared.map(s => s.name).find(Boolean);
    return {
      score: 0.7 + rating * 0.2 + Math.random() * 0.1,
      reason: name ? `Misma franquicia: ${name}` : "Misma franquicia",
    };
  }

  if (profile.name === "studio") {
    // Desarrollador primero, publicador como fallback (misma regla que el pool de studio).
    const baseCompanies = base.involved_companies ?? [];
    const devCompanies = baseCompanies.filter(ic => ic.developer);
    const baseCompanyIds = (devCompanies.length
      ? devCompanies
      : baseCompanies.filter(ic => ic.publisher)
    ).map(ic => ic.company?.id).filter(Boolean);
    const shared = (g.involved_companies ?? []).find(ic =>
      ic.developer && baseCompanyIds.includes(ic.company?.id)
    );
    if (!shared) return null;
    const companyName = shared.company?.name;
    return {
      score: 0.65 + rating * 0.25 + Math.random() * 0.1,
      reason: companyName ? `Mismo estudio: ${companyName}` : "Mismo estudio",
    };
  }

  if (profile.name === "genre") {
    const shared = (g.genres ?? []).filter(gen =>
      (base.genres ?? []).some(b => b.id === gen.id)
    );
    if (shared.length === 0) return null;
    const sharedNames = shared.map(s => s.name).filter(Boolean);
    return {
      score: Math.min(shared.length / 2, 1) * 0.6 + rating * 0.3 + Math.random() * 0.1,
      reason: sharedNames.length ? `Género: ${sharedNames.join(", ")}` : "Género similar",
    };
  }

  if (profile.name === "platform") {
    const shared = (g.platforms ?? []).filter(p =>
      (base.platforms ?? []).some(b => b.id === p.id)
    );
    if (shared.length === 0) return null;
    const sharedNames = shared.map(s => s.name).filter(Boolean);
    return {
      score: Math.min(shared.length / 2, 1) * 0.5 + rating * 0.4 + Math.random() * 0.1,
      reason: sharedNames.length ? `Misma plataforma: ${sharedNames.join(", ")}` : "Misma plataforma",
    };
  }

  // discovery — impulsado por rating con aleatoriedad para variedad
  const score = rating * 0.75 + Math.random() * 0.25;
  return {
    score,
    reason: `Valoración alta (★ ${(g.rating ?? 0).toFixed(1)})`,
  };
}

const PROFILES = [
  { name: "franchise", label: "Misma franquicia" },
  { name: "studio", label: "Mismo estudio" },
  { name: "genre", label: "Mismo género" },
  { name: "platform", label: "Misma plataforma" },
  { name: "discovery", label: "Descubrimiento" },
];

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const gameId = searchParams.get("id");
  if (!gameId || !/^\d+$/.test(gameId)) {
    return Response.json({ error: "Falta id de videojuego" }, { status: 400 });
  }

  // Gate de uso primero — los errores de cuota cortan antes de cualquier trabajo con IGDB.
  const gate = await usageGate(request);
  if (!gate.ok) {
    return Response.json({ error: gate.error }, { status: gate.status });
  }
  const isPlotAllowed = gate.role === 'mid' || gate.role === 'pro';

  const blocked = new Set(
    (request.headers.get("X-Blocked-Ids") ?? "")
      .split(",").filter(Boolean).map(Number)
  );

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const emit = (data) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
      };
      const sleep = (ms) => new Promise(r => setTimeout(r, ms));

      try {
        // ── 1. Videojuego base ────────────────────────────────────
        const baseGames = await igdbQuery(
          "games",
          buildApicalypse({ fields: FIELDS, where: `id = ${gameId}`, limit: 1 })
        );
        if (!baseGames || baseGames.length === 0) {
          emit({ error: "No se encontró el videojuego." });
          return;
        }
        const base = baseGames[0];

        // Ids de señal compartidos extraídos del videojuego base, uno por perfil.
        const baseGenres = (base.genres ?? []).map(g => g.id).filter(Boolean);
        const isCrossover = (base.franchises ?? []).length >= 4;
        const baseFranchiseIds = isCrossover ? [] : (base.franchises ?? []).map(f => f.id).filter(Boolean);
        const basePlatformIds = (base.platforms ?? []).map(p => p.id).filter(Boolean);
        const baseCompanies = base.involved_companies ?? [];
        const baseDevCompanies = baseCompanies.filter(ic => ic.developer);
        const baseCompanyIds = (baseDevCompanies.length
          ? baseDevCompanies
          : baseCompanies.filter(ic => ic.publisher)
        ).map(ic => ic.company?.id).filter(Boolean);

// Mismo constructor de texto para embeddings que peliculas, adaptado a campos
// de videojuegos (summary + nombres de genres + keywords).
        const makeEmbeddingText = (summary, genres, keywords) =>
          [
            genres?.length ? `Géneros: ${genres.join(", ")}.` : null,
            keywords?.length ? `Palabras clave (en ingles): ${keywords.join(", ")}.` : null,
            summary || null,
          ].filter(Boolean).join(" ");

// Iniciar el embedding base temprano para que corra en paralelo con los
// pools de candidatos. La caché de lib evita recalcularlo después.
        const baseEmbeddingPromise = getEmbedding(
          makeEmbeddingText(
            base.summary,
            (base.genres ?? []).map(x => x.name).filter(Boolean),
            (base.keywords ?? []).map(x => x.name).filter(Boolean)
          )
        );

// ── 2. Pools de candidatos (paralelo) ─────────────────────
// Un pool por señal de perfil. `category = null` excluye ports y
// remakes (campo de games); `id != gameId` excluye el propio base.
// NOTA: `involved_companies.developer` es un campo anidado y NO debe
// confundirse con el campo `category` de games.
        const SORT_OPTIONS = ["rating desc", "total_rating desc", "rating_count desc"];
        const randomSort = SORT_OPTIONS[Math.floor(Math.random() * SORT_OPTIONS.length)];
        const [genrePool, franchisePool, studioPool, platformPool, discoveryPool] = await Promise.all([
          baseGenres.length
            ? igdbQuery(
                "games",
                buildApicalypse({
                  fields: FIELDS,
                  where: `genres = (${baseGenres.join(",")}) & id != ${gameId} & rating_count > 20 & category = null`,
                  sort: randomSort,
                  limit: 30,
                })
              )
            : [],
          baseFranchiseIds.length
            ? igdbQuery(
                "games",
                buildApicalypse({
                  fields: FIELDS,
                  where: `franchises = (${baseFranchiseIds.join(",")}) & id != ${gameId} & rating_count > 20 & category = null`,
                  sort: randomSort,
                  limit: 30,
                })
              )
            : [],
          baseCompanyIds.length
            ? igdbQuery(
                "games",
                buildApicalypse({
                  fields: FIELDS,
                  where: `involved_companies.company = (${baseCompanyIds.join(",")}) & involved_companies.developer = true & id != ${gameId} & rating_count > 20 & category = null`,
                  sort: randomSort,
                  limit: 30,
                })
              )
            : [],
          basePlatformIds.length
            ? igdbQuery(
                "games",
                buildApicalypse({
                  fields: FIELDS,
                  where: `platforms = (${basePlatformIds.join(",")}) & id != ${gameId} & rating_count > 20 & category = null`,
                  sort: randomSort,
                  limit: 30,
                })
              )
            : [],
          // Pool de discovery: pool de alta calidad (espejo de random/route.js).
          igdbQuery(
            "games",
            buildApicalypse({
              fields: FIELDS,
              where: `id != ${gameId} & rating > 60 & rating_count > 50 & category = null`,
              sort: "rating desc",
              limit: 30,
            })
          ),
        ]);

// Pool combinado: cada candidato de cada señal de perfil, deduplicado
// y mezclado, menos los ids bloqueados. Sin slice agresivo para que los
// pools pequeños de franchise/studio no queden diluidos del ranking.
        const shuffle = arr => arr.map(g => ({ g, s: Math.random() })).sort((a, b) => a.s - b.s).map(x => x.g);
        const dedup = arr => arr.filter((g, i, a) => a.findIndex(x => x.id === g.id) === i);
        const poolGames = dedup([
          ...shuffle(genrePool),
          ...shuffle(franchisePool),
          ...shuffle(studioPool),
          ...shuffle(platformPool),
          ...shuffle(discoveryPool),
        ]).filter(g => !blocked.has(g.id));

        // ── 3. Puntuar por perfil y emitir el mejor de cada uno ─────
        const usedIds = new Set();
        for (const profile of PROFILES) {
          const ranked = poolGames
            .filter(g => !usedIds.has(g.id))
            .map(g => {
              const scored = scoreCandidate(g, base, profile);
              return scored ? { g, ...scored } : null;
            })
            .filter(Boolean)
            .sort((a, b) => b.score - a.score);

          if (ranked.length === 0) continue;
          const best = ranked[0];
          usedIds.add(best.g.id);

          emit({
            ...gameToItem(best.g),
            rating: best.g.rating ? best.g.rating.toFixed(1) : null,
            score: Math.round(best.score * 100) / 100,
            profile: profile.name,
            reason: best.reason,
          });
          await sleep(400);
        }

// ── 4. Slot plot vía embeddings ────────────────────────────
// Similitud semántica entre el summary del base y el summary de cada
// candidato no usado (Ollama nomic-embed-text + coseno).
        const baseEmbedding = await baseEmbeddingPromise;
        if (baseEmbedding && isPlotAllowed) {
          const plotCandidates = poolGames
            .filter(g => !usedIds.has(g.id))
            .filter(g => g.summary); // need the text to embed

          const withEmbeddings = await Promise.all(
            plotCandidates.map(async (c) => {
              const vector = await getEmbedding(
                makeEmbeddingText(
                  c.summary,
                  (c.genres ?? []).map(x => x.name).filter(Boolean),
                  (c.keywords ?? []).map(x => x.name).filter(Boolean)
                )
              );
              return { candidate: c, similarity: cosineSim(baseEmbedding, vector) };
            })
          );

          withEmbeddings.sort((a, b) => b.similarity - a.similarity);
          const bestPlot = withEmbeddings[0];

          if (bestPlot && bestPlot.similarity > 0) {
            emit({
              ...gameToItem(bestPlot.candidate),
              score: Math.round(bestPlot.similarity * 100) / 100,
              profile: "plot",
              reason: `Trama (similitud: ${(bestPlot.similarity * 100).toFixed(0)}%)`,
            });
          }
        }

        // 5. Slot Embedding + LLM — no implementado: enriquecería el top con un
        // pase de phi3 sobre el embedding del juego base.

      } catch (error) {
        if (String(error?.message ?? "").includes("not configured")) {
          emit({ error: "IGDB credentials not configured" });
        } else {
          console.error("Error en videojuegos/recomendacion:", error);
          emit({ error: "Error en recomendación" });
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
