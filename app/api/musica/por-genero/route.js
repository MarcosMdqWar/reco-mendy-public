// app/api/musica/por-genero/route.js
import { genreNamesFromIds } from "@/lib/deezer-genres";
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const genreId = searchParams.get("genre_id");
  if (!genreId) {
    return Response.json({ error: "Falta el parámetro genre_id" }, { status: 400 });
  }

  const DEEZER = "https://api.deezer.com";

  // Deezer no expone /genre/{id}/tracks directo. Se obtienen los artistas
  // populares del género y, de cada uno, sus top tracks.
  const artistsRes = await fetch(`${DEEZER}/genre/${encodeURIComponent(genreId)}/artists?limit=6`);
  if (!artistsRes.ok) {
    return Response.json({ error: "Error consultando Deezer" }, { status: 502 });
  }
  const artistsData = await artistsRes.json();
  if (!artistsData.data || artistsData.data.length === 0) {
    return Response.json([], { status: 200 });
  }

  const genreNames = await genreNamesFromIds([Number(genreId)]);
  const genreList = genreNames.length ? genreNames : ["Música"];

  const tracks = [];
  const seenIds = new Set();
  for (const artist of artistsData.data) {
    const topRes = await fetch(`${DEEZER}/artist/${artist.id}/top?limit=3`);
    if (!topRes.ok) continue;
    const topData = await topRes.json();
    if (!topData.data) continue;
    for (const t of topData.data) {
      if (seenIds.has(t.id)) continue;
      seenIds.add(t.id);
      tracks.push({
        id: t.id,
        title: t.title,
        artist: t.artist?.name || null,
        album: t.album?.title || null,
        poster: t.album?.cover_big || null,
        overview: `${t.artist?.name || "Artista desconocido"} · ${t.album?.title || "Álbum desconocido"}`,
        genres: genreList,
        duration: t.duration || null,
        release_date: t.release_date || null,
        link: t.link || null,
        preview: t.preview || null,
      });
      if (tracks.length >= 12) break;
    }
    if (tracks.length >= 12) break;
  }

  return Response.json(tracks);
}
