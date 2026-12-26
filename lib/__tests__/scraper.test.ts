// lib/__tests__/scraper.test.ts
// Unit tests for lib/scraper.ts — Apify AlternativeTo scraper.
// Mocks apify-client and pocketbase — no real network calls.

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Hoisted mocks ──────────────────────────────────────────────────
// These run before imports, so vi.mock factories can reference them.

const { mockApifyCall, mockApifyListItems } = vi.hoisted(() => ({
  mockApifyCall: vi.fn(),
  mockApifyListItems: vi.fn(),
}));

vi.mock('apify-client', () => {
  return {
    ApifyClient: class {
      constructor() {
        // no-op
      }
      actor() {
        return { call: mockApifyCall };
      }
      dataset() {
        return { listItems: mockApifyListItems };
      }
    },
  };
});

vi.mock('@/lib/pocketbase', () => ({
  upsertSoftwareEntry: vi.fn(() => Promise.resolve({} as never)),
  listSoftwareEntries: vi.fn(() => Promise.resolve({ items: [], total: 0 })),
}));

// ── Imports (after mocks) ──────────────────────────────────────────

import { scrapeSoftware, normalizeName, mapLicense, mapPlatforms, deriveCategory } from '@/lib/scraper';
import { upsertSoftwareEntry, listSoftwareEntries } from '@/lib/pocketbase';
import type { AlternativeToItem } from '@/lib/scraper';

// ── Fixture builder ────────────────────────────────────────────────

function makeItem(overrides: Partial<AlternativeToItem> = {}): AlternativeToItem {
  return {
    name: 'Visual Studio Code',
    alternativeFor: 'Code Editor',
    alternativeToUrl: 'https://alternativeto.net/software/visual-studio-code/',
    description: 'A powerful code editor from Microsoft',
    likes: 5000,
    tags: ['Free', 'Open Source'],
    platforms: ['Windows', 'Mac', 'Linux'],
    sourceUrl: 'https://alternativeto.net/software/visual-studio-code/?p=1',
    imageUrl: 'https://example.com/vscode.png',
    ...overrides,
  };
}

// ── Tests: scrapeSoftware ──────────────────────────────────────────

describe('scrapeSoftware', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Set env so the scraper doesn't bail early
    process.env.APIFY_API_TOKEN = 'test-token-123';
    // Default: no existing entries in PocketBase
    vi.mocked(listSoftwareEntries).mockResolvedValue({ items: [], total: 0 });
    // Default: successful Apify call
    mockApifyCall.mockResolvedValue({
      status: 'SUCCEEDED',
      defaultDatasetId: 'ds-test-123',
    });
  });

  // ── Happy path ───────────────────────────────────────────────────

  it('should insert scraped entries when Apify returns items', async () => {
    mockApifyListItems.mockResolvedValue({
      items: [
        makeItem({ name: 'VS Code' }),
        makeItem({ name: 'Sublime Text' }),
      ],
    });

    vi.mocked(upsertSoftwareEntry).mockResolvedValue({} as never);

    const result = await scrapeSoftware([
      'https://alternativeto.net/software/notion/',
    ]);

    expect(result.total).toBe(2);
    expect(result.inserted).toBe(2);
    expect(result.skipped).toBe(0);
    expect(result.errors).toEqual([]);
    expect(upsertSoftwareEntry).toHaveBeenCalledTimes(2);
  });

  // ── Dedup (identical names) ──────────────────────────────────────

  it('should dedup entries with the same normalized name', async () => {
    mockApifyListItems.mockResolvedValue({
      items: [
        makeItem({ name: 'Visual Studio Code' }),
        makeItem({ name: 'Visual Studio Code' }),
        makeItem({ name: 'Sublime Text' }),
      ],
    });

    vi.mocked(upsertSoftwareEntry).mockResolvedValue({} as never);

    const result = await scrapeSoftware([
      'https://alternativeto.net/software/notion/',
    ]);

    expect(result.total).toBe(3);
    expect(result.inserted).toBe(2); // VSCode + Sublime
    expect(result.skipped).toBe(1);  // duplicate VSCode
    expect(upsertSoftwareEntry).toHaveBeenCalledTimes(2);
  });

  // ── Dedup (different casing) ─────────────────────────────────────

  it('should dedup entries with different casing in names', async () => {
    mockApifyListItems.mockResolvedValue({
      items: [
        makeItem({ name: 'Visual Studio Code' }),
        makeItem({ name: 'visual studio code' }),
      ],
    });

    vi.mocked(upsertSoftwareEntry).mockResolvedValue({} as never);

    const result = await scrapeSoftware([
      'https://alternativeto.net/software/notion/',
    ]);

    expect(result.total).toBe(2);
    expect(result.inserted).toBe(1);
    expect(result.skipped).toBe(1);
    expect(upsertSoftwareEntry).toHaveBeenCalledTimes(1);
  });

  // ── Empty results ────────────────────────────────────────────────

  it('should handle empty results from Apify', async () => {
    mockApifyListItems.mockResolvedValue({ items: [] });

    const result = await scrapeSoftware([
      'https://alternativeto.net/software/notion/',
    ]);

    expect(result.total).toBe(0);
    expect(result.inserted).toBe(0);
    expect(result.skipped).toBe(0);
    expect(result.errors).toEqual([]);
    expect(upsertSoftwareEntry).not.toHaveBeenCalled();
  });

  // ── Apify run failure ────────────────────────────────────────────

  it('should return error when Apify run status is not SUCCEEDED', async () => {
    mockApifyCall.mockResolvedValue({
      status: 'FAILED',
      defaultDatasetId: 'ds-fail-1',
    });

    const result = await scrapeSoftware([
      'https://alternativeto.net/software/notion/',
    ]);

    expect(result.total).toBe(0);
    expect(result.inserted).toBe(0);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain('FAILED');
    expect(upsertSoftwareEntry).not.toHaveBeenCalled();
  });

  // ── Apify network error ──────────────────────────────────────────

  it('should return error when Apify call throws', async () => {
    mockApifyCall.mockRejectedValue(new Error('Network timeout'));

    const result = await scrapeSoftware([
      'https://alternativeto.net/software/notion/',
    ]);

    expect(result.total).toBe(0);
    expect(result.inserted).toBe(0);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain('Network timeout');
    expect(upsertSoftwareEntry).not.toHaveBeenCalled();
  });

  // ── Missing API token ────────────────────────────────────────────

  it('should return error when APIFY_API_TOKEN is not set', async () => {
    delete process.env.APIFY_API_TOKEN;

    const result = await scrapeSoftware([
      'https://alternativeto.net/software/notion/',
    ]);

    expect(result.total).toBe(0);
    expect(result.inserted).toBe(0);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain('APIFY_API_TOKEN');
    expect(upsertSoftwareEntry).not.toHaveBeenCalled();
  });

  // ── Partial failure ──────────────────────────────────────────────

  it('should continue upserting when one entry fails', async () => {
    mockApifyListItems.mockResolvedValue({
      items: [
        makeItem({ name: 'VS Code' }),
        makeItem({ name: 'Sublime Text' }),
        makeItem({ name: 'Atom' }),
      ],
    });

    vi.mocked(upsertSoftwareEntry)
      .mockRejectedValueOnce(new Error('DB connection lost'))
      .mockResolvedValueOnce({} as never)
      .mockResolvedValueOnce({} as never);

    const result = await scrapeSoftware([
      'https://alternativeto.net/software/notion/',
    ]);

    expect(result.total).toBe(3);
    expect(result.inserted).toBe(2); // Sublime + Atom
    expect(result.skipped).toBe(0);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain('VS Code');
    expect(upsertSoftwareEntry).toHaveBeenCalledTimes(3);
  });

  // ── Dedup against existing PocketBase entries ────────────────────

  it('should skip entries that already exist in PocketBase', async () => {
    // Simulate existing entries in the catalog
    vi.mocked(listSoftwareEntries).mockResolvedValue({
      items: [
        { name: 'Visual Studio Code' } as never,
        { name: 'Sublime Text' } as never,
      ],
      total: 2,
    });

    mockApifyListItems.mockResolvedValue({
      items: [
        makeItem({ name: 'Visual Studio Code' }),
        makeItem({ name: 'Notion' }),
      ],
    });

    vi.mocked(upsertSoftwareEntry).mockResolvedValue({} as never);

    const result = await scrapeSoftware([
      'https://alternativeto.net/software/notion/',
    ]);

    expect(result.total).toBe(2);
    expect(result.inserted).toBe(1); // Only Notion is new
    expect(result.skipped).toBe(1);  // VSCode already exists
    expect(upsertSoftwareEntry).toHaveBeenCalledTimes(1);
  });

  // ── Handle listSoftwareEntries failure gracefully ────────────────

  it('should proceed when listSoftwareEntries fails (in-batch dedup only)', async () => {
    vi.mocked(listSoftwareEntries).mockRejectedValue(new Error('PB unreachable'));

    mockApifyListItems.mockResolvedValue({
      items: [makeItem({ name: 'VS Code' }), makeItem({ name: 'VS Code' })],
    });

    vi.mocked(upsertSoftwareEntry).mockResolvedValue({} as never);

    const result = await scrapeSoftware([
      'https://alternativeto.net/software/notion/',
    ]);

    // In-batch dedup should still work
    expect(result.total).toBe(2);
    expect(result.inserted).toBe(1);
    expect(result.skipped).toBe(1);
  });
});

// ── Tests: normalizeName ───────────────────────────────────────────

describe('normalizeName', () => {
  it('should lowercase and trim the name', () => {
    expect(normalizeName('Visual Studio Code')).toBe('visual studio code');
    expect(normalizeName('  Notion  ')).toBe('notion');
    expect(normalizeName('SLACK')).toBe('slack');
  });

  it('should handle empty strings', () => {
    expect(normalizeName('')).toBe('');
    expect(normalizeName('  ')).toBe('');
  });
});

// ── Tests: mapLicense ──────────────────────────────────────────────

describe('mapLicense', () => {
  it('should map Free tag to free', () => {
    expect(mapLicense(['Free'])).toBe('free');
    expect(mapLicense(['Free', 'Freemium'])).toBe('free');
  });

  it('should map Open Source tag to oss', () => {
    expect(mapLicense(['Open Source'])).toBe('oss');
    expect(mapLicense(['Open Source', 'Free'])).toBe('oss');
  });

  it('should map Freemium tag to freemium', () => {
    expect(mapLicense(['Freemium'])).toBe('freemium');
  });

  it('should map Paid tag to paid', () => {
    expect(mapLicense(['Paid'])).toBe('paid');
  });

  it('should default to free when tags array is empty', () => {
    expect(mapLicense([])).toBe('free');
  });

  it('should default to free when tags is undefined', () => {
    expect(mapLicense(undefined as unknown as string[])).toBe('free');
  });
});

// ── Tests: mapPlatforms ────────────────────────────────────────────

describe('mapPlatforms', () => {
  it('should lowercase all platform names', () => {
    expect(mapPlatforms(['Windows', 'Mac', 'Linux', 'Web'])).toEqual([
      'windows',
      'mac',
      'linux',
      'web',
    ]);
  });

  it('should handle empty arrays', () => {
    expect(mapPlatforms([])).toEqual([]);
  });

  it('should handle undefined platforms', () => {
    expect(mapPlatforms(undefined as unknown as string[])).toEqual([]);
  });
});

// ── Tests: deriveCategory ──────────────────────────────────────────

describe('deriveCategory', () => {
  it('should lowercase and hyphenate the alternativeFor string', () => {
    expect(deriveCategory('Code Editor')).toBe('code-editor');
    expect(deriveCategory('Note Taking')).toBe('note-taking');
    expect(deriveCategory('Project Management')).toBe('project-management');
  });

  it('should return "general" for empty string', () => {
    expect(deriveCategory('')).toBe('general');
  });
});
