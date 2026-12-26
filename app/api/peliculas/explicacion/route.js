// app/api/peliculas/explicacion/route.js — explicación con IA local (RF-11, RF-12).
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

    // Advertencias basadas en géneros Y keywords — más precisas que solo géneros
    function getWarnings(genres, keywords, overview) {
        let warnings = [];
        const text = (overview || "").toLowerCase();
        const kws = (keywords || []).map(k => k.toLowerCase());
        const genreSet = new Set(genres || []);

        if (genreSet.has("Crime") || genreSet.has("Action") ||
            kws.some(k => ["violence", "fight", "war", "battle", "murder", "guns", "gun"].includes(k))) {
            warnings.push("Violencia");
        }
        if (text.includes("drug") || kws.some(k => ["drug", "drugs", "cocaine", "heroin"].includes(k))) {
            warnings.push("Consumo de drogas");
        }
        if (genreSet.has("Horror") || kws.some(k => ["gore", "slasher", "horror", "psychological", "trauma"].includes(k))) {
            warnings.push("Contenido perturbador");
        }
        if (genreSet.has("Romance") || kws.some(k => ["nudity", "sex", "erotic"].includes(k))) {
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
        ? `Temas clave de la recomendada: ${keywords.join(", ")}.`
        : "";

    const prompt = `
        Generá una explicación impersonal sobre por qué mirar la pelicula
        recomendada si alguien vio la película base.
        
        Película base: "${base}"
        Película recomendada: "${title}"
        Motivo técnico: ${reason || "similitud general"} (no es obligatorio usarlo)
        Sinopsis de la recomendada: ${overview} (no es obligatorio usarlo)
        Sinopsis de la base: ${baseOverview} (no es obligatorio usarlo)
        ${keywordsText} (no es obligatorio usarlas)
        Advertencias: ${getWarnings(genres || [], keywords || [], overview)} (si tenés información de géneros, podés usarla para generar advertencias más específicas, 
        sino basate solo en la sinopsis y en estas advertencias generales)

        Formato de salida:
        - Explicación en 4 oraciones.
        - En una nueva línea: exactamente 3 emojis relacionados a la pelicula recomendada.
        - En una nueva línea: Entre parentesis "()" las advertencias de contenido si las hay, por ejemplo: "(Advertencia de contenido: Consumo de drogas)", 
        "(Advertencia de contenido: Lenguaje vulgar)", "(Advertencia de contenido: Desnudos)", "(Advertencia de contenido: Violencia grafica)", 
        entre otras opciones para advertir.

        Reglas OBLIGATORIAS:
        - NO usar primera persona ("yo", "nosotros").
        - NO dirigirse al usuario (no usar "te", "vos", "usted").
        - NO usar frases como "te recomiendo", "me encantaría", "miremos", etc.
        - NO poner la explicacion entre comillas, separada en incisos, iniciada con "-" o otro formato, SOLO texto plano.
        - Escribir en tono informativo, como una ficha o análisis.
        - EXACTAMENTE 4 oraciones. En alguna oración describir una relevancia comparativa particular con la pelicula base.
        - En español latino.
        - NO dar spoilers de la pelicula recomendada.
        - Advertencias de contenido: Usar exclusivamente frases cortas. NO redactar párrafos explicativos en la línea de advertencias.
        
        No agregar nada más luego, ni separar la explicación en incisos.
        `;

    try {
        const ollamaRes = await fetch("http://localhost:11434/api/generate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                model: "phi3", //probar otros modelos
                prompt: prompt,
                //num_threads: 6,
                stream: true, //respuesta completa de una vez
                options: {
                    temperature: 0.3, //0.2-0.5 para respuestas más coherentes, 0.6-0.8 para respuestas más creativas
                    num_predict: 450,

                }
            }),
        });
        // Sin este chequeo, un 404 (modelo no descargado) o un 500 de Ollama
        // entraba igual al stream: se devolvía 200 con el cuerpo vacío.
        if (!ollamaRes.ok || !ollamaRes.body) {
            return Response.json(
                { error: "No se pudo conectar con Ollama" },
                { status: 502 }
            );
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