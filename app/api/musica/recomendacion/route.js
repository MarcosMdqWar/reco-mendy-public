// app/api/musica/recomendacion/route.js
// Recomendaciones de música vía Deezer + Ollama (semántica).
// Endpoint SSE que devuelve 6 slots: mismo artista, artistas relacionados,
// mismo género, descubrimiento (chart), colaboraciones y afinidad semántica.
// Soporta `type=track` (default) y `type=album`.
import { getEmbedding, cosineSim } from "@/lib/embeddings";
import { getAuthUser, hasPlot } from '@/lib/api-auth';
import { albumGenreNames } from "@/lib/deezer-genres";

const DEEZER = "https://api.deezer.com";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const fetchJson = async (url) => {
  const res = await fetch(url);
  if (!res.ok) return null;
  return res.json();
};

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  const type = searchParams.get("type") === "album" ? "album" : "track";
  if (!id) return Response.json({ error: "Falta id" }, { status: 400 });

  const blockedIds = new Set(
    (request.headers.get("X-Blocked-Ids") ?? "")
      .split(",")
      .filter(Boolean)
      .map(Number)
  );
  const plotUser = await getAuthUser(request);
  const isPlotAllowed = plotUser ? hasPlot(plotUser.role) : false;

  // Contrato de MediaPage para pistas y álbumes.
  const toContract = async (item) => {
    // Deezer no expone el género en el item: sale del álbum (cacheado).
    const genres = await albumGenreNames(type === "album" ? item.id : item.album?.id);
    const genreList = genres.length ? genres : ["Música"];

    if (type === "album") {
      return {
        id: item.id,
        title: item.title,
        artist: item.artist?.name || null,
        album: item.title,
        poster: item.cover_big || item.cover_medium || null,
        overview: `Álbum de ${item.artist?.name || "Artista desconocido"}${item.release_date ? ` (${item.release_date})` : ""}`,
        genres: genreList,
        duration: null,
        release_date: item.release_date || null,
        link: item.link || null,
        preview: null,
      };
    }
    return {
      id: item.id,
      title: item.title,
      artist: item.artist?.name || null,
      album: item.album?.title || null,
      poster: item.album?.cover_big || item.album?.cover_medium || null,
      overview: `${item.artist?.name || "Artista desconocido"} — ${item.album?.title || "Álbum desconocido"}`,
      genres: genreList,
      duration: item.duration || null,
      release_date: item.release_date || null,
      link: item.link || null,
      preview: item.preview || null,
    };
  };

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const emit = (data) =>
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));

      try {
        // ── 1. Base (canción o álbum) ──
        const base = await fetchJson(`${DEEZER}/${type}/${id}`);
        if (!base || base.error) {
          emit({ error: `No se encontró ${type === "album" ? "el álbum" : "la canción"} base` });
          controller.close();
          return;
        }

        const baseArtistId = base.artist?.id;
        // En álbumes el género viene como genres.data[]; /track/{id} no expone
        // genre_id, así que para canciones lo tomamos del álbum.
        let baseGenreId = type === "album" ? base.genres?.data?.[0]?.id ?? base.genre_id ?? null : base.genre_id ?? null;
        if (!baseGenreId && base.album?.id) {
          const albumData = await fetchJson(`${DEEZER}/album/${base.album.id}`);
          baseGenreId = albumData?.genres?.data?.[0]?.id ?? albumData?.genre_id ?? null;
        }

        // ── 2. Pools paralelos ──
        const [sameArtist, relatedArtists, chartItems] = await Promise.all([
          baseArtistId
            ? fetchJson(
                type === "album"
                  ? `${DEEZER}/artist/${baseArtistId}/albums?limit=12`
                  : `${DEEZER}/artist/${baseArtistId}/top?limit=12`
              )
            : Promise.resolve(null),
          baseArtistId
            ? fetchJson(`${DEEZER}/artist/${baseArtistId}/related?limit=8`)
            : Promise.resolve(null),
          fetchJson(`${DEEZER}/chart/0/${type === "album" ? "albums" : "tracks"}?limit=12`),
        ]);

        // El género no expone listado directo de canciones/álbumes:
        // /genre/{id}/tracks no existe (error 600). Usamos sus artistas.
        let genreItems = [];
        if (baseGenreId) {
          const genreArtists = await fetchJson(`${DEEZER}/genre/${baseGenreId}/artists?limit=6`);
          for (const artist of (genreArtists?.data || []).slice(0, 4)) {
            const pool = await fetchJson(
              type === "album"
                ? `${DEEZER}/artist/${artist.id}/albums?limit=2`
                : `${DEEZER}/artist/${artist.id}/top?limit=2`
            );
            if (pool?.data) genreItems.push(...pool.data);
            await sleep(100); // cortesía con Deezer
          }
        }

        const dedupById = (arr) => arr.filter((t, i, a) => a.findIndex((x) => x.id === t.id) === i);
        const notBlocked = (arr) => arr.filter((t) => !blockedIds.has(t.id));
        const notSelf = (arr) => arr.filter((t) => String(t.id) !== String(id));

        // Slot A: mismo artista
        const sameArtistItems = dedupById(notBlocked(notSelf(sameArtist?.data || [])));

        // Slot B: artistas relacionados → su top / sus álbumes
        const relatedItems = [];
        for (const artist of (relatedArtists?.data || []).slice(0, 4)) {
          const pool = await fetchJson(
            type === "album"
              ? `${DEEZER}/artist/${artist.id}/albums?limit=3`
              : `${DEEZER}/artist/${artist.id}/top?limit=3`
          );
          if (pool?.data) relatedItems.push(...pool.data);
          await sleep(100); // cortesía con Deezer
        }
        const relatedItemsDedup = dedupById(notBlocked(notSelf(relatedItems)));

        // Slot C: mismo género
        const genreItemsDedup = dedupById(notBlocked(notSelf(genreItems)));

        // Slot D: descubrimiento (chart)
        const chartDedup = dedupById(notBlocked(notSelf(chartItems?.data || [])));

        const usedIds = new Set([String(id)]);

        const emitSlot = async (profile, reason, items) => {
          // Elegimos al azar entre los candidatos del slot (no siempre el primero):
          // así el chart no repite siempre el mismo hit (p. ej. el #1 global).
          const available = items.filter((t) => !usedIds.has(String(t.id)));
          if (available.length === 0) return;
          const pick = available[Math.floor(Math.random() * available.length)];
          usedIds.add(String(pick.id));
          emit({ ...(await toContract(pick)), profile, reason });
        };

        // ── 3. Emitir los 5 primeros slots ──
        await emitSlot("mismo_artista", "Mismo artista", sameArtistItems);
        await emitSlot("artista_relacionado", "Artista similar", relatedItemsDedup);
        await emitSlot("mismo_genero", "Mismo género", genreItemsDedup);
        await emitSlot("descubrimiento", "Descubrimiento", chartDedup);
        await emitSlot("colaboracion", "Colaboración", relatedItemsDedup);

        // ── 4. Slot 6: afinidad semántica (Ollama) ──
        if (isPlotAllowed) {
          const pool = dedupById([
            ...sameArtistItems,
            ...relatedItemsDedup,
            ...genreItemsDedup,
            ...chartDedup,
          ]).filter((t) => !usedIds.has(String(t.id)));

          if (pool.length > 0) {
            const baseText = type === "album"
              ? `${base.title} ${base.artist?.name || ""}`
              : `${base.title} ${base.artist?.name || ""} ${base.album?.title || ""}`;
            const baseVector = await getEmbedding(baseText);
            const scored = await Promise.all(
              pool.map(async (t) => {
                const text = type === "album"
                  ? `${t.title} ${t.artist?.name || ""}`
                  : `${t.title} ${t.artist?.name || ""} ${t.album?.title || ""}`;
                const vector = await getEmbedding(text);
                return { item: t, sim: cosineSim(baseVector, vector) };
              })
            );
            scored.sort((a, b) => b.sim - a.sim);
            const best = scored[0];
            if (best && best.sim > 0) {
              usedIds.add(String(best.item.id));
              emit({
                ...(await toContract(best.item)),
                profile: "afinidad",
                reason: `Afinidad semántica (similitud: ${(best.sim * 100).toFixed(0)}%)`,
              });
            }
          }
        }

        emit({ done: true });
      } catch (error) {
        console.error(error);
        emit({ error: "Error en recomendación de música" });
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
