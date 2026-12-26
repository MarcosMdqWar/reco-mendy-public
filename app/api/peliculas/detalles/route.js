// app/api/peliculas/detalles/route.js — detalles de una película (RF-7).
const cache = new Map();
const TTL = 60 * 60 * 1000;

export async function GET(request) {
  //Obtener parámetros de la URL
  const { searchParams } = new URL(request.url);
  const movieId = searchParams.get("id");
  if (!movieId) return Response.json({ error: "Falta id de película" }, { status: 400 });
  const regionCode = (searchParams.get("region") || "AR").toUpperCase();
  const cacheKey = `${movieId}:${regionCode}`;
  const cached = cache.get(cacheKey);
  if (cached && Date.now() < cached.exp) return Response.json(cached.data);

  const apiKey = process.env.TMDB_API_KEY;
  try { //requests en paralelo
    // El fetch de watch/providers está AISLADO: si falla no derriba el resto
    // del detalles (que usan recomendación y cross). null => sin proveedores.
    const watchSafe = fetch(`https://api.themoviedb.org/3/movie/${movieId}/watch/providers?api_key=${apiKey}`)
      .then(r => r.json())
      .catch(() => null);

    // Los backdrops para el slider también están AISLADOS: si fallan no
    // derriban el resto del detalles. null => sin capturas.
    const imagesSafe = fetch(`https://api.themoviedb.org/3/movie/${movieId}/images?api_key=${apiKey}&language=es-MX&include_image_language=en,es,null`)
      .then(r => r.json())
      .catch(() => null);

    const [movieRes, creditsRes, keywordsRes, videosRes, externalRes, watchData, imagesData] = await Promise.all([
      fetch(`https://api.themoviedb.org/3/movie/${movieId}?api_key=${apiKey}&language=es-MX`),
      fetch(`https://api.themoviedb.org/3/movie/${movieId}/credits?api_key=${apiKey}`),
      fetch(`https://api.themoviedb.org/3/movie/${movieId}/keywords?api_key=${apiKey}&language=es-MX`),
      fetch(`https://api.themoviedb.org/3/movie/${movieId}/videos?api_key=${apiKey}&language=es-MX`),
      fetch(`https://api.themoviedb.org/3/movie/${movieId}/external_ids?api_key=${apiKey}`),
      watchSafe,
      imagesSafe,
    ]);

    //Convertir respuestas a JSON
    const movieData    = await movieRes.json();
    const creditsData  = await creditsRes.json();
    const keywordsData = await keywordsRes.json();
    const videosData   = await videosRes.json();
    const externalData = await externalRes.json();

    const genres = movieData.genres.map(g => g.name);
    const directorObj = creditsData.crew.find(
      person => person.job === "Director"
    );
    const director = directorObj ? directorObj.name : null;

    // Top 5 actores con nombre e ID (el ID permite matching exacto en el recomendador)
    const topCast = creditsData.cast.slice(0, 5);
    const actors   = topCast.map(actor => actor.name);
    const actorIds = topCast.map(actor => actor.id);
    const keywords = keywordsData.keywords?.slice(0, 10).map(k => k.name) || [];

    // Trailer oficial de YouTube (type === "Trailer"), fallback a cualquier video promocional
    const videoList = Array.isArray(videosData.results) ? videosData.results : [];
    const trailer = videoList.find(v => v.site === "YouTube" && v.type === "Trailer")?.key
      ?? videoList.find(v => v.site === "YouTube")?.key
      ?? null;

    // Lista completa de videos YouTube para el slider (el trailer es el primero destacado)
    const videos = videoList
      .filter(v => v.site === "YouTube" && v.key)
      .map(v => ({ key: v.key, name: v.name || null }));

    // Backdrops para el slider de capturas (patrón aislado → [] si falla o está vacío)
    const backdrops = Array.isArray(imagesData?.backdrops)
      ? imagesData.backdrops
          .slice(0, 8)
          .map(b => b.file_path ? `https://image.tmdb.org/t/p/w1280${b.file_path}` : null)
          .filter(Boolean)
      : [];

    // ID de IMDb para el link directo
    const imdbId = externalData.imdb_id || null;

    // Dónde ver: watch providers de TMDB para el país pedido (default AR)
    const watchResults = watchData.results || {};
    const region = watchResults[regionCode] || null;
    const mapProvider = (list) => (list || []).map(p => ({
      name: p.provider_name,
      logo: p.logo_path ? `https://image.tmdb.org/t/p/w92${p.logo_path}` : null,
    }));
    const providers = region ? {
      link: region.link || null,
      flatrate: mapProvider(region.flatrate),
      rent: mapProvider(region.rent),
      buy: mapProvider(region.buy),
      free: mapProvider(region.free),
      ads: mapProvider(region.ads),
    } : null;

    //Construir objeto final (modelo de datos propio)
    const year = movieData.release_date
      ? new Date(movieData.release_date).getFullYear()
      : null;

    const result = {
      id: movieData.id,
      title: movieData.title,
      year: year,
      collection: movieData.belongs_to_collection || null,
      genres: genres,
      director: director,
      actors: actors,
      actorIds: actorIds,
      rating: movieData.vote_average,
      overview: movieData.overview,
      keywords: keywords,
      trailer: trailer,   // YouTube key, o null
      imdbId: imdbId,     // "tt..." o null
      backdrops,          // URLs w1280 para el slider, o []
      videos,             // [{ key, name }] YouTube para el slider, o []
      watch: { region: regionCode, providers }, // disponibilidad por país, o { providers: null }
    };
    //Devolver resultado al frontend
    cache.set(cacheKey, { data: result, exp: Date.now() + TTL });
    return Response.json(result);
  } catch {
    return Response.json(
      { error: "Error al obtener detalles de la película" },
      { status: 500 }
    );
  }
}