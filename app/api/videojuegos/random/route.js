//app/api/videojuegos/random/route.js
// Videojuegos aleatorios de IGDB (RF-5).
// Videojuegos aleatorios de IGDB. Espejo del contrato random de TMDb: devuelve un array
// JSON pequeño de objetos tipo GameItem, `{ error }` + status ante fallos. La lógica
// de selección aleatoria vive en lib/random-games.ts (mismo patrón que
// lib/random-movies.ts / lib/random-series.ts); esta ruta solo la llama y
// mapea los errores.

import { getRandomGames } from "@/lib/random-games";

export async function GET() {
  try {
    const games = await getRandomGames({ count: 2 });
    if (!games || games.length === 0) {
      return Response.json({ error: "No se encontraron videojuegos." }, { status: 404 });
    }
    return Response.json(games);
  } catch (error) {
// lib/igdb.ts lanza un mensaje claro cuando faltan IGDB_CLIENT_ID/SECRET —
// exponerlo como un 500 consistente en lugar de crashear.
    if (String(error?.message ?? "").includes("not configured")) {
      return Response.json({ error: "IGDB credentials not configured" }, { status: 500 });
    }
    console.error("Error en videojuegos/random:", error);
    return Response.json({ error: "Error al obtener videojuegos aleatorios" }, { status: 500 });
  }
}