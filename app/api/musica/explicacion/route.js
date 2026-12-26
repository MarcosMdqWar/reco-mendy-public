//app/api/musica/explicacion/route.js
import { getAuthUser, hasExplanation } from '@/lib/api-auth';

export async function POST(request) {
  const user = await getAuthUser(request);
  if (!user || !hasExplanation(user.role)) {
    return Response.json({ error: 'No autorizado' }, { status: 401 });
  }

  const { title, base, artist, baseArtist, album, reason, overview, baseOverview } =
    await request.json();
  if (!title || !base) {
    return Response.json({ error: "Faltan parámetros" }, { status: 400 });
  }

  const prompt = `
Generá una explicación impersonal sobre por qué escuchar la canción recomendada si alguien escuchó la canción base.

Canción base: "${base}" (${baseArtist || ""})
Canción recomendada: "${title}" (${artist || ""})
Álbum recomendado: ${album || ""}
Motivo técnico: ${reason || "similitud general"} (no es obligatorio usarlo)
Sinopsis de la recomendada: ${overview || ""} (no es obligatorio usarlo)
Sinopsis de la base: ${baseOverview || ""} (no es obligatorio usarlo)

Formato de salida:
- Explicación en 4 oraciones.
- En una nueva línea: exactamente 3 emojis relacionados a la canción recomendada.
- En una nueva línea: Entre parentesis "()" las advertencias de contenido si las hay, por ejemplo: "(Advertencia de contenido: Lenguaje explícito)", "(Advertencia de contenido: Temas adultos)", "(Sin advertencias de contenido)".

Reglas OBLIGATORIAS:
- NO usar primera persona ("yo", "nosotros").
- NO dirigirse al usuario (no usar "te", "vos", "usted").
- NO usar frases como "te recomiendo", "me encantaría", "escuchémos", etc.
- NO poner la explicación entre comillas, separada en incisos, iniciada con "-" o otro formato, SOLO texto plano.
- Escribir en tono informativo, como una ficha o análisis musical.
- EXACTAMENTE 4 oraciones. En alguna oración describir una relevancia comparativa particular con la canción base.
- En español latino.
- NO dar spoilers de la letra de la canción recomendada.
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
        },
      }),
    });

    if (!ollamaRes.ok || !ollamaRes.body) {
      return Response.json({ error: "No se pudo conectar con Ollama" }, { status: 502 });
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
