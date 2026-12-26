// app/api/series/episodios-top/route.js
// Top 3 episodios de una serie rankeados por vote_average de TMDb.
// TMDb no tiene endpoint directo de "top episodes": se fetchean las
// temporadas (GET /tv/{id}/season/{n}) y se rankean los episodios votados.

const cache = new Map();
const TTL = 60 * 60 * 1000;

const MAX_SEASONS = 10;
const BATCH_SIZE = 5;
const BATCH_DELAY_MS = 300;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return Response.json({ error: "Falta id de serie" }, { status: 400 });
  const serieId = Number(id);
  if (!Number.isInteger(serieId) || serieId < 0) {
    return Response.json({ error: "Id de serie inválido" }, { status: 400 });
  }

  const cacheKey = String(serieId);
  const cached = cache.get(cacheKey);
  if (cached && Date.now() < cached.exp) return Response.json(cached.data);

  const apiKey = process.env.TMDB_API_KEY;
  try {
    const detailRes = await fetch(`https://api.themoviedb.org/3/tv/${serieId}?api_key=${apiKey}&language=es-MX`);
    if (!detailRes.ok) {
      return Response.json({ error: "Serie no encontrada" }, { status: 404 });
    }
    const detail = await detailRes.json();
    const totalSeasons = detail.number_of_seasons || 1;
    const seasonsToFetch = Math.min(totalSeasons, MAX_SEASONS);

    const fetchSeason = (n) => fetch(`https://api.themoviedb.org/3/tv/${serieId}/season/${n}?api_key=${apiKey}&language=es-MX`)
      .then(r => r.json())
      .catch(() => null);

    const episodes = [];
    for (let i = 0; i < seasonsToFetch; i += BATCH_SIZE) {
      const batch = Array.from({ length: Math.min(BATCH_SIZE, seasonsToFetch - i) }, (_, j) => i + j + 1);
      const seasonDataList = await Promise.all(batch.map(fetchSeason));
      for (const seasonData of seasonDataList) {
        const seasonNumber = seasonData?.season_number ?? null;
        for (const ep of (seasonData?.episodes || [])) {
          if (ep.vote_count > 0 && ep.vote_average > 0) {
            episodes.push({
              season: seasonNumber ?? ep.season_number ?? 0,
              episode: ep.episode_number,
              name: ep.name,
              air_date: ep.air_date || null,
              rating: ep.vote_average,
              votes: ep.vote_count,
            });
          }
        }
      }
      if (i + BATCH_SIZE < seasonsToFetch) await sleep(BATCH_DELAY_MS);
    }

    episodes.sort((a, b) => b.rating - a.rating);
    const top3 = episodes.slice(0, 3);

    const result = { top: top3 };
    cache.set(cacheKey, { data: result, exp: Date.now() + TTL });
    return Response.json(result);
  } catch {
    return Response.json({ top: [] });
  }
}