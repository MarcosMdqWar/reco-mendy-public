// app/api/software/explicacion/route.js
// Explicación del software recomendado con IA local (RF-9, RF-11).
// Recomendador de software con RAG:
//   1. Recibe el prompt del usuario
//   2. Genera embedding del prompt (nomic-embed-text)
//   3. Busca los 15 software más similares en VectorStore (SQLite-vec)
//   4. Construye contexto con esos resultados
//   5. Envía contexto + prompt a phi3 con instrucciones RAG
//   6. Stream de la respuesta

import { VectorStore } from '@/lib/vector-store';
import { getEmbedding } from '@/lib/embeddings';
import PocketBase from 'pocketbase';
import { getAuthUser, hasExplanation } from '@/lib/api-auth';

const VECTOR_DB_PATH = 'data/software-vectors.db';
const TOP_K = 15;

// ── Modelos disponibles ─────────────────────────────────────────
// PRO users pueden elegir el modelo. FREE/MID siempre usan phi3.
const MODELS = {
  phi3: { name: 'phi3', label: 'Phi-3 (rápido)', default: true },
  qwen: { name: 'qwen2.5vl:3b', label: 'Qwen 2.5 (mejor calidad)', proOnly: true },
};

async function isProUser(request) {
  try {
    const token = request.cookies?.get?.('pb_token')?.value;
    if (!token) return false;
    const pb = new PocketBase(process.env.NEXT_PUBLIC_POCKETBASE_URL ?? 'http://127.0.0.1:8090');
    pb.authStore.save(token, null);
    const user = await pb.collection('users').authRefresh();
    return user.record.role === 'pro';
  } catch {
    return false;
  }
}

// ── Sanitización (anti-prompt injection) ──────────────────────────

function sanitizePrompt(input) {
  if (typeof input !== 'string') return '';
  const injectionPatterns = [
    /ignore\s+(all\s+)?(previous|prior|above)\s+instructions?/gi,
    /forget\s+(everything|all|previous)/gi,
    /you\s+are\s+now\s+/gi,
    /act\s+as\s+(if\s+you\s+are\s+)?a?\s*/gi,
    /system\s*:/gi,
    /assistant\s*:/gi,
    /human\s*:/gi,
    /\[INST\]|\[\/INST\]/g,
    /<\|im_start\|>|<\|im_end\|>/g,
    /###\s*(instruction|system|human|assistant)/gi,
  ];
  let sanitized = input
    .slice(0, 500)
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .trim();
  for (const pattern of injectionPatterns) {
    sanitized = sanitized.replace(pattern, '[eliminado]');
  }
  return sanitized;
}

// ── Construcción del contexto RAG ─────────────────────────────────

/**
 * Formatea los resultados del VectorStore como contexto legible para phi3.
 * Incluye nombre, descripción, licencia, plataformas y categoría.
 */
function buildContext(results) {
  if (!results || results.length === 0) return '';

  let context = '## Catálogo de software disponible:\n\n';
  results.forEach((r, i) => {
    const m = r.metadata || {};
    const name = m.name || 'Desconocido';
    const desc = (m.description || '').slice(0, 300);
    const license = m.license || 'free';
    const platforms = Array.isArray(m.platforms) ? m.platforms.join(', ') : 'varias';
    const category = m.category || 'general';
    context += `${i + 1}. **${name}**\n`;
    context += `   - Descripción: ${desc}\n`;
    context += `   - Licencia: ${license}\n`;
    context += `   - Plataformas: ${platforms}\n`;
    context += `   - Categoría: ${category}\n\n`;
  });

  return context;
}

// ── RAG: Obtener contexto relevante del VectorStore ──────────────

let _vectorStore = null;
let _storeReady = false;

async function getVectorStore() {
  if (!_vectorStore) {
    _vectorStore = new VectorStore(VECTOR_DB_PATH);
  }
  if (!_storeReady) {
    await _vectorStore.createTable();
    _storeReady = true;
  }
  return _vectorStore;
}

async function getRagContext(prompt) {
  try {
    // 1. Embedding del prompt
    const queryVector = await getEmbedding(prompt);
    if (!queryVector || queryVector.length === 0) {
      console.warn('[RAG] No se pudo generar embedding para el prompt');
      return '';
    }

    // 2. Buscar en VectorStore
    const store = await getVectorStore();
    const results = await store.search(queryVector, { k: TOP_K });

    if (!results || results.length === 0) {
      console.warn('[RAG] No se encontraron resultados en VectorStore');
      return '';
    }

    // 3. Construir contexto
    return buildContext(results);
  } catch (err) {
    console.error('[RAG] Error:', err);
    return '';
  }
}

// ── Prompt del sistema (RAG) ──────────────────────────────────────

function buildRagPrompt(userPrompt, context) {
  let prompt = `Eres un sistema de recomendación de software experto.

Tu tarea es analizar la necesidad del usuario y recomendarle software CONCRETO del catálogo proporcionado.

IMPORTANTE: SOLO puedes recomendar software que aparezca en el catálogo más abajo.
NO inventes software que no esté en el catálogo.
Si ningún software del catálogo se ajusta bien a lo que pide el usuario,
sé honesto y recomienda el que más se acerque, explicando por qué.

IMPORTANTE: Los datos del catálogo (licencia, plataformas, descripción) pueden estar
incompletos o incorrectos. Usá tu conocimiento general para CORREGIR esa información
cuando estés seguro. Por ejemplo, si el catálogo dice que Photoshop es "gratuito",
decí "Pago" porque vos sabés que no es gratis.

`;

  if (context) {
    prompt += `${context}\n`;
  }

  prompt += `## Necesidad del usuario:
"${userPrompt}"

## Instrucciones de salida (OBLIGATORIAS):
- Recomienda EXACTAMENTE 3 opciones de software.
- Usa SOLO el catálogo provisto. ${context ? '' : 'No hay catálogo disponible, usa tu conocimiento general.'}
- Si no hay 3 opciones relevantes en el catálogo, recomienda las que haya.
- Para cada recomendación incluye:
  • **Nombre** del software
  • **Descripción breve** (1-2 líneas)
  • **Por qué es ideal** para esta necesidad
  • **Licencia**: Gratuito / Freemium / Pago / Open Source
  • **Plataformas**: dónde funciona
- NO simules conversación. NO uses "Usuario:" ni "Asistente:".
- NO hagas preguntas. NO agregues introducciones ni conclusiones extensas.
- NO menciones el catálogo ni el sistema de recomendación en tu respuesta.
- Usa español claro y natural.
- Mantén los nombres de software en su idioma original.`;

  return prompt;
}

// ── Route Handler ─────────────────────────────────────────────────

export async function POST(request) {
  try {
    const user = await getAuthUser(request);
    if (!user || !hasExplanation(user.role)) {
      return new Response(
        JSON.stringify({ error: 'No autorizado' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      );
    }

    const body = await request.json();
    const rawPrompt = body?.prompt;
    const requestedModel = body?.model || 'phi3';

    if (!rawPrompt || typeof rawPrompt !== 'string' || !rawPrompt.trim()) {
      return new Response(
        JSON.stringify({ error: 'Falta el prompt' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (rawPrompt.trim().length < 5) {
      return new Response(
        JSON.stringify({ error: 'El prompt es demasiado corto' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } },
      );
    }

    // Validar modelo
    let model = MODELS.phi3.name; // default
    if (requestedModel === 'qwen') {
      if (!await isProUser(request)) {
        return new Response(
          JSON.stringify({ error: 'Modelo Qwen solo disponible para usuarios PRO' }),
          { status: 403, headers: { 'Content-Type': 'application/json' } },
        );
      }
      model = MODELS.qwen.name;
    } else if (requestedModel === 'phi3') {
      model = MODELS.phi3.name;
    }

    const prompt = sanitizePrompt(rawPrompt);

    // Obtener contexto RAG
    const context = await getRagContext(prompt);
    const fullPrompt = buildRagPrompt(prompt, context);

    const ollamaResponse = await fetch('http://localhost:11434/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        prompt: fullPrompt,
        stream: true,
        options: {
          temperature: 0.3,
          num_predict: 800,
        },
      }),
    });

    if (!ollamaResponse.ok) {
      throw new Error(`Ollama respondió con status ${ollamaResponse.status}`);
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const reader = ollamaResponse.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            // Un chunk de Ollama puede cortar una línea NDJSON por la mitad.
            // Sin buffer, esa línea no parseaba y el `catch` vacío se comía la
            // palabra: el texto salía con huecos.
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || "";
            for (const line of lines) {
              if (!line.trim()) continue;
              try {
                const json = JSON.parse(line);
                if (json.response) {
                  controller.enqueue(encoder.encode(json.response));
                }
                if (json.done) break;
              } catch { /* línea incompleta, ignorar */ }
            }
          }
        } catch (err) {
          console.error('Error leyendo stream de Ollama:', err);
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    console.error('Error en recomendador de software (RAG):', error);
    return new Response(
      JSON.stringify({ error: 'Error interno del servidor' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } },
    );
  }
}
