// lib/indexer.ts
// Indexador de embeddings para el recomendador de software (RF-8, RF-9).
// Indexador offline: lee software de PocketBase, genera embeddings vía Ollama,
// y los guarda en SQLite-vec (VectorStore).
//
// Uso:
//   pnpm exec tsx lib/indexer.ts
//   pnpm exec tsx lib/indexer.ts --reset   # reinicia la DB desde cero
//   pnpm exec tsx lib/indexer.ts --dry-run # solo muestra lo que haría

import { listSoftwareEntries } from '@/lib/pocketbase';
import { VectorStore } from '@/lib/vector-store';
import type { SoftwareEntry } from '@/lib/pocketbase';

const VECTOR_DB_PATH = 'data/software-vectors.db';
const BATCH_SIZE = 10;     // embeddings en paralelo por batch
const PB_PAGE_SIZE = 200;  // entradas por página de PocketBase

interface IndexStats {
  totalEntries: number;
  indexed: number;
  skipped: number;
  errors: string[];
  durationMs: number;
}

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Genera embedding para un texto con retry y backoff.
 */
async function safeEmbed(text: string, retries = 2): Promise<number[] | null> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch('http://localhost:11434/api/embeddings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'nomic-embed-text', prompt: text }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data.embedding) return data.embedding;
      return null;
    } catch {
      if (attempt < retries) {
        console.log(`  [RETRY ${attempt + 1}/${retries}] embedding failed, waiting...`);
        await sleep(1000 * (attempt + 1));
      } else {
        console.error(`  [FAIL] embedding failed after ${retries} retries`);
        return null;
      }
    }
  }
  return null;
}

/**
 * Procesa una tanda de entradas: genera embeddings en paralelo e inserta.
 */
async function processBatch(
  store: VectorStore,
  entries: SoftwareEntry[],
): Promise<{ inserted: number; errors: string[] }> {
  const results = await Promise.allSettled(
    entries.map(async (entry) => {
      const text = `${entry.name} ${entry.description}`.trim();
      if (!text) return { id: entry.id, ok: false, error: 'Empty text' };

      const embedding = await safeEmbed(text);
      if (!embedding) return { id: entry.id, ok: false, error: 'Embedding failed' };

      return {
        id: entry.id,
        ok: true as const,
        vector: embedding,
        entry,
      };
    }),
  );

  // Separar éxitos y errores
  const successEntries: SoftwareEntry[] = [];
  const successVectors: number[][] = [];
  const errors: string[] = [];

  for (const result of results) {
    if (result.status === 'fulfilled' && result.value.ok && result.value.entry) {
      successEntries.push(result.value.entry);
      successVectors.push(result.value.vector!);
    } else if (result.status === 'fulfilled' && !result.value.ok) {
      errors.push(`${result.value.id}: ${result.value.error}`);
    } else if (result.status === 'rejected') {
      errors.push(`Promise rejected: ${result.reason}`);
    }
  }

  // Insertar en VectorStore con vectores precomputados
  if (successEntries.length > 0) {
    try {
      const rawRows = successEntries.map((entry, idx) => ({
        id: entry.id,
        vector: successVectors[idx],
        metadata: entry as unknown as Record<string, unknown>,
      }));
      store.insertRaw(rawRows);
    } catch (err) {
      errors.push(`Batch insert failed: ${err}`);
      return { inserted: 0, errors };
    }
  }

  return { inserted: successEntries.length, errors };
}

export async function runIndexer(options: {
  reset?: boolean;
  dryRun?: boolean;
} = {}): Promise<IndexStats> {
  const startTime = Date.now();
  const errors: string[] = [];

  console.log('[INDEXER] Iniciando...');
  console.log(`  Vector DB: ${VECTOR_DB_PATH}`);
  console.log(`  Reset:     ${options.reset ?? false}`);
  console.log(`  Dry-run:   ${options.dryRun ?? false}`);
  console.log('');

  // 1. Reset si se pide (borrar DB antes de abrirla)
  if (options.reset && !options.dryRun) {
    console.log('[INDEXER] Reset: eliminando DB existente...');
    const fs = await import('fs');
    try { fs.unlinkSync(VECTOR_DB_PATH); } catch { /* no existe */ }
  }

  // 2. Abrir VectorStore (nueva o existente)
  const store = new VectorStore(VECTOR_DB_PATH);
  await store.createTable();

  return runIndexerInner(store, options, startTime, errors);
}

async function runIndexerInner(
  store: VectorStore,
  options: { reset?: boolean; dryRun?: boolean },
  startTime: number,
  errors: string[],
): Promise<IndexStats> {
  try {
    // 2. Cargar todas las entries de PocketBase
    console.log('[INDEXER] Leyendo catálogo de PocketBase...');
    const allEntries: SoftwareEntry[] = [];
    let page = 1;
    let totalPages = 1;

    while (page <= totalPages) {
      const result = await listSoftwareEntries(page, PB_PAGE_SIZE);
      allEntries.push(...result.items);
      totalPages = result.total > 0 ? Math.ceil(result.total / PB_PAGE_SIZE) : 1;
      console.log(`  Pagina ${page}/${totalPages} — ${result.items.length} entradas`);
      page++;
    }

    console.log(`\n[INDEXER] Total entradas: ${allEntries.length}`);

    if (options.dryRun) {
      console.log('[INDEXER] Dry-run — no se indexó nada.');
      store.close();
      return {
        totalEntries: allEntries.length,
        indexed: 0,
        skipped: 0,
        errors: [],
        durationMs: Date.now() - startTime,
      };
    }

    // 3. Indexar en batches
    console.log(`\n[INDEXER] Indexando en batches de ${BATCH_SIZE}...`);
    let indexed = 0;
    let skipped = 0;

    for (let i = 0; i < allEntries.length; i += BATCH_SIZE) {
      const batch = allEntries.slice(i, i + BATCH_SIZE);
      const { inserted, errors: batchErrors } = await processBatch(store, batch);

      indexed += inserted;
      skipped += batch.length - inserted;
      errors.push(...batchErrors);

      const pct = Math.round(((i + batch.length) / allEntries.length) * 100);
      console.log(`  [${pct}%] ${i + batch.length}/${allEntries.length} — indexed: ${inserted}, errors: ${batchErrors.length}`);

      // Pequeña pausa entre batches para no saturar Ollama
      if (i + BATCH_SIZE < allEntries.length) {
        await sleep(200);
      }
    }

    console.log(`\n[INDEXER] Completado. Indexados: ${indexed}, Saltados: ${skipped}, Errores: ${errors.length}`);

    return {
      totalEntries: allEntries.length,
      indexed,
      skipped,
      errors,
      durationMs: Date.now() - startTime,
    };
  } finally {
    store.close();
  }
}

// ── CLI ──────────────────────────────────────────────────────────

async function main() {
  const args = process.argv.slice(2);
  const reset = args.includes('--reset');
  const dryRun = args.includes('--dry-run');

  const stats = await runIndexer({ reset, dryRun });
  console.log('\n' + JSON.stringify(stats, null, 2));

  if (stats.errors.length > 0 && !dryRun) {
    process.exit(1);
  }
}

const isMainModule = process.argv[1]?.includes('indexer');
if (isMainModule) {
  // Cargar variables de entorno desde .env.local (con .env como fallback)
  import('dotenv').then((dotenv) => {
    dotenv.config({ path: '.env.local' });
    dotenv.config();
    main().catch((err) => {
      console.error('Fatal:', err);
      process.exit(1);
    });
  });
}
