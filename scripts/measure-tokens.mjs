#!/usr/bin/env node
// scripts/measure-tokens.mjs
// Measures token consumption per user query type against a live local Ollama,
// then projects costs for a self-hosted setup vs. reference cloud providers.
//
// Usage:
//   node scripts/measure-tokens.mjs                 # phi3 only (default)
//   node scripts/measure-tokens.mjs --with-qwen     # also measure qwen2.5vl:3b
//   OLLAMA_URL=http://host:11434 node scripts/measure-tokens.mjs
//
// Token truth comes from Ollama: `prompt_eval_count` (input) and `eval_count`
// (generated output). Embeddings use /api/embed which reports `prompt_eval_count`.
//
// NOTE: the prompt templates below mirror the app routes. If a route changes a
// template or num_predict, update the matching SAMPLE here so numbers stay honest.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const OLLAMA = process.env.OLLAMA_URL || 'http://localhost:11434';
const WITH_QWEN = process.argv.includes('--with-qwen');
const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = resolve(__dirname, '..', '.tmp', 'token-audit');

// ── Representative inputs (kept close to real usage) ────────────────────────
const MOVIE = {
  base: 'Inception',
  title: 'Interstellar',
  reason: 'Comparten el mismo director y una estructura narrativa no lineal.',
  overview:
    'Un grupo de exploradores usa un agujero de gusano para superar las limitaciones ' +
    'del viaje espacial humano y recorrer distancias interestelares en busca de un nuevo ' +
    'hogar para la humanidad, mientras un padre intenta regresar con su hija.',
  baseOverview:
    'Un ladrón experto en el arte de la apropiación indebida de secretos corporativos ' +
    'recibe la tarea inversa: implantar una idea en la mente de un objetivo.',
  genres: ['Ciencia ficción', 'Drama', 'Aventura'],
  keywords: ['wormhole', 'space travel', 'time dilation', 'black hole'],
  userPrompt: 'películas de ciencia ficción con viajes en el tiempo y giros argumentales',
  softwarePrompt: 'Necesito un editor de video gratis para Windows que no pese demasiado',
};

const SIGNAL_PROMPT = (prompt) => `Eres un extractor de señales para un buscador de películas.
Dado el pedido del usuario, respondé EXCLUSIVAMENTE con un JSON válido (sin texto adicional, sin markdown) con esta estructura exacta:
{"genres": ["nombres de géneros en español, ej: Western, Ciencia ficción"], "keywords": ["términos de búsqueda en inglés, ej: time travel, cowboy"], "query": "texto corto de búsqueda en inglés"}

Reglas:
- "genres": máximo 3, solo nombres de géneros conocidos.
- "keywords": máximo 4 términos cortos en inglés.
- "query": frase corta en inglés para buscar en TMDb.

Pedido del usuario: "${prompt}"`;

const EXPLICACION_PROMPT = () => `
    Generá una explicación impersonal sobre por qué ver la serie recomendada
    si alguien vio la serie base.

    Serie base: "${MOVIE.base}"
    Serie recomendada: "${MOVIE.title}"
    Motivo técnico: ${MOVIE.reason} (no es obligatorio usarlo)
    Sinopsis de la recomendada: ${MOVIE.overview} (no es obligatorio usarlo)
    Sinopsis de la base: ${MOVIE.baseOverview} (no es obligatorio usarlo)
    Temas clave de la recomendada: ${MOVIE.keywords.join(', ')}.

    Advertencias: (Sin advertencias de contenido)

    Formato de salida:
    - Explicación en 4 oraciones.
    - En una nueva línea: exactamente 3 emojis relacionados a la serie recomendada.

    Reglas OBLIGATORIAS:
    - NO usar primera persona ("yo", "nosotros").
    - NO dirigirse al usuario (no usar "te", "vos", "usted").
    - Escribir en tono informativo, como una ficha o análisis.
    - EXACTAMENTE 4 oraciones. En alguna oración mencionar una similitud con la serie base.
    - En español latino.
    - NO dar spoilers de la serie recomendada.

    No agregar nada más luego.
    `;

// 15 docs as buildContext() produces them (name + ~300-char desc + license + platforms + category)
const RAG_DOCS = Array.from({ length: 15 }, (_, i) =>
  `${i + 1}. **Software ${i + 1}**\n` +
  `   - Descripción: ${'Herramienta de edición y producción con soporte multiplataforma, exportación en varios formatos y flujo de trabajo no lineal. '.repeat(2).slice(0, 300)}\n` +
  `   - Licencia: ${i % 2 ? 'open-source' : 'freemium'}\n` +
  `   - Plataformas: Windows, macOS, Linux\n` +
  `   - Categoría: edición de video\n`
).join('\n');

const buildRagPrompt = (userPrompt) => `Eres un sistema de recomendación de software experto.

Tu tarea es analizar la necesidad del usuario y recomendarle software CONCRETO del catálogo proporcionado.

IMPORTANTE: SOLO puedes recomendar software que aparezca en el catálogo más abajo.
NO inventes software que no esté en el catálogo.

## Catálogo de software disponible:

${RAG_DOCS}
## Necesidad del usuario:
"${userPrompt}"

## Instrucciones de salida (OBLIGATORIAS):
- Recomienda EXACTAMENTE 3 opciones de software.
- Para cada recomendación incluye nombre, descripción breve, por qué es ideal, licencia y plataformas.
- Usa español claro y natural.`;

// ── Ollama helpers ──────────────────────────────────────────────────────────
async function generate(model, prompt, numPredict, temperature = 0.3, attempt = 1) {
  const res = await fetch(`${OLLAMA}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      prompt,
      stream: false,
      keep_alive: '10m',
      options: { temperature, num_predict: numPredict },
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    if (attempt < 4) {
      console.warn(`  generate(${model}) HTTP ${res.status} — retry ${attempt}/3 in 3s: ${body.slice(0, 200)}`);
      await new Promise((r) => setTimeout(r, 3000));
      return generate(model, prompt, numPredict, temperature, attempt + 1);
    }
    throw new Error(`generate(${model}) HTTP ${res.status} after ${attempt} attempts: ${body.slice(0, 300)}`);
  }
  const d = await res.json();
  return {
    input: d.prompt_eval_count ?? 0,
    output: d.eval_count ?? 0,
    doneReason: d.done_reason,
    ms: Math.round((d.total_duration ?? 0) / 1e6),
  };
}

async function embedOne(text, model = 'nomic-embed-text', attempt = 1) {
  const res = await fetch(`${OLLAMA}/api/embed`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, input: [text], keep_alive: '10m' }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    if (attempt < 4) {
      console.warn(`  embed HTTP ${res.status} — retry ${attempt}/3 in 3s: ${body.slice(0, 200)}`);
      await new Promise((r) => setTimeout(r, 3000));
      return embedOne(text, model, attempt + 1);
    }
    throw new Error(`embed HTTP ${res.status} after ${attempt} attempts: ${body.slice(0, 300)}`);
  }
  const d = await res.json();
  return { input: d.prompt_eval_count ?? 0, dims: d.embeddings?.[0]?.length ?? 0 };
}

const now = () => new Date().toISOString();

// ── Measure ─────────────────────────────────────────────────────────────────
async function main() {
  const results = { measuredAt: now(), ollama: OLLAMA, generate: {}, embeddings: {}, models: {} };

  // Sanity check + model list.
  const tags = await fetch(`${OLLAMA}/api/tags`).then(r => r.json());
  results.models.available = tags.models?.map(m => m.name) ?? [];

  console.log('Midiendo embeddings (nomic-embed-text)...');
  results.embeddings.promptUser = await embedOne(MOVIE.userPrompt);
  results.embeddings.baseOverview = await embedOne(
    `${MOVIE.baseOverview} | géneros: ${MOVIE.genres.join(', ')} | keywords: ${MOVIE.keywords.join(', ')}`
  );
  results.embeddings.candidateOverview = await embedOne(
    `${MOVIE.overview} | géneros: ${MOVIE.genres.join(', ')} | keywords: ${MOVIE.keywords.join(', ')}`
  );

  console.log('Midiendo generación (phi3)...');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await sleep(1500);
  results.generate.porPromptSignals = await generate('phi3', SIGNAL_PROMPT(MOVIE.userPrompt), 200, 0.2);
  await sleep(1500);
  results.generate.explicacion = await generate('phi3', EXPLICACION_PROMPT(), 450, 0.3);
  await sleep(1500);
  results.generate.softwareRag = await generate('phi3', buildRagPrompt(MOVIE.softwarePrompt), 800, 0.3);

  if (WITH_QWEN) {
    console.log('Midiendo generación (qwen2.5vl:3b)...');
    try {
      results.generate.softwareRagQwen = await generate('qwen2.5vl:3b', buildRagPrompt(MOVIE.softwarePrompt), 800, 0.3);
    } catch (e) {
      results.generate.softwareRagQwen = { error: String(e.message) };
    }
  }

  // ── Cost model (USD per 1M tokens) ───────────────────────────────────────
  // Self-hosted: marginal token cost is ~0; real cost is hardware + electricity.
  // Cloud: LLM in/out price PLUS a separate embedding price (DeepSeek/Groq/
  // Anthropic do not serve embeddings; a dedicated embedding model is required,
  // or keep embeddings on local Ollama for free).
  // Prices VERIFIED 2026-11-07 against official pricing pages.
  //   DeepSeek: api-docs.deepseek.com/quick_start/pricing (peak = 01:00-04:00 and
  //             06:00-10:00 UTC, weekdays; off-peak is half).
  //   Groq:     llama-3.1-8b retired 2026-08-16; gpt-oss-20b is the replacement.
  //   OpenAI:   gpt-4o-mini still listed; gpt-5-mini is $0.25/$2.00.
  //   Anthropic: Claude Haiku 4.5 = $1.00/$5.00.
  const EMBED_PRICE_PER_M = 0.02; // ref: OpenAI text-embedding-3-small
  const PRICES = {
    'local-ollama (marginal)': { in: 0, out: 0, embed: 0 },
    'deepseek-flash off-peak': { in: 0.15, out: 0.60, embed: EMBED_PRICE_PER_M },
    'deepseek-flash peak': { in: 0.30, out: 1.20, embed: EMBED_PRICE_PER_M },
    'groq gpt-oss-20b': { in: 0.075, out: 0.30, embed: EMBED_PRICE_PER_M },
    'openai gpt-4o-mini': { in: 0.15, out: 0.60, embed: EMBED_PRICE_PER_M },
    'anthropic haiku-4.5': { in: 1.00, out: 5.00, embed: EMBED_PRICE_PER_M },
  };
  results.prices = PRICES;

  const cost = (embed, llmIn, llmOut, p) =>
    (embed / 1e6) * p.embed + (llmIn / 1e6) * p.in + (llmOut / 1e6) * p.out;

  // Candidate pool sizes to project embedding volume (N candidates embedded).
  const NS = [10, 25, 50];
  results.projections = {};

  const ex = results.generate.explicacion;
  const pp = results.generate.porPromptSignals;
  const sw = results.generate.softwareRag;
  const ePrompt = results.embeddings.promptUser.input;
  const eBase = results.embeddings.baseOverview.input;
  const eCand = results.embeddings.candidateOverview.input;

  // Each query type returns its token split: { embed, llmIn, llmOut }.
  const queryTypes = {
    'recomendacion (plot)': (n) => ({ embed: eBase + n * eCand, llmIn: 0, llmOut: 0, llmOutCap: 0 }),
    'por-prompt': (n) => ({ embed: ePrompt + n * eCand, llmIn: pp.input, llmOut: pp.output, llmOutCap: 200 }),
    'explicacion': () => ({ embed: 0, llmIn: ex.input, llmOut: ex.output, llmOutCap: 450 }),
    'software-rag': () => ({ embed: ePrompt, llmIn: sw.input, llmOut: sw.output, llmOutCap: 800 }),
  };

  for (const [name, fn] of Object.entries(queryTypes)) {
    results.projections[name] = {};
    for (const n of NS) {
      const { embed, llmIn, llmOut, llmOutCap } = fn(n);
      const row = {
        n,
        embedTokens: embed,
        llmInputTokens: llmIn,
        llmOutputMeasured: llmOut,
        llmOutputCap: llmOutCap,
        byProvider: {},
      };
      for (const [prov, p] of Object.entries(PRICES)) {
        // Cost is modeled at the num_predict cap (worst case / conservative).
        const perQuery = cost(embed, llmIn, llmOutCap, p);
        row.byProvider[prov] = { perQueryUsd: perQuery, per1kQueriesUsd: perQuery * 1000 };
      }
      results.projections[name][`N=${n}`] = row;
    }
  }

  mkdirSync(OUT_DIR, { recursive: true });
  const outPath = resolve(OUT_DIR, 'token-usage.json');
  writeFileSync(outPath, JSON.stringify(results, null, 2));

  printReport(results);
  console.log(`\nJSON guardado en: ${outPath.replace(/\\/g, '/')}`);
}

// ── Print a compact markdown report ─────────────────────────────────────────
function printReport(r) {
  const f = (n) => (n ?? 0).toLocaleString('en-US');
  console.log('\n=== MEDICIÓN BASE (Ollama, modelo real) ===');
  console.log(`Modelos disponibles: ${r.models.available.join(', ')}`);
  console.log('\nEmbeddings (nomic-embed-text):');
  console.log(`  prompt de usuario : ${f(r.embeddings.promptUser.input)} tokens (${r.embeddings.promptUser.dims} dims)`);
  console.log(`  sinopsis base     : ${f(r.embeddings.baseOverview.input)} tokens`);
  console.log(`  sinopsis candidata: ${f(r.embeddings.candidateOverview.input)} tokens`);
  console.log('\nGeneración (phi3):');
  for (const [k, v] of Object.entries(r.generate)) {
    if (v.error) { console.log(`  ${k}: ERROR ${v.error}`); continue; }
    console.log(`  ${k}: input ${f(v.input)} | output ${f(v.output)} (done: ${v.doneReason}, ${v.ms}ms)`);
  }

  console.log('\n=== PROYECCIÓN POR CONSULTA (tokens) ===');
  console.log('| Consulta | N | Embed | LLM in | LLM out (medido) | LLM out (cap) |');
  console.log('|---|---:|---:|---:|---:|---:|');
  for (const [name, byN] of Object.entries(r.projections)) {
    for (const row of Object.values(byN)) {
      console.log(`| ${name} | ${row.n} | ${f(row.embedTokens)} | ${f(row.llmInputTokens)} | ${f(row.llmOutputMeasured)} | ${f(row.llmOutputCap)} |`);
    }
  }

  console.log('\n=== COSTO PEOR CASO USD por 1.000 consultas (output = num_predict) ===');
  console.log('| Consulta | N | ' + Object.keys(r.prices).join(' | ') + ' |');
  console.log('|---|---:|' + Object.keys(r.prices).map(() => '---:').join('|') + '|');
  for (const [name, byN] of Object.entries(r.projections)) {
    for (const [nKey, row] of Object.entries(byN)) {
      const cells = Object.keys(r.prices).map(p => row.byProvider[p].per1kQueriesUsd.toFixed(4));
      console.log(`| ${name} | ${row.n} | ${cells.join(' | ')} |`);
    }
  }
  console.log('\n(Costos = USD por 1.000 consultas. Precios cloud de referencia: verificar antes de facturar.)');
}

main().catch((e) => {
  console.error('Fallo la medición:', e.message);
  console.error('¿Está Ollama corriendo en', OLLAMA, '?');
  process.exit(1);
});
