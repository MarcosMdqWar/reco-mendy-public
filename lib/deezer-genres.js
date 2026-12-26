// lib/deezer-genres.js
// Resolución de géneros de Deezer.
//
// Deezer NO devuelve genre_id en /search/track, /chart/0/tracks ni en los
// álbumes de /artist/{id}/albums; solo /album/{id} trae `genres.data[]` y
// /search/album trae `genre_id`. Este helper cachea el mapa id→nombre de
// /genre y los géneros por álbum para no repetir requests.
const DEEZER = "https://api.deezer.com";
const ALBUM_CACHE_LIMIT = 500;

let genreMapPromise = null;
const albumGenreCache = new Map();

async function fetchJson(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/** Mapa id→nombre de los géneros de Deezer (cacheado en memoria). */
export async function getGenreMap() {
  if (!genreMapPromise) {
    genreMapPromise = fetchJson(`${DEEZER}/genre`).then((data) => {
      const map = new Map();
      for (const g of data?.data || []) {
        // id 0 = "Todos", no es un género real.
        if (g?.id && g.name) map.set(g.id, g.name);
      }
      return map;
    });
  }
  return genreMapPromise;
}

/** Nombres de género a partir de ids (ej: genre_id de /search/album). */
export async function genreNamesFromIds(ids) {
  const map = await getGenreMap();
  return (ids || []).map((id) => map.get(Number(id))).filter(Boolean);
}

/** Géneros de un álbum según /album/{id} (cacheado por id). */
export async function albumGenreNames(albumId) {
  if (!albumId) return [];
  if (albumGenreCache.has(albumId)) return albumGenreCache.get(albumId);

  const data = await fetchJson(`${DEEZER}/album/${albumId}`);
  const names = (data?.genres?.data || [])
    .map((g) => g.name)
    .filter(Boolean);

  if (albumGenreCache.size >= ALBUM_CACHE_LIMIT) albumGenreCache.clear();
  albumGenreCache.set(albumId, names);
  return names;
}

/** Géneros de una canción: /track/{id} no los trae, se leen de su álbum. */
export async function trackGenreNames(track) {
  return albumGenreNames(track?.album?.id);
}
