// app/api/series/random/route.js
// Serie aleatoria (RF-5).

import { getRandomSeriesId } from "@/lib/random-series";

// Obliga a Next.js a ejecutar la ruta en cada petición
export const dynamic = "force-dynamic";

export async function GET() {
  const apiKey = process.env.TMDB_API_KEY;
  const serieId = getRandomSeriesId();

  try {
    const [detailRes, creditsRes, keywordsRes] = await Promise.all([
      fetch(`https://api.themoviedb.org/3/tv/${serieId}?api_key=${apiKey}&language=es-MX`),
      fetch(`https://api.themoviedb.org/3/tv/${serieId}/credits?api_key=${apiKey}`),
      fetch(`https://api.themoviedb.org/3/tv/${serieId}/keywords?api_key=${apiKey}`),
    ]);

    if (!detailRes.ok) throw new Error("Serie no encontrada en TMDb");

    const detail = await detailRes.json();
    const credits = await creditsRes.json();
    const keywordsData = await keywordsRes.json();

    const keywords = keywordsData.results?.slice(0, 10).map(k => k.name) || [];
    const creators = detail.created_by?.map(c => c.name) || [];
    const networks = detail.networks?.map(n => n.name) || [];
    const cast = credits.cast?.slice(0, 4).map(a => a.name) || [];

    const episodeRuntime = detail.episode_run_time?.[0];
    const runtime = episodeRuntime ? `${episodeRuntime}min/ep` : null;

    return Response.json({
      id: detail.id,
      title: detail.name,
      baseyear: detail.first_air_date ? detail.first_air_date.slice(0, 4) : null,
      overview: detail.overview || "Sin sinopsis disponible.",
      poster: detail.poster_path ? `https://image.tmdb.org/t/p/w500${detail.poster_path}` : null,
      genres: detail.genres?.map(g => g.name) || [],
      runtime,
      seasons: detail.number_of_seasons || null,
      episodes: detail.number_of_episodes || null,
      networks,
      popularity: detail.popularity ? Math.round(detail.popularity) : null,
      vote_average: detail.vote_average ? detail.vote_average.toFixed(1) : null,
      creators,
      cast,
      keywords,
    });
  } catch (error) {
    console.error("Error al buscar serie aleatoria:", error);
    return Response.json({ error: "Error en random" }, { status: 500 });
  }
}