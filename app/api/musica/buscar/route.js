// app/api/musica/buscar/route.js
//
// Deezer devuelve la misma lista para una consulta. Para variar los resultados
// entre búsquedas, pedimos un pool más grande, conservamos el primer hit
// (relevancia) y sorteamos 2 más.
import { albumGenreNames, genreNamesFromIds } from "@/lib/deezer-genres";

const POOL_SIZE = 25;
const RESULT_SIZE = 3;

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get("song");
  const type = searchParams.get("type") === "album" ? "album" : "track";
  if (!query) {
    return Response.json({ error: "Falta el parámetro song" }, { status: 400 });
  }

  try {
    const res = await fetch(
      `https://api.deezer.com/search/${type}?q=${encodeURIComponent(query)}&limit=${POOL_SIZE}`
    );
    if (!res.ok) {
      return Response.json({ error: "Error consultando Deezer" }, { status: 502 });
    }
    const data = await res.json();
    const pool = Array.isArray(data.data) ? data.data : [];
    if (pool.length === 0) {
      return Response.json({ error: "No se encontró ningún resultado." }, { status: 404 });
    }

    // Primer resultado siempre (el más relevante) + 2 al azar del resto.
    const [top, ...rest] = pool;
    const shuffledRest = rest
      .map((item) => ({ item, sort: Math.random() }))
      .sort((a, b) => a.sort - b.sort)
      .map(({ item }) => item);

    const picked = [top, ...shuffledRest].slice(0, RESULT_SIZE);

    return Response.json(await Promise.all(picked.map((item) => toItem(item, type))));
  } catch {
    return Response.json({ error: "Error consultando Deezer" }, { status: 502 });
  }
}

async function toItem(item, type) {
  if (type === "album") {
    const genres = await genreNamesFromIds([item.genre_id]);
    return {
      id: item.id,
      title: item.title,
      artist: item.artist?.name || null,
      album: item.title,
      poster: item.cover_big || item.cover_medium || null,
      overview: `Álbum de ${item.artist?.name || "Artista desconocido"}${item.nb_tracks ? ` · ${item.nb_tracks} pistas` : ""}`,
      genres: genres.length ? genres : ["Música"],
      duration: null,
      release_date: null,
      link: item.link || null,
      preview: null,
    };
  }

  const genres = await albumGenreNames(item.album?.id);

  return {
    id: item.id,
    title: item.title,
    artist: item.artist?.name || null,
    album: item.album?.title || null,
    poster: item.album?.cover_big || item.album?.cover_medium || null,
    overview: `${item.artist?.name || "Artista desconocido"} · ${item.album?.title || "Álbum desconocido"}`,
    genres: genres.length ? genres : ["Música"],
    duration: item.duration || null,
    release_date: null,
    link: item.link || null,
    preview: item.preview || null,
  };
}
