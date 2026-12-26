// app/api/lists/watched/rating/route.ts
// Calificación de un ítem visto (RF-15).
// PATCH: puntuar (o des-puntuar) un item ya visto.
//   { movie_id, media_type, rating }  — rating 0-10 (entero), null para borrar

import PocketBase from 'pocketbase';
import { NextRequest } from 'next/server';

const PB_URL = process.env.NEXT_PUBLIC_POCKETBASE_URL ?? 'http://127.0.0.1:8090';

// Mismo allowlist que app/api/lists/[type]/route.ts.
const ALLOWED_MEDIA_TYPES = ['peliculas', 'series', 'videojuegos', 'musica'];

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

export async function PATCH(request: NextRequest) {
  const session = await authPb(request);
  if (!session) return Response.json({ error: 'No autorizado' }, { status: 401 });
  const { pb, userId } = session;

  try {
    const body = await request.json();
    const { movie_id, media_type = 'peliculas', rating } = body;

    // Validar antes de interpolar en el filtro de PocketBase: un movie_id como
    // "0 || user != ''" ampliaba la búsqueda a los registros de otros usuarios
    // y después se actualizaba el rating de ese registro ajeno.
    const movieIdNum = Number(movie_id);
    if (movie_id === undefined || movie_id === null || !Number.isFinite(movieIdNum)) {
      return Response.json({ error: 'movie_id inválido' }, { status: 400 });
    }
    if (!ALLOWED_MEDIA_TYPES.includes(media_type)) {
      return Response.json({ error: 'media_type no válido' }, { status: 400 });
    }

    // Buscar el registro en watched del usuario
    const existing = await pb.collection('watched').getList(1, 1, {
      filter: `user = "${userId}" && movie_id = ${movieIdNum} && media_type = "${media_type}"`,
    });
    if (existing.totalItems === 0) {
      return Response.json({ error: 'Item no encontrado en watched' }, { status: 404 });
    }

    const record = existing.items[0];
    const data: Record<string, unknown> = {};

    if (rating === null || rating === undefined) {
      // Borrar puntuación
      data.rating = null;
      data.rated_at = null;
    } else {
      const val = Math.round(Number(rating));
      if (isNaN(val) || val < 0 || val > 10) {
        return Response.json({ error: 'Rating debe ser 0-10' }, { status: 400 });
      }
      data.rating = val;
      data.rated_at = new Date().toISOString();
    }

    const updated = await pb.collection('watched').update(record.id, data);
    return Response.json(updated);
  } catch (e) {
    console.error(e);
    return Response.json({ error: 'Error al puntuar' }, { status: 500 });
  }
}
