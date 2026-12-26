// app/api/musica/random/route.js
// Tracks: bloque de mediana popularidad del chart de canciones.
// Álbumes: clásicos históricos (rotados) + álbumes populares actuales.
import { albumGenreNames } from "@/lib/deezer-genres";
import { nextHistoricAlbums } from "@/lib/historic-albums";

const CHART_LIMIT = 50;
const SKIP_MIN = 10;
const SKIP_MAX = 40;
const ALBUM_POOL = 20;

const DEEZER = "https://api.deezer.com";

const fetchJson = async (url) => {
  const res = await fetch(url);
  if (!res.ok) return null;
  return res.json();
};

const normalize = (value) =>
  String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Título sin sufijos como "(Remastered 2009)" o "[Live]". */
const baseTitle = (value) =>
  normalize(String(value || "").replace(/[([][^)\]]*[)\]]/g, " "));

const artistMatch = (candidate, target) => {
  const a = normalize(candidate);
  const b = normalize(target);
  return Boolean(a && b && (a.includes(b) || b.includes(a)));
};

const shuffle = (items) => {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

const classicQuota = () => {
  const r = Math.random();
  if (r < 0.25) return 3;
  if (r < 0.65) return 2;
  return 1;
};

const classicCache = new Map();

async function resolveHistoricAlbum(entry) {
  const cacheKey = `${normalize(entry.artist)}|${normalize(entry.title)}`;
  if (classicCache.has(cacheKey)) return classicCache.get(cacheKey);

  const query = `${entry.artist} ${entry.title}`;
  const data = await fetchJson(
    `${DEEZER}/search/album?q=${encodeURIComponent(query)}&limit=5`
  );
  const results = Array.isArray(data?.data) ? data.data : [];
  const target = baseTitle(entry.title);

  const match =
    results.find((a) => baseTitle(a.title) === target && artistMatch(a.artist?.name, entry.artist)) ||
    results.find((a) => baseTitle(a.title) === target) ||
    results.find((a) => baseTitle(a.title).startsWith(`${target} `) && artistMatch(a.artist?.name, entry.artist)) ||
    results.find((a) => baseTitle(a.title).startsWith(`${target} `));

  const album = match
    ? {
        id: match.id,
        title: match.title,
        poster: match.cover_big || match.cover_medium || null,
        artist: match.artist?.name || entry.artist,
      }
    : null;

  if (album) classicCache.set(cacheKey, album);
  return album;
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const type = searchParams.get("type") === "album" ? "album" : "track";

  try {
    if (type === "album") {
      const historicEntries = nextHistoricAlbums(classicQuota());
      const [chart, historicResolved] = await Promise.all([
        fetchJson(`${DEEZER}/chart/0/tracks?limit=50`),
        Promise.all(historicEntries.map(resolveHistoricAlbum)),
      ]);

      const tracks = Array.isArray(chart?.data) ? chart.data : [];
      const seen = new Set();
      const modernPool = [];
      for (const track of tracks) {
        const album = track.album;
        if (!album?.id || seen.has(album.id)) continue;
        seen.add(album.id);
        modernPool.push({
          id: album.id,
          title: album.title,
          poster: album.cover_big || album.cover_medium || null,
          artist: track.artist?.name || null,
        });
        if (modernPool.length >= ALBUM_POOL) break;
      }

      // Clásicos primero; el resto se completa con actuales al azar.
      const picked = [];
      const usedIds = new Set();
      for (const candidate of [...historicResolved.filter(Boolean), ...shuffle(modernPool)]) {
        if (picked.length >= 3) break;
        if (candidate?.id == null || usedIds.has(candidate.id)) continue;
        usedIds.add(candidate.id);
        picked.push(candidate);
      }
      if (picked.length === 0) return Response.json([]);

      const results = await Promise.all(picked.map(async (album) => {
        const genres = await albumGenreNames(album.id);
        const genreList = genres.length ? genres : ["Música"];
        return {
          id: album.id,
          title: album.title,
          artist: album.artist,
          album: album.title,
          poster: album.poster,
          overview: `Álbum de ${album.artist || "Artista desconocido"}`,
          genres: genreList,
          duration: null,
          release_date: null,
          link: null,
          preview: null,
        };
      }));

      return Response.json(results);
    }

    // ── Tracks ──
    const res = await fetch(`https://api.deezer.com/chart/0/tracks?limit=50`);
    if (!res.ok) {
      return Response.json({ error: "Error consultando Deezer" }, { status: 502 });
    }
    const data = await res.json();
    const list = Array.isArray(data.data) ? data.data : [];
    if (list.length === 0) return Response.json([]);

    // Bloque de mediana popularidad, con offset aleatorio para variar.
    const skip = Math.floor(Math.random() * (SKIP_MAX - SKIP_MIN + 1)) + SKIP_MIN;
    const midPool = list.slice(skip, skip + CHART_LIMIT);
    if (midPool.length === 0) return Response.json([]);

    const picked = midPool
      .map((item) => ({ item, sort: Math.random() }))
      .sort((a, b) => a.sort - b.sort)
      .slice(0, 3)
      .map(({ item }) => item);

    const results = await Promise.all(picked.map(async (item) => {
      const artist = item.artist?.name || null;
      const genres = await albumGenreNames(item.album?.id);
      const genreList = genres.length ? genres : ["Música"];
      return {
        id: item.id,
        title: item.title,
        artist,
        album: item.album?.title || null,
        poster: item.album?.cover_big || item.album?.cover_medium || null,
        overview: `${artist || "Artista desconocido"} · ${item.album?.title || "Álbum desconocido"}`,
        genres: genreList,
        duration: item.duration || null,
        release_date: null,
        link: item.link || null,
        preview: item.preview || null,
      };
    }));

    return Response.json(results);
  } catch {
    return Response.json({ error: "Error consultando Deezer" }, { status: 502 });
  }
}
