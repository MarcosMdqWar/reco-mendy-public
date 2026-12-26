// app/api/peliculas/random/route.js — película aleatoria (RF-5).

import { getRandomMovieId } from "@/lib/get-random-movie";

// Tope de intentos: sin esto, un 401/429 de TMDb hacía que el while girara
// indefinidamente disparando 3 requests por vuelta.
const MAX_ATTEMPTS = 12;

export async function GET() {
  const apiKey = process.env.TMDB_API_KEY;
  const validMovies = [];
  let attempts = 0;

  try {
    while (validMovies.length < 2 && attempts < MAX_ATTEMPTS) {
      attempts += 1;
      const movieId = getRandomMovieId();
      try {
        const [detailRes, creditsRes, keywordsRes] = await Promise.all([
          fetch(`https://api.themoviedb.org/3/movie/${movieId}?api_key=${apiKey}&language=es-MX`),
          fetch(`https://api.themoviedb.org/3/movie/${movieId}/credits?api_key=${apiKey}`),
          fetch(`https://api.themoviedb.org/3/movie/${movieId}/keywords?api_key=${apiKey}&language=es-MX`),
        ]);
        if (!detailRes.ok) {
          // 401/403 = credencial inválida o revocada: reintentar no sirve.
          if (detailRes.status === 401 || detailRes.status === 403) break;
          continue;
        }

        const detail = await detailRes.json();
        const credits = await creditsRes.json();
        const keywordsData = await keywordsRes.json();
        const keywords = keywordsData.keywords?.slice(0, 10).map(k => k.name) || [];
        const director = credits.crew?.find(p => p.job === "Director")?.name || null;
        const cast = credits.cast?.slice(0, 4).map(a => a.name) || [];
        const runtime = detail.runtime
          ? `${Math.floor(detail.runtime / 60)}h ${detail.runtime % 60}m`
          : null;
        const overview = detail.overview || "Sin sinopsis disponible.";
        validMovies.push({
          id: detail.id,
          title: detail.title,
          baseyear: detail.release_date ? detail.release_date.slice(0, 4) : null,
          overview,
          poster: detail.poster_path ? `https://image.tmdb.org/t/p/w500${detail.poster_path}` : null,
          genres: detail.genres?.map(g => g.name) || [],
          popularity: detail.popularity ? Math.round(detail.popularity) : null,
          vote_average: detail.vote_average ? detail.vote_average.toFixed(1) : null,
          director,
          runtime,
          cast,
          keywords,
        });
      } catch {
        console.error(`Error buscando el ID ${movieId}, intentando otro...`);
      }
    }
    if (validMovies.length === 0) {
      console.error(`No se pudo obtener ninguna película tras ${attempts} intentos.`);
    }
    return Response.json(validMovies);
  } catch (error) {
    console.error("Error al buscar película aleatoria:", error);
    return Response.json(
      { error: "Error en random" },
      { status: 500 }
    );
  }
}