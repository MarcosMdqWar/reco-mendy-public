// app/api/lists/[type]/route.ts
// Wishlist, blocklist y watched (RF-13, RF-14, RF-15).
// Ruta genérica para wishlist y blocklist — funciona para peliculas y series.
// [type] = "wishlist" | "blocklist" | "watched"
// Next.js 15: params es una Promise → hay que hacer await antes de acceder a .type

import PocketBase from 'pocketbase';
import { NextRequest } from 'next/server';

const PB_URL = process.env.NEXT_PUBLIC_POCKETBASE_URL ?? 'http://127.0.0.1:8090';

// Colecciones permitidas: evita que un cliente apunte a cualquier colección de
// PocketBase (p. ej. `users`) a través del segmento [type] de la URL.
const ALLOWED_COLLECTIONS = ['wishlist', 'blocklist', 'watched'];
const ALLOWED_MEDIA_TYPES = ['peliculas', 'series', 'videojuegos'];

function isAllowedCollection(name: string): boolean {
  return ALLOWED_COLLECTIONS.includes(name);
}

function isAllowedMediaType(value: string | null): value is string {
  return value !== null && ALLOWED_MEDIA_TYPES.includes(value);
}

// movie_id debe ser un número finito. Evita interpolar valores crudos en el filtro de PocketBase.
function parseMovieId(value: string | null): number | null {
  if (value === null) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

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

// ── GET: obtener lista del usuario ────────────────────────────────
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ type: string }> }
) {
  const { type: collection } = await params; // await obligatorio en Next.js 15
  if (!isAllowedCollection(collection)) {
    return Response.json({ error: 'Colección no permitida' }, { status: 403 });
  }
  const session = await authPb(request);
  if (!session) return Response.json({ error: 'No autorizado' }, { status: 401 });
  const { pb, userId } = session;

  try {
    const mediaType = new URL(request.url).searchParams.get('media_type') ?? 'peliculas';
    if (!isAllowedMediaType(mediaType)) {
      return Response.json({ error: 'media_type no válido' }, { status: 400 });
    }
    const records = await pb.collection(collection).getFullList({
      filter: `user = "${userId}" && media_type = "${mediaType}"`,
      sort: '-created',
    });
    return Response.json(records);
  } catch (e) {
    console.error(e);
    return Response.json({ error: 'Error al obtener lista' }, { status: 500 });
  }
}

// ── POST: agregar ítem ────────────────────────────────────────────
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ type: string }> }
) {
  const { type: collection } = await params;
  if (!isAllowedCollection(collection)) {
    return Response.json({ error: 'Colección no permitida' }, { status: 403 });
  }
  const session = await authPb(request);
  if (!session) return Response.json({ error: 'No autorizado' }, { status: 401 });
  const { pb, userId } = session;

  try {
    const body = await request.json();
    const movie_id = parseMovieId(body?.movie_id ?? null);
    const media_type = isAllowedMediaType(body?.media_type ?? null) ? body.media_type : 'peliculas';
    if (!movie_id) return Response.json({ error: 'Falta movie_id' }, { status: 400 });

    // Evitar duplicados
    const existing = await pb.collection(collection).getList(1, 1, {
      filter: `user = "${userId}" && movie_id = ${movie_id} && media_type = "${media_type}"`,
    });
    if (existing.totalItems > 0) {
      return Response.json({ alreadyExists: true, record: existing.items[0] });
    }

    const record = await pb.collection(collection).create({
      user:           userId,
      movie_id,
      media_type,
      movie_title:    body.movie_title    ?? '',
      movie_poster:   body.movie_poster   ?? '',
      movie_year:     body.movie_year     ?? null,
      movie_overview: body.movie_overview ?? '',
      // genres: array de nombres de género (campo JSON en PocketBase).
      // Se guarda como array tal cual; si el campo fuera tipo "text" habría
      // que hacer JSON.stringify(array). Este proyecto lo crea como JSON.
      ...(Array.isArray(body.genres) ? { genres: body.genres } : {}),
      // Solo wishlist: contexto de la recomendación
      ...(collection === 'wishlist' ? {
        source_id:    body.source_id    ?? null,
        source_title: body.source_title ?? '',
        profile:      body.profile      ?? '',
        reason:       body.reason       ?? '',
      } : {}),
    });
    return Response.json(record, { status: 201 });
  } catch (e) {
    console.error(e);
    return Response.json({ error: 'Error al guardar' }, { status: 500 });
  }
}

// ── DELETE: eliminar ítem ─────────────────────────────────────────
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ type: string }> }
) {
  const { type: collection } = await params;
  if (!isAllowedCollection(collection)) {
    return Response.json({ error: 'Colección no permitida' }, { status: 403 });
  }
  const session = await authPb(request);
  if (!session) return Response.json({ error: 'No autorizado' }, { status: 401 });
  const { pb, userId } = session;

  try {
    const url       = new URL(request.url);
    const movie_id  = parseMovieId(url.searchParams.get('movie_id'));
    const mediaType = url.searchParams.get('media_type') ?? 'peliculas';
    if (!isAllowedMediaType(mediaType)) {
      return Response.json({ error: 'media_type no válido' }, { status: 400 });
    }
    if (!movie_id) return Response.json({ error: 'Falta movie_id' }, { status: 400 });

    const existing = await pb.collection(collection).getList(1, 1, {
      filter: `user = "${userId}" && movie_id = ${movie_id} && media_type = "${mediaType}"`,
    });
    if (existing.totalItems === 0) {
      return Response.json({ error: 'No encontrado' }, { status: 404 });
    }
    await pb.collection(collection).delete(existing.items[0].id);
    return Response.json({ deleted: true });
  } catch (e) {
    console.error(e);
    return Response.json({ error: 'Error al eliminar' }, { status: 500 });
  }
}
