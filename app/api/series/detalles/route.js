// app/api/series/detalles/route.js — detalles de una serie (RF-7).
const cache = new Map();
const TTL   = 60 * 60 * 1000;

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const serieId = searchParams.get("id");
  if (!serieId) return Response.json({ error: "Falta id de serie" }, { status: 400 });
  const regionCode = (searchParams.get("region") || "AR").toUpperCase();
  const cacheKey = `${serieId}:${regionCode}`;

  const cached = cache.get(cacheKey);
  if (cached && Date.now() < cached.exp) return Response.json(cached.data);

  const apiKey = process.env.TMDB_API_KEY;
  try {
    // El fetch de watch/providers está AISLADO: si falla no derriba el resto
    // del detalles (que usan recomendacion y cross). Null => sin proveedores.
    const watchSafe = fetch(`https://api.themoviedb.org/3/tv/${serieId}/watch/providers?api_key=${apiKey}`)
      .then(r => r.json())
      .catch(() => null);

    // Los backdrops para el slider también están AISLADOS: si fallan no
    // derriban el resto del detalles. null => sin capturas.
    const imagesSafe = fetch(`https://api.themoviedb.org/3/tv/${serieId}/images?api_key=${apiKey}&language=es-MX&include_image_language=en,es,null`)
      .then(r => r.json())
      .catch(() => null);

    const [detailRes, creditsRes, keywordsRes, videosRes, externalRes, watchData, imagesData] = await Promise.all([
      fetch(`https://api.themoviedb.org/3/tv/${serieId}?api_key=${apiKey}&language=es-MX`),
      fetch(`https://api.themoviedb.org/3/tv/${serieId}/credits?api_key=${apiKey}`),
      fetch(`https://api.themoviedb.org/3/tv/${serieId}/keywords?api_key=${apiKey}`),
      fetch(`https://api.themoviedb.org/3/tv/${serieId}/videos?api_key=${apiKey}&language=es-MX`),
      fetch(`https://api.themoviedb.org/3/tv/${serieId}/external_ids?api_key=${apiKey}`),
      watchSafe,
      imagesSafe,
    ]);

    const detail       = await detailRes.json();
    const credits      = await creditsRes.json();
    const keywordsData = await keywordsRes.json();
    const videosData   = await videosRes.json();
    const externalData = await externalRes.json();

    // Trailer oficial de YouTube, fallback a cualquier video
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

    // ID de IMDb para link directo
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

    const genres   = detail.genres?.map(g => g.name) || [];
    const creators = detail.created_by?.map(c => c.name) || [];
    const networks = detail.networks?.map(n => n.name) || [];

    const topCast  = credits.cast?.slice(0, 5) || [];
    const actors   = topCast.map(a => a.name);
    const actorIds = topCast.map(a => a.id);

    // TV keywords vienen en "results"
    const keywords = keywordsData.results?.slice(0, 10).map(k => k.name) || [];

    const year = detail.first_air_date
      ? new Date(detail.first_air_date).getFullYear()
      : null;

    const episodeRuntime = detail.episode_run_time?.[0];
    const runtime = episodeRuntime ? `${episodeRuntime}min/ep` : null;

    const result = {
      id: detail.id,
      title: detail.name,
      year,
      genres,
      creators,   // equivalente a "director" para series
      networks,
      actors,
      actorIds,
      rating: detail.vote_average,
      overview: detail.overview,
      keywords,
      seasons: detail.number_of_seasons || null,
      episodes: detail.number_of_episodes || null,
      runtime,
      trailer: trailer,   // YouTube key, o null
      imdbId: imdbId,     // "tt..." o null
      backdrops,          // URLs w1280 para el slider, o []
      videos,             // [{ key, name }] YouTube para el slider, o []
      watch: { region: regionCode, providers }, // disponibilidad por país, o { providers: null }
      // status: detail.status, // "Returning Series", "Ended", etc.
    };

    cache.set(cacheKey, { data: result, exp: Date.now() + TTL });
    return Response.json(result);
  } catch {
    return Response.json({ error: "Error al obtener detalles de la serie" }, { status: 500 });
  }
}
