// app/api/videojuegos/explicacion/route.js
// Explicación del videojuego recomendado con IA local (RF-11, RF-12).
// Stream text/plain de Ollama que explica por qué se recomendó un videojuego.
// Espejo de peliculas/explicacion adaptado a videojuegos ("jugar" en lugar de
// "mirar"). Recibe el videojuego recomendado + contexto y transmite la
// respuesta de phi3 token por token como text/plain.
import { getAuthUser, hasExplanation } from '@/lib/api-auth';

export async function POST(request) {
  const user = await getAuthUser(request);
  if (!user || !hasExplanation(user.role)) {
    return Response.json({ error: 'No autorizado' }, { status: 401 });
  }

  let body;
  try { body = await request.json(); }
  catch { return Response.json({ error: "JSON inválido" }, { status: 400 }); }

  const { title, base, genres, keywords, reason, overview, baseOverview } = body;
  if (!title || !base) {
    return Response.json({ error: "Faltan parámetros" }, { status: 400 });
  }

  // Advertencias de contenido basadas en los géneros Y palabras clave del videojuego.
  function getWarnings(genres, keywords, overview) {
    let warnings = [];
    const text = (overview || "").toLowerCase();
    const kws = (keywords || []).map(k => k.toLowerCase());
    const genreSet = new Set(genres || []);

    if (genreSet.has("Lucha") || genreSet.has("Shooter") ||
        kws.some(k => ["violence", "fight", "war", "battle", "murder", "guns", "gun"].includes(k))) {
      warnings.push("Violencia");
    }
    if (text.includes("drug") || kws.some(k => ["drug", "drugs", "cocaine", "heroin"].includes(k))) {
      warnings.push("Consumo de drogas");
    }
    if (kws.some(k => ["gore", "slasher", "horror", "psychological", "trauma"].includes(k))) {
      warnings.push("Contenido perturbador");
    }
    if (kws.some(k => ["nudity", "sex", "erotic"].includes(k))) {
      warnings.push("Contenido sexual");
    }
    if (kws.some(k => ["alcohol", "drinking", "drunk"].includes(k))) {
      warnings.push("Consumo de alcohol");
    }
    if (warnings.length === 0) {
      return "(Sin advertencias de contenido)";
    }
    return `(${warnings.join(", ")})`;
  }

  const keywordsText = keywords && keywords.length > 0
    ? `Temas clave del recomendado: ${keywords.join(", ")}.`
    : "";

  const prompt = `
        Generá una explicación impersonal sobre por qué jugar el videojuego
        recomendado si alguien jugó el videojuego base.
        
        Videojuego base: "${base}"
        Videojuego recomendado: "${title}"
        Motivo técnico: ${reason || "similitud general"} (no es obligatorio usarlo)
        Sinopsis del recomendado: ${overview} (no es obligatorio usarla)
        Sinopsis del base: ${baseOverview} (no es obligatorio usarla)
        ${keywordsText} (no es obligatorio usarlas)
        Advertencias: ${getWarnings(genres || [], keywords || [], overview)} (si tenés información de géneros, podés usarla para generar advertencias más específicas, 
        sino basate solo en la sinopsis y en estas advertencias generales)

        Formato de salida:
        - Explicación en 4 oraciones.
        - En una nueva línea: exactamente 3 emojis relacionados al videojuego recomendado.
        - En una nueva línea: Entre parentesis "()" las advertencias de contenido si las hay, por ejemplo: "(Advertencia de contenido: Consumo de drogas)", 
        "(Advertencia de contenido: Lenguaje vulgar)", "(Advertencia de contenido: Violencia grafica)", 
        entre otras opciones para advertir.

        Reglas OBLIGATORIAS:
        - NO usar primera persona ("yo", "nosotros").
        - NO dirigirse al usuario (no usar "te", "vos", "usted").
        - NO usar frases como "te recomiendo", "me encantaría", "juguemos", etc.
        - NO poner la explicacion entre comillas, separada en incisos, iniciada con "-" u otro formato, SOLO texto plano.
        - Escribir en tono informativo, como una ficha o análisis.
        - EXACTAMENTE 4 oraciones. En alguna oración describir una relevancia comparativa particular con el videojuego base.
        - En español latino.
        - NO dar spoilers del videojuego recomendado.
        - Advertencias de contenido: Usar exclusivamente frases cortas. NO redactar párrafos explicativos en la línea de advertencias.
        
        No agregar nada más luego, ni separar la explicación en incisos.
        `;

  try {
    const ollamaRes = await fetch("http://localhost:11434/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "phi3",
        prompt: prompt,
        stream: true,
        options: {
          temperature: 0.3,
          num_predict: 450,
        }
      }),
    });
    if (!ollamaRes.ok || !ollamaRes.body) {
      throw new Error(`Ollama status ${ollamaRes.status}`);
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const reader = ollamaRes.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() || "";

            for (const line of lines) {
              if (!line.trim()) continue;
              try {
                const json = JSON.parse(line);
                if (json.response) {
                  controller.enqueue(encoder.encode(json.response));
                }
                if (json.done) break;
              } catch {
                console.error("Error parseando línea JSON de Ollama:", line);
              }
            }
          }
          if (buffer.trim()) {
            try {
              const json = JSON.parse(buffer);
              if (json.response) controller.enqueue(encoder.encode(json.response));
            } catch { }
          }
        } finally {
          controller.close();
        }
      }
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-cache",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("Error conectando con Ollama:", error);
    return Response.json({ error: "No se pudo conectar con Ollama" }, { status: 500 });
  }
}