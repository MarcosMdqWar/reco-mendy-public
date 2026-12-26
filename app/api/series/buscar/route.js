//app/api/series/buscar/route.js
// Búsqueda por texto de series en TMDb (RF-4).
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get("serie");
  if (!query) return Response.json({ error: "Falta el parámetro serie" }, { status: 400 });

  const apiKey = process.env.TMDB_API_KEY;
  const res = await fetch(
    `https://api.themoviedb.org/3/search/tv?api_key=${apiKey}&language=es-MX&query=${encodeURIComponent(query)}`
  );
  const data = await res.json();
  if (!data.results || data.results.length === 0) {
    return Response.json({ error: "No se encontró la serie." }, { status: 404 });
  }
  const top3 = data.results.slice(0, 3);

  const enriched = await Promise.all(
    top3.map(async (show) => {
      const [detailRes, creditsRes, keywordsRes] = await Promise.all([
        fetch(`https://api.themoviedb.org/3/tv/${show.id}?api_key=${apiKey}&language=es-MX`),
        fetch(`https://api.themoviedb.org/3/tv/${show.id}/credits?api_key=${apiKey}`),
        fetch(`https://api.themoviedb.org/3/tv/${show.id}/keywords?api_key=${apiKey}`),
      ]);
      const detail       = await detailRes.json();
      const credits      = await creditsRes.json();
      const keywordsData = await keywordsRes.json();

      // TV keywords vienen en "results" no "keywords"
      const keywords  = keywordsData.results?.slice(0, 10).map(k => k.name) || [];
      const creators  = detail.created_by?.map(c => c.name) || [];
      const cast      = credits.cast?.slice(0, 4).map(a => a.name) || [];
      const networks  = detail.networks?.map(n => n.name) || [];

      // Runtime: TV usa episode_run_time (array), tomamos el primero
      const episodeRuntime = detail.episode_run_time?.[0];
      const runtime = episodeRuntime ? `${episodeRuntime}min/ep` : null;

      const overview = show.overview || detail.overview || "Sin sinopsis disponible.";

      return {
        id: show.id,
        title: show.name,             // normalizado a "title" para reusar componentes
        baseyear: show.first_air_date ? show.first_air_date.slice(0, 4) : null,
        overview,
        poster: show.poster_path ? `https://image.tmdb.org/t/p/w500${show.poster_path}` : null,
        genres: detail.genres?.map(g => g.name) || [],
        runtime,
        seasons: detail.number_of_seasons || null,
        episodes: detail.number_of_episodes || null,
        networks,
        popularity: show.popularity ? Math.round(show.popularity) : null,
        vote_average: show.vote_average ? show.vote_average.toFixed(1) : null,
        creators,
        cast,
        keywords,
        // Para ratings externos (IMDb, RT) habría que llamar a /tv/{id}/external_ids
        // o agarrar la id de imdb que esta en el detalle de pelicula/serie
      };
    })
  );

  return Response.json(enriched);
}
