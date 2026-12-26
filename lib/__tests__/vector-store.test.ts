// lib/__tests__/vector-store.test.ts
// Unit tests for VectorStore — in-memory SQLite, mocked embeddings.
// Verifies: insertion, cosine ranking, metadata filter correctness, empty search, delete.

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { VectorStore } from '@/lib/vector-store';
import type { SoftwareEntry } from '@/lib/pocketbase';

// ── Mock getEmbedding ─────────────────────────────────────────────
// Return deterministic 4-d vectors based on the entry name prefix.
// This lets us verify cosine ranking: A entries get [1,0,0,0], etc.

vi.mock('@/lib/embeddings', () => ({
  getEmbedding: vi.fn(async (text: string) => {
    const name = text.split(' ')[0] ?? '';
    if (name.startsWith('A-')) return [1, 0, 0, 0] as number[];
    if (name.startsWith('B-')) return [0, 1, 0, 0] as number[];
    if (name.startsWith('C-')) return [0, 0, 1, 0] as number[];
    if (name.startsWith('D-')) return [0, 0, 0, 1] as number[];
    return [0.5, 0.5, 0, 0] as number[];
  }),
  cosineSim: vi.fn(),
  cacheGetEmbedding: vi.fn(),
  cacheSetEmbedding: vi.fn(),
}));

// ── Fixture generator ─────────────────────────────────────────────
// Produces 50 entries in 4 categories with deterministic vectors.

function buildFixtures(): SoftwareEntry[] {
  type GroupDef = { prefix: string; category: string; count: number };
  const groups: GroupDef[] = [
    { prefix: 'A-', category: 'dev', count: 15 },
    { prefix: 'B-', category: 'graphics', count: 15 },
    { prefix: 'C-', category: 'cloud', count: 10 },
    { prefix: 'D-', category: 'security', count: 10 },
  ];

  const allPlatforms = ['windows', 'mac', 'linux', 'web'] as const;
  const allLicenses = ['free', 'freemium', 'paid', 'oss'] as const;
  const entries: SoftwareEntry[] = [];

  for (const g of groups) {
    for (let i = 0; i < g.count; i++) {
      const name = `${g.prefix}${g.category}-${i + 1}`;
      entries.push({
        id: `${g.category}-${i + 1}`,
        name,
        description: `A ${g.category} tool number ${i + 1}`,
        category: g.category,
        platforms: [...allPlatforms.slice(0, (i % 3) + 1)],
        license: allLicenses[i % allLicenses.length],
        source_url: `https://example.com/${name}`,
        created: '2024-01-01T00:00:00Z',
        updated: '2024-06-01T00:00:00Z',
      });
    }
  }

  expect(entries).toHaveLength(50);
  return entries;
}

// ── Tests ─────────────────────────────────────────────────────────

describe('VectorStore', () => {
  let store: VectorStore;
  let fixtures: SoftwareEntry[];

  beforeAll(async () => {
    store = new VectorStore(':memory:');
    await store.createTable();
    fixtures = buildFixtures();
    await store.insert(fixtures);
  });

  afterAll(() => {
    store.close();
  });

  // ── Insert + Cosine ranking ─────────────────────────────────────

  it('should return A entries first when searching with an A-like vector', async () => {
    // [1,0,0,0] is the vector assigned to all A- entries via mock.
    const results = await store.search([1, 0, 0, 0], { k: 20 });

    expect(results).toHaveLength(20);
    // All top-15 results should be dev (A-group) entries.
    const topIds = results.map((r) => r.id);
    const devIds = fixtures
      .filter((f) => f.category === 'dev')
      .map((f) => f.id);

    for (const id of devIds) {
      expect(topIds).toContain(id);
    }

    // First result should have score ≈ 1 (identical vectors).
    expect(results[0].score).toBeCloseTo(1, 2);
    // All A-group results should have higher scores than any B/C/D result.
    const minDevScore = Math.min(
      ...results.filter((r) => r.metadata.category === 'dev').map((r) => r.score),
    );
    const maxOtherScore = Math.max(
      ...results
        .filter((r) => r.metadata.category !== 'dev')
        .map((r) => r.score),
    );
    expect(minDevScore).toBeGreaterThan(maxOtherScore);
  });

  it('should return B entries first when searching with a B-like vector', async () => {
    const results = await store.search([0, 1, 0, 0], { k: 20 });
    const gfxResults = results.filter((r) => r.metadata.category === 'graphics');
    expect(gfxResults.length).toBeGreaterThanOrEqual(15);
  });

  // ── Metadata filter correctness ─────────────────────────────────

  it('should filter by category', async () => {
    const results = await store.search([1, 0, 0, 0], {
      k: 50,
      filter: { category: 'cloud' },
    });

    expect(results.length).toBe(10); // only 10 cloud fixtures
    for (const r of results) {
      expect(r.metadata.category).toBe('cloud');
    }
  });

  it('should filter by license', async () => {
    const results = await store.search([1, 0, 0, 0], {
      k: 50,
      filter: { license: 'oss' },
    });

    expect(results.length).toBe(10); // 50 fixtures evenly spread across 4 licenses → 10 per license in this layout
    for (const r of results) {
      expect(r.metadata.license).toBe('oss');
    }
  });

  it('should filter by platform (single)', async () => {
    const results = await store.search([1, 0, 0, 0], {
      k: 50,
      filter: { platforms: ['mac'] },
    });

    expect(results.length).toBeGreaterThan(0);
    for (const r of results) {
      expect(r.metadata.platforms).toContain('mac');
    }
  });

  it('should filter by platform (multiple, OR logic)', async () => {
    // "windows" is in more fixtures than "web", so OR should return everything
    // that has either.
    const allPlatformResults = await store.search([1, 0, 0, 0], {
      k: 50,
      filter: { platforms: ['windows', 'web'] },
    });

    expect(allPlatformResults.length).toBeGreaterThan(0);
    // Every fixture has at least "windows" (slice(0,1) + ...), so
    // every fixture should match.
    expect(allPlatformResults.length).toBe(50);
  });

  it('should combine multiple metadata filters', async () => {
    const results = await store.search([1, 0, 0, 0], {
      k: 50,
      filter: { category: 'dev', license: 'free', platforms: ['linux'] },
    });

    // Expected: 1 entry matches dev + free + linux in this fixture layout
    expect(results.length).toBe(1);
    expect(results[0].id).toBe('dev-9');
    for (const r of results) {
      expect(r.metadata.category).toBe('dev');
      expect(r.metadata.license).toBe('free');
      expect(r.metadata.platforms).toContain('linux');
    }
  });

  it('should return empty array when no metadata matches', async () => {
    const results = await store.search([1, 0, 0, 0], {
      k: 50,
      filter: { category: 'nonexistent' },
    });

    expect(results).toHaveLength(0);
  });

  // ── Empty search ────────────────────────────────────────────────

  it('should return results with k=0', async () => {
    // Some implementations might return empty; that's acceptable.
    const results = await store.search([1, 0, 0, 0], { k: 0 });
    expect(results).toBeDefined();
    // SQLite LIMIT 0 returns empty.
    expect(results).toHaveLength(0);
  });

  // ── Delete ──────────────────────────────────────────────────────

  it('should remove entries after delete', async () => {
    const idsToDelete = fixtures
      .filter((f) => f.category === 'security')
      .map((f) => f.id);

    store.delete(idsToDelete);

    const results = await store.search([0, 0, 0, 1], { k: 50 });
    const deletedStillPresent = results.filter((r) =>
      idsToDelete.includes(r.id),
    );
    expect(deletedStillPresent).toHaveLength(0);

    // Remaining count should be 40 (50 - 10 security entries).
    expect(results.length).toBe(40);
  });
});
