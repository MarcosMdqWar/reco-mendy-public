//app/api/videojuegos/detalles/route.js
// Detalles de videojuegos en IGDB. Espejo del contrato detalles de TMDb: 400 si falta
// el id, 404 si el videojuego es desconocido o bloqueado, caché en memoria con Map y TTL
// de 1h, respeta el header X-Blocked-Ids. Una cover ausente hace que no haya `poster`
// (el cliente renderiza su placeholder) y los enlaces externos ausentes se omiten de
// `links` — el cliente los oculta. La fuente de datos es IGDB (POST Apicalypse vía lib/igdb.ts).

import { igdbQuery, buildApicalypse, gameToItem } from "@/lib/igdb";

const cache = new Map();
const TTL = 60 * 60 * 1000; // 1h — same as peliculas/series detalles

// Mismo conjunto de campos que buscar: es el contrato GameItem completo en una sola consulta.
const FIELDS = [
  "name",
  "summary",
  "first_release_date",
  "cover.image_id",
  "genres.name",
  "platforms.name",
  "involved_companies.company.name",
  "involved_companies.developer",
  "involved_companies.publisher",
  "external_games.uid",
  "external_games.category",
  "keywords.name",
  "videos.video_id",
  "screenshots.image_id",
];

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const gameId = searchParams.get("id");
  if (!gameId || !/^\d+$/.test(gameId)) {
    return Response.json({ error: "Falta id de videojuego" }, { status: 400 });
  }

// Nunca devolver detalles de un videojuego que el usuario bloqueó (defensa en profundidad:
// el cliente ya excluye los ids bloqueados antes de solicitar).
  const blocked = new Set(
    (request.headers.get("X-Blocked-Ids") ?? "")
      .split(",")
      .filter(Boolean)
      .map(Number)
  );
  if (blocked.has(Number(gameId))) {
    return Response.json({ error: "No se encontró el videojuego." }, { status: 404 });
  }

  const cacheKey = `game:${gameId}`;
  const cached = cache.get(cacheKey);
  if (cached && Date.now() < cached.exp) return Response.json(cached.data);

  try {
    const games = await igdbQuery(
      "games",
      buildApicalypse({ fields: FIELDS, where: `id = ${gameId}`, limit: 1 })
    );
    if (!games || games.length === 0) {
      return Response.json({ error: "No se encontró el videojuego." }, { status: 404 });
    }

    const result = gameToItem(games[0]);
    cache.set(cacheKey, { data: result, exp: Date.now() + TTL });
    return Response.json(result);
  } catch (error) {
// lib/igdb.ts lanza un mensaje claro cuando faltan IGDB_CLIENT_ID/SECRET —
// exponerlo como un 500 consistente en lugar de crashear.
    if (String(error?.message ?? "").includes("not configured")) {
      return Response.json({ error: "IGDB credentials not configured" }, { status: 500 });
    }
    console.error("Error en videojuegos/detalles:", error);
    return Response.json({ error: "Error al obtener detalles del videojuego" }, { status: 500 });
  }
}