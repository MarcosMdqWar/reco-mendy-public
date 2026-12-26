// lib/scraper.ts
// Apify AlternativeTo scraper — fetches software entries via cerridwen/alternativeto-scraper,
// deduplicates by normalized name, and upserts to PocketBase.
//
// Usage (CLI):
//   pnpm exec tsx lib/scraper.ts --urls "https://alternativeto.net/software/notion/"
//
// GitHub enrichment is deferred — entries will be enriched in a future PR.

import { ApifyClient } from 'apify-client';
import { upsertSoftwareEntry, listSoftwareEntries } from '@/lib/pocketbase';
import type { SoftwareEntry } from '@/lib/pocketbase';

// ── Types ──────────────────────────────────────────────────────────

export interface ScrapeResult {
  total: number;
  inserted: number;
  skipped: number;
  errors: string[];
}

export interface AlternativeToItem {
  name: string;
  alternativeFor: string;
  alternativeToUrl: string;
  description: string;
  likes: number;
  tags: string[];
  platforms: string[];
  sourceUrl: string;
  imageUrl: string;
}

// ── Helpers ────────────────────────────────────────────────────────

/**
 * Normalize a software name for dedup comparison.
 * Lowercases and trims whitespace.
 */
export function normalizeName(name: string): string {
  return name.trim().toLowerCase();
}

/**
 * Map AlternativeTo tag array to a license string.
 * Scans ALL tags for license keywords — AlternativeTo puts license info
 * somewhere in the tags array alongside category tags.
 * Priority: oss > paid > free > freemium
 */
export function mapLicense(tags: string[]): string {
  if (!tags || tags.length === 0) return 'free';
  const lowerTags = tags.map((t) => t.toLowerCase().trim());

  if (lowerTags.some((t) => t === 'open source')) return 'oss';
  if (lowerTags.some((t) => t === 'paid' || t === 'commercial' || t === 'subscription' || t === 'trial')) return 'paid';
  if (lowerTags.some((t) => t === 'free')) return 'free';
  if (lowerTags.some((t) => t === 'freemium')) return 'freemium';

  return 'free';
}

/**
 * Normalize platform strings to lowercase.
 */
export function mapPlatforms(platforms: string[]): string[] {
  return (platforms || []).map((p) => p.toLowerCase());
}

/**
 * Derive a stable category key from the `alternativeFor` field.
 */
export function deriveCategory(alternativeFor: string): string {
  if (!alternativeFor) return 'general';
  return alternativeFor.toLowerCase().replace(/\s+/g, '-');
}

// ── Scraper ─────────────────────────────────────────────────────────

/**
 * Scrape software entries from AlternativeTo via Apify Actor.
 *
 * @param startUrls - Array of AlternativeTo URLs to scrape (e.g. ["https://alternativeto.net/software/notion/"])
 * @param maxItems  - Maximum number of items to fetch (default: 100)
 * @returns ScrapeResult with counts and any errors
 */
/**
 * Scrape software entries from AlternativeTo via Apify Actor.
 *
 * @param startUrls - Array of AlternativeTo URLs (software pages for mode=software, category pages for mode=category)
 * @param maxItems  - Maximum number of items to fetch (default: 100)
 * @param mode      - Scraping mode: 'software' (alternatives to a specific app) or 'category' (all apps in a category)
 * @returns ScrapeResult with counts and any errors
 */
export async function scrapeSoftware(
  startUrls: string[],
  maxItems: number = 100,
  mode: 'software' | 'category' = 'software',
): Promise<ScrapeResult> {
  // 0. Validate config
  const token = process.env.APIFY_API_TOKEN;
  if (!token) {
    return { total: 0, inserted: 0, skipped: 0, errors: ['APIFY_API_TOKEN is not set'] };
  }

  // 1. Call Apify actor
  const client = new ApifyClient({ token });

  let items: AlternativeToItem[] = [];
  try {
    const run = await client.actor('cerridwen/alternativeto-scraper').call(
      {
        mode,
        startUrls: startUrls.map((url) => ({ url })),
        maxItems,
      },
      { waitSecs: 120 },
    );

    if (run.status !== 'SUCCEEDED') {
      return {
        total: 0,
        inserted: 0,
        skipped: 0,
        errors: [`Apify run failed with status: ${run.status}`],
      };
    }

    const result = await client.dataset(run.defaultDatasetId).listItems();
    items = result.items as unknown as AlternativeToItem[];
  } catch (err) {
    return {
      total: 0,
      inserted: 0,
      skipped: 0,
      errors: [
        `Apify actor call failed: ${err instanceof Error ? err.message : String(err)}`,
      ],
    };
  }

  // 2. Handle empty results
  if (items.length === 0) {
    return { total: 0, inserted: 0, skipped: 0, errors: [] };
  }

  // 3. Load existing entry names from PocketBase for cross-run dedup
  const existingNames = new Set<string>();
  try {
    const existing = await listSoftwareEntries(1, 10000);
    for (const entry of existing.items) {
      existingNames.add(normalizeName(entry.name));
    }
  } catch {
    // If we can't read the existing catalog, proceed with in-batch dedup only
  }

  // 4. Process items: map, dedup, upsert
  const seenNames = new Set<string>();
  let inserted = 0;
  let skipped = 0;
  const errors: string[] = [];

  for (const item of items) {
    const normalized = normalizeName(item.name);

    // Dedup: skip if already seen in this batch or already in PocketBase
    if (seenNames.has(normalized) || existingNames.has(normalized)) {
      skipped++;
      continue;
    }
    seenNames.add(normalized);

    try {
      const entry: Partial<SoftwareEntry> = {
        name: item.name,
        description: item.description || '',
        category: deriveCategory(item.alternativeFor),
        platforms: mapPlatforms(item.platforms),
        license: mapLicense(item.tags),
        source_url: item.alternativeToUrl || item.sourceUrl || '',
        image_url: item.imageUrl || '',
        // GitHub enrichment is deferred — will be added in a future PR
      };

      await upsertSoftwareEntry(entry);
      inserted++;
    } catch (err) {
      errors.push(
        `Failed to upsert "${item.name}": ${err instanceof Error ? err.message : String(err)}`,
      );
      // Partial failure: continue with remaining entries
    }
  }

  return { total: items.length, inserted, skipped, errors };
}

// ── CLI entry point ────────────────────────────────────────────────
// Usage:
//   pnpm exec tsx lib/scraper.ts --urls "https://alternativeto.net/software/notion/"
//   pnpm exec tsx lib/scraper.ts --categories "https://alternativeto.net/category/video-editing/"
//   pnpm exec tsx lib/scraper.ts --dry-run --urls "..."

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const urlsIdx = args.indexOf('--urls');
  const catsIdx = args.indexOf('--categories');

  // Determine mode
  let mode: 'software' | 'category' = 'software';
  if (args.includes('--categories')) mode = 'category';

  // Determine max items
  let maxItems = 100;
  const maxIdx = args.indexOf('--max');
  if (maxIdx !== -1 && maxIdx < args.length - 1) {
    maxItems = parseInt(args[maxIdx + 1], 10) || 100;
  }

  let urls: string[] = [];

  if (catsIdx !== -1 && catsIdx < args.length - 1) {
    urls = args[catsIdx + 1].split(',').map((u) => u.trim());
  } else if (urlsIdx !== -1 && urlsIdx < args.length - 1) {
    urls = args[urlsIdx + 1].split(',').map((u) => u.trim());
  }

  if (urls.length === 0) {
    console.error('Usage:');
    console.error('  tsx lib/scraper.ts [--dry-run] --urls "https://alternativeto.net/software/notion/"');
    console.error('  tsx lib/scraper.ts [--dry-run] --categories "https://alternativeto.net/category/video-editing/" --max 500');
    process.exit(1);
  }

  console.log(`[SCRAPER] Mode: ${mode} | URLs: ${urls.length} | Max items: ${maxItems} | Dry-run: ${dryRun}`);

  if (dryRun) {
    console.log('[DRY-RUN] Would scrape:', urls.join(', '));
    console.log('[DRY-RUN] GitHub enrichment: deferred');
    process.exit(0);
  }

  const result = await scrapeSoftware(urls, maxItems, mode);
  console.log(JSON.stringify(result, null, 2));

  if (result.errors.length > 0) {
    process.exit(1);
  }
}

// Only run main when executed directly (not imported)
const isMainModule = process.argv[1]?.includes('scraper');
if (isMainModule) {
  // Cargar variables de entorno desde .env.local
  import('dotenv').then((dotenv) => {
    dotenv.config({ path: '.env.local' });
    main().catch(console.error);
  });
}
