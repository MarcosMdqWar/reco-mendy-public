//buscar/route.js
// Búsqueda por texto de películas en TMDb (RF-4).
//
// TMDb devuelve la misma lista para una consulta. Para variar los resultados
// entre búsquedas, pedimos el pool completo de la primera página, conservamos
// el primer hit (relevancia) y sorteamos 2 más del resto.
const RESULT_SIZE = 3;

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get("movie");
  if (!query) {
    return Response.json({ error: "Falta el parámetro movie" }, { status: 400 });
  }
  const apiKey = process.env.TMDB_API_KEY;

  const res = await fetch(
    `https://api.themoviedb.org/3/search/movie?api_key=${apiKey}&language=es-MX&query=${encodeURIComponent(query)}`
  );
  const data = await res.json();
  if (!data.results || data.results.length === 0) {
    return Response.json(
      { error: "No se encontró la película." },
      { status: 404 }
    );
  }
  // ── Filtrar películas bloqueadas por el usuario ──
  const searchBlockIds = new Set(
    (request.headers.get('X-Block-Search') ?? '')
      .split(',').filter(Boolean).map(Number)
  );
  const filteredResults = searchBlockIds.size > 0
    ? data.results.filter(m => !searchBlockIds.has(m.id))
    : data.results;
  if (filteredResults.length === 0) {
    return Response.json({ error: "No se encontró la película." }, { status: 404 });
  }

  // Primer resultado siempre (el más relevante) + 2 al azar del resto.
  const [top, ...rest] = filteredResults;
  const shuffledRest = rest
    .map((movie) => ({ movie, sort: Math.random() }))
    .sort((a, b) => a.sort - b.sort)
    .map(({ movie }) => movie);
  const picked = [top, ...shuffledRest].slice(0, RESULT_SIZE);

  //paralelo
  const enriched = await Promise.all(
    picked.map(async (movie) => {
      const [detailRes, creditsRes, keywordsRes] = await Promise.all([
        fetch(`https://api.themoviedb.org/3/movie/${movie.id}?api_key=${apiKey}&language=es-MX`),
        fetch(`https://api.themoviedb.org/3/movie/${movie.id}/credits?api_key=${apiKey}`),
        fetch(`https://api.themoviedb.org/3/movie/${movie.id}/keywords?api_key=${apiKey}`)
      ]);
      const detail = await detailRes.json();
      const credits = await creditsRes.json();
      const keywordsData = await keywordsRes.json(); //!

      const keywords = keywordsData.keywords?.slice(0, 10).map(k => k.name) || [];
      const director = credits.crew?.find(p => p.job === "Director")?.name || null;
      const cast = credits.cast?.slice(0, 4).map(a => a.name) || [];
      // Runtime formateado: "h m"
      const runtime = detail.runtime
        ? `${Math.floor(detail.runtime / 60)}h ${detail.runtime % 60}m`
        : null;
      const overview = movie.overview || detail.overview || "Sin sinopsis disponible.";

      return {
        id: movie.id,
        title: movie.title,
        baseyear: movie.release_date ? movie.release_date.slice(0, 4) : null,
        overview,
        poster: movie.poster_path ? `https://image.tmdb.org/t/p/w500${movie.poster_path}` : null,
        genres: detail.genres?.map(g => g.name) || [],
        runtime,
        popularity: movie.popularity ? Math.round(movie.popularity) : null,
        vote_average: movie.vote_average ? movie.vote_average.toFixed(1) : null,
        director,
        cast,
        keywords, // Inyectamos las keywords en el objeto final
        // backdrop: movie.backdrop_path
        //   ? `https://image.tmdb.org/t/p/w780${movie.backdrop_path}`
        //   : null,
        // logo: movie.logo_path
        //   ? `https://image.tmdb.org/t/p/w92${movie.logo_path}`
        //   : null,
        // Para ratings de IMDB, Rotten Tomatoes, etc. habría que hacer 
        // una llamada adicional a /movie/{movie_id}/external_ids para 
        // obtener el IMDb ID y luego usar la API de IMDb o OMDb.
        // (o scrapearlos con una API no oficial)
      };
    })
  );

  return Response.json(enriched);
}