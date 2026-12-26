// app/api/stats/radar/route.ts
// Radar de géneros del perfil (RF-15).
// Radar de géneros más vistos: agrupa los registros de `watched` del usuario
// por género y devuelve counts + ítems por eje. Solo considera los géneros
// del set del radar para el media_type; cualquier otro cae en el bucket "Otro".
// Cada ítem incluye título, año, cuándo se vio (created) y rating (para color).

import PocketBase from 'pocketbase';
import { NextRequest } from 'next/server';
import { MOVIE_GENRES, SERIES_GENRES, GAME_GENRES, GAME_GENRE_IGDB_TO_LABEL } from '@/lib/genres';

const PB_URL = process.env.NEXT_PUBLIC_POCKETBASE_URL ?? 'http://127.0.0.1:8090';

async function authPb(request: NextRequest) {
  const token = request.headers.get('Authorization')?.replace('Bearer ', '');
  if (!token) return null;
  const pb = new PocketBase(PB_URL);
  pb.authStore.save(token, null);
  try {
    const auth = await pb.collection('users').authRefresh();
    return { pb, userId: auth.record.id };
  } catch { return null; }
}

export async function GET(request: NextRequest) {
  const session = await authPb(request);
  if (!session) return Response.json({ error: 'No autorizado' }, { status: 401 });
  const { pb, userId } = session;

  try {
    const mediaType = (new URL(request.url).searchParams.get('media_type') ?? 'peliculas') as 'peliculas' | 'series' | 'videojuegos';
    if (mediaType !== 'peliculas' && mediaType !== 'series' && mediaType !== 'videojuegos') {
      return Response.json({ error: 'media_type inválido' }, { status: 400 });
    }

    const records = await pb.collection('watched').getFullList({
      filter: `user = "${userId}" && media_type = "${mediaType}"`,
    });

    // Set de géneros válidos del radar para este media_type
    const genresList = mediaType === 'peliculas' ? MOVIE_GENRES : mediaType === 'series' ? SERIES_GENRES : GAME_GENRES;
    const genreSet = new Set(genresList.map(g => g.name));

    // Seed: todos los géneros del set aparecen (value 0 si no hay datos),
    // para que los nuevos géneros siempre se vean en el radar.
    const counts: Record<string, { value: number; items: { movie_title: string; movie_year?: number | null; created: string; rating: number | null }[] }> = {};
    for (const g of genresList) counts[g.name] = { value: 0, items: [] };

    for (const rec of records) {
      const genres: unknown = (rec as Record<string, unknown>).genres;
      if (!Array.isArray(genres)) continue;
      for (const raw of genres) {
        if (typeof raw !== 'string' || !raw.trim()) continue;
        // Para videojuegos, gameToItem guarda nombres IGDB (inglés) cuando el
        // nested `name` viene presente; normalizamos al label español del set.
        const normalized = mediaType === 'videojuegos'
          ? (GAME_GENRE_IGDB_TO_LABEL[raw] ?? raw)
          : raw;
        const label = genreSet.has(normalized) ? normalized : 'Otro';
        const bucket = (counts[label] ??= { value: 0, items: [] });
        // mismo ítem puede sumar a varios ejes (multi-género), pero solo una vez por eje
        if (!bucket.items.some(i => i.movie_title === rec.movie_title)) {
          bucket.value += 1;
          bucket.items.push({
            movie_title: rec.movie_title,
            movie_year: rec.movie_year ?? null,
            created: rec.created,
            rating: rec.rating ?? null,
          });
        }
      }
    }

    let genres = Object.entries(counts).map(([label, g]) => ({
      label,
      value: g.value,
      items: g.items.sort((a, b) => new Date(b.created).getTime() - new Date(a.created).getTime()),
    }));
    // El bucket Otro solo se muestra si tiene datos
    genres = genres.filter(g => g.label !== 'Otro' || g.value > 0);
    genres.sort((a, b) => b.value - a.value);

    // Los géneros con 0 datos igual deben seguir el orden del set, no caer al fondo.
    // Refleja el orden del set: dentro conserva el orden de genresList.
    const rank = genresList.map(g => g.name);
    genres.sort((a, b) => {
      const av = a.value, bv = b.value;
      if (av === 0 && bv > 0) return 1;
      if (bv === 0 && av > 0) return -1;
      if (av > 0 && bv > 0) return bv - av;
      // ambos 0 (o Otro) → orden del set
      const ia = rank.indexOf(a.label), ib = rank.indexOf(b.label);
      if (a.label === 'Otro') return 1;
      if (b.label === 'Otro') return -1;
      return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
    });

    return Response.json({ genres });
  } catch (e) {
    console.error(e);
    return Response.json({ error: 'Error al calcular estadísticas' }, { status: 500 });
  }
}
