// app/api/series/por-prompt/route.js
// Búsqueda por prompt con RAG (RF-6, RF-8).
// Búsqueda por prompt (RAG on-the-fly) para series:
//   1. Embedding del prompt (nomic-embed-text)
//   2. Señales con phi3 → { genres, keywords, query }
//   3. Búsqueda en TMDb (search/tv + discover/tv por género)
//   4. Ranking semántico por similitud coseno
//   5. Emitir top 2 por SSE con el shape de series

import { getEmbedding, cosineSim } from "@/lib/embeddings";
import { getAuthUser } from '@/lib/api-auth';
import { SERIES_GENRES } from "@/lib/genres";

const EMBED_BATCH = 5;
const EMBED_DELAY_MS = 200;
const EMIT_DELAY_MS = 400;
const TOP_K = 2;

// ── Sanitización (anti prompt-injection) ──────────────────────────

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

// ── Señales con phi3 ──────────────────────────────────────────────

const SIGNAL_PROMPT = (prompt) => `Eres un extractor de señales para un buscador de series de TV.
Dado el pedido del usuario, respondé EXCLUSIVAMENTE con un JSON válido (sin texto adicional, sin markdown) con esta estructura exacta:
{"genres": ["nombres de géneros en español, ej: Western, Ciencia ficción"], "keywords": ["términos de búsqueda en inglés, ej: time travel, cowboy"], "query": "texto corto de búsqueda en inglés"}

Reglas:
- "genres": máximo 3, solo nombres de géneros conocidos.
- "keywords": máximo 4 términos cortos en inglés.
- "query": frase corta en inglés para buscar en TMDb.

Pedido del usuario: "${prompt}"`;

async function extractSignals(prompt) {
  const res = await fetch('http://localhost:11434/api/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'phi3',
      prompt: SIGNAL_PROMPT(prompt),
      stream: false,
      options: { temperature: 0.2, num_predict: 200 },
    }),
  });
  if (!res.ok) throw new Error(`Ollama status ${res.status}`);
  const data = await res.json();
  return data.response || '';
}

// ── Helpers de parseo ─────────────────────────────────────────────

function normalize(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

// phi3 a veces agrega texto antes/después del JSON → extraer el primer bloque {...}
function extractJson(raw) {
  if (!raw) return null;
  const text = String(raw).trim();
  try { return JSON.parse(text); } catch { /* seguir */ }
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try { return JSON.parse(text.slice(start, end + 1)); } catch { return null; }
}

function parseSignals(raw, fallbackPrompt) {
  const parsed = extractJson(raw);
  if (!parsed || typeof parsed !== 'object') {
    return { genres: [], keywords: [], query: fallbackPrompt };
  }
  return {
    genres: Array.isArray(parsed.genres)
      ? parsed.genres.filter(g => typeof g === 'string' && g.trim()).slice(0, 3)
      : [],
    keywords: Array.isArray(parsed.keywords)
      ? parsed.keywords.filter(k => typeof k === 'string' && k.trim()).slice(0, 4)
      : [],
    query: typeof parsed.query === 'string' && parsed.query.trim()
      ? parsed.query.trim().slice(0, 100)
      : null,
  };
}

// SERIES_GENRES usa "Sci-Fi & Fantasy" — mapear variantes que phi3 puede devolver
const GENRE_ALIASES = {
  'ciencia ficcion': 'sci-fi & fantasy',
  'ciencia-ficcion': 'sci-fi & fantasy',
  'ciencia ficción': 'sci-fi & fantasy',
  'sci fi': 'sci-fi & fantasy',
  'scifi': 'sci-fi & fantasy',
  'guerra': 'bélica',
};

function mapGenresToIds(names) {
  const ids = [];
  for (const name of names) {
    let target = normalize(name);
    let hit = SERIES_GENRES.find(g => normalize(g.name) === target);
    if (!hit && GENRE_ALIASES[target]) {
      target = normalize(GENRE_ALIASES[target]);
      hit = SERIES_GENRES.find(g => normalize(g.name) === target);
    }
    if (hit && !ids.includes(hit.id)) ids.push(hit.id);
  }
  return ids;
}

// ── Route Handler ─────────────────────────────────────────────────

export async function POST(request) {
  const user = await getAuthUser(request);
  if (!user) {
    return Response.json({ error: 'No autorizado' }, { status: 401 });
  }

  const blocked = new Set(
    (request.headers.get('X-Blocked-Ids') ?? '')
      .split(',').filter(Boolean).map(Number)
  );

  let body;
  try { body = await request.json(); }
  catch { return Response.json({ error: 'JSON inválido' }, { status: 400 }); }

  const rawPrompt = body?.prompt;
  if (typeof rawPrompt !== 'string' || !rawPrompt.trim()) {
    return Response.json({ error: 'Falta el prompt' }, { status: 400 });
  }
  if (rawPrompt.trim().length < 5) {
    return Response.json({ error: 'El prompt es demasiado corto' }, { status: 400 });
  }

  const prompt = sanitizePrompt(rawPrompt);
  const apiKey = process.env.TMDB_API_KEY;
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const emit = (data) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
      };
      const sleep = (ms) => new Promise(r => setTimeout(r, ms));

      try {
        // 1. Embedding del prompt
        const promptVector = await getEmbedding(prompt);
        if (!promptVector || promptVector.length === 0) {
          emit({ error: 'No se pudo procesar el prompt' });
          return;
        }

        // 2. Señales con phi3 — fallback a query = prompt si no parsea
        let signals;
        try {
          signals = parseSignals(await extractSignals(prompt), prompt);
        } catch {
          signals = { genres: [], keywords: [], query: prompt };
        }

        // 3. Búsqueda en TMDb (search/tv + discover/tv por género)
        const candidates = [];
        const seen = new Set();
        const addCandidates = (items) => {
          for (const m of items) {
            if (blocked.has(m.id) || seen.has(m.id)) continue;
            seen.add(m.id);
            candidates.push(m);
          }
        };

        if (signals.query || signals.keywords.length > 0) {
          const q = signals.query || signals.keywords.join(' ');
          const res = await fetch(
            `https://api.themoviedb.org/3/search/tv?api_key=${apiKey}` +
            `&query=${encodeURIComponent(q)}&language=es-MX&page=1`
          );
          const data = await res.json().catch(() => ({ results: [] }));
          addCandidates((data.results || []).slice(0, 10));
        }

        const genreIds = mapGenresToIds(signals.genres);
        if (genreIds.length > 0) {
          const SORT_OPTIONS = ['vote_average.desc', 'popularity.desc', 'vote_count.desc'];
          const randomSort = SORT_OPTIONS[Math.floor(Math.random() * SORT_OPTIONS.length)];
          const PAGES = 2;
          const pool = Array.from({ length: 5 }, (_, i) => i + 1)
            .sort(() => Math.random() - 0.5)
            .slice(0, PAGES);
          const pages = await Promise.all(
            pool.map(page =>
              fetch(
                `https://api.themoviedb.org/3/discover/tv?api_key=${apiKey}` +
                `&with_genres=${genreIds.join('|')}&sort_by=${randomSort}` +
                `&vote_count.gte=300&with_runtime.gte=60&page=${page}`
              ).then(r => r.json()).catch(() => ({ results: [] }))
            )
          );
          addCandidates(pages.flatMap(p => p.results || []));
        }

        if (candidates.length === 0) {
          emit({ error: 'No se encontraron coincidencias para el prompt' });
          return;
        }

        // 4. Ranking semántico — embeddings en batches (duplicados usan caché)
        const makeEmbeddingText = (m) =>
          [m.original_name, m.name, m.overview].filter(Boolean).join('. ');
        const ranked = [];
        for (let i = 0; i < candidates.length; i += EMBED_BATCH) {
          const batch = candidates.slice(i, i + EMBED_BATCH);
          const results = await Promise.all(
            batch.map(async (m) => {
              const vector = await getEmbedding(makeEmbeddingText(m));
              return { item: m, sim: vector ? cosineSim(promptVector, vector) : 0 };
            })
          );
          ranked.push(...results);
          if (i + EMBED_BATCH < candidates.length) await sleep(EMBED_DELAY_MS);
        }
        ranked.sort((a, b) => b.sim - a.sim);
        const top = ranked.slice(0, TOP_K);

        // 5. Detalle + emit top 2
        for (let i = 0; i < top.length; i++) {
          const { item: m, sim } = top[i];
          try {
            const [detailRes, creditsRes, keyRes] = await Promise.all([
              fetch(`https://api.themoviedb.org/3/tv/${m.id}?api_key=${apiKey}&language=es-MX`),
              fetch(`https://api.themoviedb.org/3/tv/${m.id}/credits?api_key=${apiKey}`),
              fetch(`https://api.themoviedb.org/3/tv/${m.id}/keywords?api_key=${apiKey}`),
            ]);
            const detail = await detailRes.json();
            const credits = await creditsRes.json();
            const keyData = await keyRes.json();

            const creators = detail.created_by?.map(c => c.name) ?? [];
            const networks = detail.networks?.map(n => n.name) ?? [];
            const cast = credits.cast?.slice(0, 4).map(a => a.name) ?? [];
            // keywords de series vienen en "results", no "keywords"
            const keywords = keyData.results?.slice(0, 10).map(k => k.name) ?? [];
            const genres = detail.genres?.map(g => g.name) ?? [];
            const episodeRuntime = detail.episode_run_time?.[0];
            const runtime = episodeRuntime ? `${episodeRuntime}min/ep` : null;

            emit({
              id: m.id,
              title: detail.name || m.name,
              year: detail.first_air_date
                ? new Date(detail.first_air_date).getFullYear() : null,
              poster: m.poster_path ? `https://image.tmdb.org/t/p/w500${m.poster_path}` : null,
              overview: detail.overview || null,
              genres,
              runtime,
              creators,
              networks,
              cast,
              keywords,
              popularity: Math.round(m.popularity),
              vote_average: m.vote_average?.toFixed(1),
              score: Math.round(sim * 100) / 100,
              profile: 'prompt',
              reason: 'Coincide con tu descripción',
            });

            if (i < top.length - 1) await sleep(EMIT_DELAY_MS);
          } catch { /* candidato inaccesible, saltar */ }
        }

      } catch (error) {
        console.error('Error en por-prompt:', error);
        emit({ error: 'Error al procesar el prompt' });
      } finally {
        controller.close();
      }
    }
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    },
  });
}