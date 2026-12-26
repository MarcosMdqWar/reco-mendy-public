//app/api/videojuegos/buscar/route.js
// Búsqueda por texto de videojuegos en IGDB (RF-4).
// Búsqueda de videojuegos en IGDB. Espejo del contrato buscar de TMDb: 400 si falta
// la consulta, 404 cuando nada coincide, respeta el header X-Block-Search, array JSON
// de objetos tipo GameItem en caso de éxito. La fuente de datos es IGDB (POST Apicalypse
// vía lib/igdb.ts) en lugar de TMDb — el contrato de respuesta no cambia.

import { igdbQuery, buildApicalypse, gameToItem } from "@/lib/igdb";

// Un único conjunto de campos Apicalypse que cubre todos los campos de GameItem. La
// cláusula `search` ya devuelve registros completos, así que no hace falta un pase de
// enriquecimiento por resultado (a diferencia de TMDb, donde los resultados son resumidos).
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
  "rating_count",
  "version_parent",
];

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get("game");
  if (!query) return Response.json({ error: "Falta el parámetro game" }, { status: 400 });

  try {
    const games = await igdbQuery(
      "games",
      buildApicalypse({ fields: FIELDS, search: query, limit: 10 })
    );
    if (!games || games.length === 0) {
      return Response.json({ error: "No se encontró el videojuego." }, { status: 404 });
    }

// (A) IGDB ordena `search` con su propio algoritmo de relevancia por nombre, que puede
// ocultar el lanzamiento canónico (ej: el original de 2001 con 1199 votos).
// En su lugar, ordenar por popularidad real (rating_count desc).
// (C) Descartar ediciones derivadas (Deluxe/GOTY/remasters marcadas vía
// version_parent) para que aparezca el videojuego canónico en vez de la variante.
    const canonical = games
      .filter(g => !g.version_parent)
      .sort((a, b) => (b.rating_count ?? 0) - (a.rating_count ?? 0));

    // Filtrar de los resultados de búsqueda los videojuegos que el usuario bloqueó (mismo header que TMDb).
    const searchBlockIds = new Set(
      (request.headers.get("X-Block-Search") ?? "")
        .split(",")
        .filter(Boolean)
        .map(Number)
    );
    const filtered = searchBlockIds.size > 0
      ? canonical.filter(g => !searchBlockIds.has(g.id))
      : canonical;
    if (filtered.length === 0) {
      return Response.json({ error: "No se encontró el videojuego." }, { status: 404 });
    }

    return Response.json(filtered.slice(0, 3).map(gameToItem));
  } catch (error) {
// lib/igdb.ts lanza un mensaje claro cuando faltan IGDB_CLIENT_ID/SECRET —
// exponerlo como un 500 consistente en lugar de crashear.
    if (String(error?.message ?? "").includes("not configured")) {
      return Response.json({ error: "IGDB credentials not configured" }, { status: 500 });
    }
    console.error("Error en videojuegos/buscar:", error);
    return Response.json({ error: "Error al buscar videojuegos" }, { status: 500 });
  }
}