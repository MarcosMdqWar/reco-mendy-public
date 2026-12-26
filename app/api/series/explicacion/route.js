// app/api/series/explicacion/route.js — explicación con IA local (RF-11, RF-12).
import { getAuthUser, hasExplanation } from '@/lib/api-auth';

export async function POST(request) {
  const user = await getAuthUser(request);
  if (!user || !hasExplanation(user.role)) {
    return Response.json({ error: 'No autorizado' }, { status: 401 });
  }

  const { title, base, genres, keywords, reason, overview, baseOverview } = await request.json();
  if (!title || !base) {
    return Response.json({ error: "Faltan parámetros" }, { status: 400 });
  }

  // Advertencias basadas en géneros Y keywords
  function getWarnings(genres, keywords, overview) {
    const warnings = [];
    const text     = (overview  || "").toLowerCase();
    const kws      = (keywords  || []).map(k => k.toLowerCase());
    const genreSet = new Set(genres || []);

    if (genreSet.has("Crime") || genreSet.has("Action") ||
        kws.some(k => ["violence", "fight", "war", "battle", "murder", "guns", "gun"].includes(k)))
      warnings.push("Violencia");
    if (text.includes("drug") || kws.some(k => ["drug", "drugs", "cocaine", "heroin"].includes(k)))
      warnings.push("Consumo de drogas");
    if (genreSet.has("Horror") || kws.some(k => ["gore", "slasher", "horror", "psychological", "trauma"].includes(k)))
      warnings.push("Contenido perturbador");
    if (genreSet.has("Romance") || kws.some(k => ["nudity", "sex", "erotic"].includes(k)))
      warnings.push("Contenido sexual");
    if (kws.some(k => ["alcohol", "drinking", "drunk"].includes(k)))
      warnings.push("Consumo de alcohol");

    return warnings.length === 0 ? "(Sin advertencias de contenido)" : `(${warnings.join(", ")})`;
  }

  const keywordsText = keywords?.length
    ? `Temas clave de la recomendada: ${keywords.join(", ")}.`
    : "";

  const prompt = `
    Generá una explicación impersonal sobre por qué ver la serie recomendada
    si alguien vio la serie base.
    
    Serie base: "${base}"
    Serie recomendada: "${title}"
    Motivo técnico: ${reason || "similitud general"} (no es obligatorio usarlo)
    Sinopsis de la recomendada: ${overview} (no es obligatorio usarlo)
    Sinopsis de la base: ${baseOverview} (no es obligatorio usarlo)
    ${keywordsText}
    Advertencias: ${getWarnings(genres || [], keywords || [], overview)}

    Formato de salida:
    - Explicación en 4 oraciones.
    - En una nueva línea: exactamente 3 emojis relacionados a la serie recomendada.
    - En una nueva línea: Entre paréntesis "()" las advertencias de contenido si las hay.

    Reglas OBLIGATORIAS:
    - NO usar primera persona ("yo", "nosotros").
    - NO dirigirse al usuario (no usar "te", "vos", "usted").
    - NO usar frases como "te recomiendo", "me encantaría", etc.
    - NO poner la explicación entre comillas ni separada en incisos, SOLO texto plano.
    - Escribir en tono informativo, como una ficha o análisis.
    - EXACTAMENTE 4 oraciones. En alguna oración mencionar una similitud con la serie base.
    - En español latino.
    - NO dar spoilers de la serie recomendada.
    - Advertencias de contenido: Usar exclusivamente frases cortas.
    
    No agregar nada más luego.
    `;

  try {
    const ollamaRes = await fetch("http://localhost:11434/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "phi3",
        prompt,
        stream: true,
        options: { temperature: 0.3, num_predict: 450 },
      }),
    });

    // Sin este chequeo, un 404 (modelo no descargado) o un 500 de Ollama
    // entraba igual al stream: se devolvía 200 con el cuerpo vacío.
    if (!ollamaRes.ok || !ollamaRes.body) {
      return Response.json({ error: "No se pudo conectar con Ollama" }, { status: 502 });
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const reader  = ollamaRes.body.getReader();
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
                if (json.response) controller.enqueue(encoder.encode(json.response));
                if (json.done) break;
              } catch { /* línea incompleta */ }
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
    return Response.json("No se pudo conectar con el servidor...");
  }
}
