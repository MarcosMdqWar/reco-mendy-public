// lib/vector-store.ts
// Búsqueda vectorial in-process para el recomendador de software (RF-8, RF-9).
// Envuelve better-sqlite3 + sqlite-vec: los vectores se guardan como BLOBs
// FLOAT32 y las consultas usan distancia coseno (vec_distance_cosine).

import Database from 'better-sqlite3';
import { getEmbedding } from '@/lib/embeddings';
import type { SoftwareEntry } from '@/lib/pocketbase';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';

// sqlite-vec's getLoadablePath() usa import.meta.resolve y require.resolve
// del paquete de plataforma: Turbopack intercepta ese request y no puede
// empaquetar ni externalizar un .dll. En su lugar localizamos el binario
// por filesystem en runtime, que el bundler no puede interceptar.
function resolveVecExtension(): string {
  const os = process.platform === 'win32' ? 'windows' : process.platform;
  const arch = process.arch;
  const suffix = process.platform === 'win32' ? 'dll' : 'so';
  const pkgName = `sqlite-vec-${os}-${arch}`;
  const fileName = `vec0.${suffix}`;

  // 1. node_modules plano (npm/yarn, o symlink de pnpm en la raíz)
  const direct = path.join(process.cwd(), 'node_modules', pkgName, fileName);
  if (existsSync(direct)) return direct;

  // 2. pnpm store: node_modules/.pnpm/<pkg>@<version>/node_modules/<pkg>/vec0.dll
  const pnpmDir = path.join(process.cwd(), 'node_modules', '.pnpm');
  try {
    const entry = readdirSync(pnpmDir).find(d => d.startsWith(`${pkgName}@`));
    if (entry) {
      const nested = path.join(pnpmDir, entry, 'node_modules', pkgName, fileName);
      if (existsSync(nested)) return nested;
    }
  } catch { /* sin .pnpm */ }

  throw new Error(`sqlite-vec native extension not found (${pkgName}/${fileName}). Run pnpm install.`);
}

// ── Types ─────────────────────────────────────────────────────────

export interface SearchOptions {
  filter?: {
    category?: string;
    platforms?: string[];
    license?: string;
  };
  k?: number; // default 5
}

export interface SearchResult {
  id: string;
  score: number; // cosine similarity 0..1
  metadata: Partial<SoftwareEntry>;
}

// ── VectorStore ───────────────────────────────────────────────────

export class VectorStore {
  private db: Database.Database;

  /**
   * Open (or create) a SQLite database at `path` and load the sqlite-vec extension.
   * Pass `':memory:'` for an in-memory database (useful in tests).
   */
  constructor(path: string) {
    this.db = new Database(path);
    this.db.loadExtension(resolveVecExtension());
    this.db.pragma('journal_mode = WAL');
  }

  // ── Schema ──────────────────────────────────────────────────────

  /**
   * Create the `software_vectors` table if it does not exist.
   * - `vector` is a FLOAT32 BLOB consumed by sqlite-vec functions.
   * - `metadata` is a JSON string (parsed by the application).
   */
  async createTable(): Promise<void> {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS software_vectors (
        id       TEXT PRIMARY KEY,
        vector   BLOB  NOT NULL,
        metadata TEXT  NOT NULL
      );
    `);
  }

  // ── Insert ──────────────────────────────────────────────────────

  /**
   * Insert (or replace) entries by computing their embeddings via
   * `getEmbedding()` from `lib/embeddings.js` and storing them in a
   * single transaction. Throws if any embedding fails.
   */
  async insert(entries: SoftwareEntry[]): Promise<void> {
    // 1. Compute all embeddings first (async, network-bound to Ollama).
    const rows: Array<{ id: string; vectorBuf: Buffer; metaJson: string }> = [];
    for (const entry of entries) {
      const text = `${entry.name} ${entry.description}`.trim();
      const embedding = await getEmbedding(text);
      if (!embedding) {
        throw new Error(`Failed to compute embedding for "${entry.id}"`);
      }
      rows.push({
        id: entry.id,
        vectorBuf: Buffer.from(new Float32Array(embedding).buffer),
        metaJson: JSON.stringify(entry),
      });
    }

    // 2. Insert in a sync transaction (better-sqlite3 is synchronous).
    const insert = this.db.prepare(
      'INSERT OR REPLACE INTO software_vectors (id, vector, metadata) VALUES (?, ?, ?)',
    );
    const batch = this.db.transaction(() => {
      for (const row of rows) {
        insert.run(row.id, row.vectorBuf, row.metaJson);
      }
    });
    batch();
  }

  /**
   * Insert entries with pre-computed vectors (avoids calling getEmbedding again).
   * Useful for batch indexing where embeddings were already calculated.
   */
  insertRaw(
    rows: Array<{ id: string; vector: number[]; metadata: Record<string, unknown> }>,
  ): void {
    const insert = this.db.prepare(
      'INSERT OR REPLACE INTO software_vectors (id, vector, metadata) VALUES (?, ?, ?)',
    );
    const batch = this.db.transaction(() => {
      for (const row of rows) {
        const vectorBuf = Buffer.from(new Float32Array(row.vector).buffer);
        insert.run(row.id, vectorBuf, JSON.stringify(row.metadata));
      }
    });
    batch();
  }

  // ── Search ──────────────────────────────────────────────────────

  /**
   * Brute-force k-NN search using sqlite-vec's `vec_distance_cosine()`.
   * Returns the top-k results sorted by cosine similarity (0..1).
   *
   * Optional metadata filters narrow results before the distance sort:
   * - `category` — exact match on `metadata.category`
   * - `license` — exact match on `metadata.license`
   * - `platforms` — at least one platform must be present in `metadata.platforms` (JSON array containment via LIKE)
   */
  async search(
    queryVector: number[],
    opts?: SearchOptions,
  ): Promise<SearchResult[]> {
    const k = opts?.k ?? 5;
    const filter = opts?.filter;

    const vectorBuf = Buffer.from(new Float32Array(queryVector).buffer);

    let sql =
      'SELECT id, vec_distance_cosine(vector, ?) AS distance, metadata FROM software_vectors';
    const params: unknown[] = [vectorBuf];
    const where: string[] = [];

    if (filter?.category) {
      where.push("json_extract(metadata, '$.category') = ?");
      params.push(filter.category);
    }
    if (filter?.license) {
      where.push("json_extract(metadata, '$.license') = ?");
      params.push(filter.license);
    }
    if (filter?.platforms && filter.platforms.length > 0) {
      const parts = filter.platforms.map((p) => {
        params.push(`%"${p}"%`);
        return "json_extract(metadata, '$.platforms') LIKE ?";
      });
      where.push(`(${parts.join(' OR ')})`);
    }

    if (where.length > 0) {
      sql += ' WHERE ' + where.join(' AND ');
    }
    sql += ' ORDER BY distance ASC LIMIT ?';
    params.push(k);

    const rows = this.db.prepare(sql).all(...params) as Array<{
      id: string;
      distance: number;
      metadata: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      score: clamp01(1 - r.distance / 2), // cosine distance ∈ [0,2] → similarity ∈ [0,1]
      metadata: JSON.parse(r.metadata) as Partial<SoftwareEntry>,
    }));
  }

  // ── Delete ──────────────────────────────────────────────────────

  /**
   * Remove entries by their IDs.
   */
  delete(ids: string[]): void {
    const del = this.db.prepare('DELETE FROM software_vectors WHERE id = ?');
    const batch = this.db.transaction((list: string[]) => {
      for (const id of list) del.run(id);
    });
    batch(ids);
  }

  // ── Close ────────────────────────────────────────────────────────

  /**
   * Close the database connection. No further calls are allowed afterward.
   */
  close(): void {
    this.db.close();
  }
}

// ── Helpers ───────────────────────────────────────────────────────

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
