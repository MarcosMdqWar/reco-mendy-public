// app/api/gym/exercisedb/route.js
// Proxy de GIF de ExerciseDB (RF-10). Proxy perezoso del endpoint
// de un solo id `GET /exercises/exercise/{id}` bajo demanda — una solicitud upstream por
// ejercicio visto — cachea gifUrl en un Map a nivel de módulo durante la sesión y
// nunca expone la API key en el cliente. Espejo del patrón de rutas de videojuegos:
// validación de parámetros -> 400, try/catch -> 500, shape JSON {error}.
//
// Mapeo de estados: id faltante/inválido -> 400; key faltante o upstream no-ok
// (cubre el rate-limit 429) -> 503; fallo de red -> 500. gifUrl NO se
// persiste en el payload de la rutina — la caché del módulo cubre la
// sesión y evita URLs obsoletas.

const gifCache = new Map();

const ID_RE = /^[a-z0-9-]+$/i;

const UPSTREAM_BASE = "https://exercisedb.p.rapidapi.com/exercises/exercise/";
const RAPIDAPI_HOST = "exercisedb.p.rapidapi.com";

// EXERCISEDB_API_KEY admite varias keys separadas por "|" (ej: "k1|k2|k3").
// Se rotan round-robin por request para repartir el rate limit del plan free
// y, ante un 429, se reintenta con la siguiente key.
function getApiKeys() {
  return (process.env.EXERCISEDB_API_KEY ?? "")
    .split("|")
    .map((k) => k.trim())
    .filter(Boolean);
}

let keyCursor = 0;

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id || !ID_RE.test(id)) {
    return Response.json({ error: "Falta id de ejercicio válido" }, { status: 400 });
  }

  const cached = gifCache.get(id);
  if (cached) {
    return Response.json({ gifUrl: cached, fromCache: true });
  }

  const keys = getApiKeys();
  if (keys.length === 0) {
    console.error(`ExerciseDB: API key no configurada (id: ${id})`);
    return Response.json({ error: "ExerciseDB no configurado" }, { status: 503 });
  }

  // Rotación round-robin: cada request arranca con una key distinta y, ante 429,
  // recorre las restantes en orden antes de rendirse.
  const attempts = keys.length;
  for (let i = 0; i < attempts; i++) {
    const apiKey = keys[(keyCursor + i) % keys.length];
    keyCursor++;

    try {
      const res = await fetch(`${UPSTREAM_BASE}${id}`, {
        headers: {
          "X-RapidAPI-Key": apiKey,
          "X-RapidAPI-Host": RAPIDAPI_HOST,
        },
        signal: AbortSignal.timeout(5000),
      });
      if (res.status === 429 && i < attempts - 1) {
        // Rate limit: probar con la siguiente key antes de fallar.
        continue;
      }
      if (!res.ok) {
        // Cubre 4xx/5xx del upstream incluyendo el rate-limit 429 del plan gratuito.
        console.error(`ExerciseDB: upstream respondió ${res.status} (id: ${id})`);
        return Response.json(
          { error: "No se pudo obtener el GIF del ejercicio" },
          { status: 503 }
        );
      }
      const data = await res.json();
      const gifUrl = data?.gifUrl ?? null;
      if (!gifUrl) {
        console.error(`ExerciseDB: ejercicio sin gifUrl (id: ${id})`);
        return Response.json(
          { error: "El ejercicio no tiene GIF disponible" },
          { status: 503 }
        );
      }
      gifCache.set(id, gifUrl);
      return Response.json({ gifUrl, fromCache: false });
    } catch (error) {
      if (i < attempts - 1) {
        // Error transitorio de red: probar con la siguiente key.
        continue;
      }
      console.error("Error en gym/exercisedb:", error);
      return Response.json(
        { error: "Error al obtener el GIF del ejercicio" },
        { status: 500 }
      );
    }
  }

  // Todas las keys dieron 429.
  console.error(`ExerciseDB: todas las keys con rate limit (id: ${id})`);
  return Response.json(
    { error: "Rate limit de ExerciseDB, probá de nuevo en un momento" },
    { status: 503 }
  );
}