// app/api/musica/detalles/route.js
import { albumGenreNames } from "@/lib/deezer-genres";
//
// El modal de detalle no envía el tipo, así que probamos canción y, si no
// existe, caemos a álbum (los ids de Deezer no colisionan entre recursos).
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  const type = searchParams.get("type");
  if (!id) {
    return Response.json({ error: "Falta el parámetro id" }, { status: 400 });
  }

  try {
    if (type === "album") {
      const album = await fetchAlbum(id);
      if (album) return Response.json(album);
      return Response.json({ error: "No se encontró el álbum" }, { status: 404 });
    }

    const track = await fetchTrack(id);
    if (track) return Response.json(track);

    const album = await fetchAlbum(id);
    if (album) return Response.json(album);

    return Response.json({ error: "No se encontró el título" }, { status: 404 });
  } catch {
    return Response.json({ error: "Error consultando Deezer" }, { status: 502 });
  }
}

async function fetchTrack(id) {
  const res = await fetch(`https://api.deezer.com/track/${id}`);
  if (!res.ok) return null;
  const t = await res.json();
  if (!t || t.error) return null;
  return {
    id: t.id,
    title: t.title,
    artist: t.artist?.name || null,
    album: t.album?.title || null,
    poster: t.album?.cover_big || t.album?.cover_medium || null,
    overview: `${t.artist?.name || "Artista desconocido"} — ${t.album?.title || "Álbum desconocido"} (${t.release_date || "sin año"}, ${formatDuration(t.duration)})`,
    genres: await trackGenres(t),
    duration: t.duration || null,
    release_date: t.release_date || null,
    link: t.link || null,
    preview: t.preview || null,
    bpm: t.bpm || null,
    rank: t.rank || null,
    explicit_lyrics: t.explicit_lyrics ?? null,
    track_position: t.track_position || null,
    disk_number: t.disk_number || null,
    artist_id: t.artist?.id || null,
    album_id: t.album?.id || null,
    artistFans: await artistFans(t.artist?.id),
  };
}

async function fetchAlbum(id) {
  const res = await fetch(`https://api.deezer.com/album/${id}`);
  if (!res.ok) return null;
  const a = await res.json();
  if (!a || a.error) return null;
  return {
    id: a.id,
    title: a.title,
    artist: a.artist?.name || null,
    album: a.title,
    poster: a.cover_big || a.cover_medium || null,
    overview: `Álbum de ${a.artist?.name || "Artista desconocido"} (${a.release_date || "sin año"}, ${a.nb_tracks || 0} pistas)`,
    genres: (a.genres?.data || []).map((g) => g.name).filter(Boolean),
    duration: a.duration || null,
    release_date: a.release_date || null,
    link: a.link || null,
    // Los álbumes no traen preview propio: usamos el de su primera pista.
    preview: a.tracks?.data?.[0]?.preview || null,
    nb_tracks: a.nb_tracks || null,
    artist_id: a.artist?.id || null,
    artistFans: await artistFans(a.artist?.id),
    tracks: (a.tracks?.data || []).map((t) => ({
      id: t.id,
      title: t.title,
      duration: t.duration || null,
      preview: t.preview || null,
    })),
  };
}

async function artistFans(artistId) {
  if (!artistId) return null;
  try {
    const res = await fetch(`https://api.deezer.com/artist/${artistId}`);
    if (!res.ok) return null;
    const data = await res.json();
    return data?.nb_fan ?? null;
  } catch {
    return null;
  }
}

async function trackGenres(track) {
  const fromAlbum = await albumGenreNames(track.album?.id);
  return fromAlbum.length ? fromAlbum : ["Música"];
}

function formatDuration(seconds) {
  if (!seconds) return "sin duración";
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
