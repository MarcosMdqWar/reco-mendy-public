/**
 * build-catalog.ts — Gym catalog builder.
 *
 * Inputs (vendored, committed once):
 *   scripts/gym/input/exercises.json       — full free-exercise-db dist (873 entries)
 *   scripts/gym/input/overlay.source.json  — curated Spanish overlay + ExerciseDB id map
 *
 * Pipeline:
 *   1. Keep only category ∈ {strength, powerlifting, olympic weightlifting}.
 *   2. Strip images[] (we do not self-host the 1,746 JPGs).
 *   3. Merge overlay: attach esName / esMuscleLabels / sets / reps / exercisedbId.
 *   4. Validate and FAIL LOUDLY (exit non-zero) on any violation:
 *      - catalog count ≤ 700
 *      - every entry has non-empty id and primaryMuscles
 *      - only the 3 allowed categories
 *      - ≥4 curated overlay entries per engine muscle group (primary ∪
 *        secondary of the source exercise — glutes rely on compounds)
 *      - every overlay entry's freeExerciseDbId exists in the catalog
 *      - every overlay entry has a non-empty exercisedbId
 *   5. Write lib/gym/data/catalog.json + lib/gym/data/overlay.json.
 *
 * Run: npx tsx scripts/gym/build-catalog.ts   (idempotent, self-validating)
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const INPUT_DIR = join(SCRIPT_DIR, "input");
const OUTPUT_DIR = join(SCRIPT_DIR, "..", "..", "lib", "gym", "data");

/** 13 engine muscle groups → free-exercise-db muscle names (primary or secondary match). */
const TAXONOMY: Record<string, string[]> = {
  chest: ["chest"],
  back: ["lats", "middle back"],
  shoulders: ["shoulders"],
  biceps: ["biceps"],
  triceps: ["triceps"],
  forearms: ["forearms"],
  quads: ["quadriceps"],
  hamstrings: ["hamstrings"],
  glutes: ["glutes"],
  calves: ["calves"],
  abs: ["abdominals"],
  traps: ["traps"],
  "lower-back": ["lower back"],
};

const ALLOWED_CATEGORIES = ["strength", "powerlifting", "olympic weightlifting"];
const MAX_CATALOG_ENTRIES = 700;
const MIN_PER_GROUP = 4;

interface SourceExercise {
  id: string;
  name: string;
  force: string | null;
  level: string;
  mechanic: string | null;
  equipment: string | null;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  instructions: string[];
  category: string;
  images: string[];
}

interface OverlaySource {
  freeExerciseDbId: string;
  esName: string;
  esMuscleLabels: string[];
  sets: number;
  reps: string;
  exercisedbId: string;
}

interface CatalogExercise {
  id: string;
  name: string;
  esName?: string;
  force: string | null;
  level: string;
  mechanic: string | null;
  equipment: string | null;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  instructions: string[];
  category: string;
  esMuscleLabels?: string[];
  sets?: number;
  reps?: string;
  exercisedbId?: string;
}

const violations: string[] = [];
const fail = (msg: string): void => {
  violations.push(msg);
};

async function main(): Promise<void> {
  const raw: SourceExercise[] = JSON.parse(
    await readFile(join(INPUT_DIR, "exercises.json"), "utf8"),
  );
  const overlay: OverlaySource[] = JSON.parse(
    await readFile(join(INPUT_DIR, "overlay.source.json"), "utf8"),
  );

  // 1. Trim to allowed categories; 2. strip images; 3. merge overlay.
  const byId = new Map<string, SourceExercise>();
  for (const ex of raw) byId.set(ex.id, ex);

  const catalog: CatalogExercise[] = [];
  for (const ex of raw) {
    if (!ALLOWED_CATEGORIES.includes(ex.category)) continue;
    const entry: CatalogExercise = {
      id: ex.id,
      name: ex.name,
      force: ex.force,
      level: ex.level,
      mechanic: ex.mechanic,
      equipment: ex.equipment,
      primaryMuscles: ex.primaryMuscles,
      secondaryMuscles: ex.secondaryMuscles,
      instructions: ex.instructions,
      category: ex.category,
    };
    const ov = overlay.find((o) => o.freeExerciseDbId === ex.id);
    if (ov) {
      entry.esName = ov.esName;
      entry.esMuscleLabels = ov.esMuscleLabels;
      entry.sets = ov.sets;
      entry.reps = ov.reps;
      entry.exercisedbId = ov.exercisedbId;
    }
    catalog.push(entry);
  }

  // 4. Validations.
  if (catalog.length > MAX_CATALOG_ENTRIES) {
    fail(`catalog count ${catalog.length} exceeds ${MAX_CATALOG_ENTRIES}`);
  }
  for (const ex of catalog) {
    if (!ex.id || !ex.id.trim()) fail(`entry has empty id (name=${ex.name})`);
    if (!ex.primaryMuscles || ex.primaryMuscles.length === 0) {
      fail(`entry ${ex.id} has empty primaryMuscles`);
    }
    if (!ALLOWED_CATEGORIES.includes(ex.category)) {
      fail(`entry ${ex.id} has disallowed category '${ex.category}'`);
    }
  }

  // Per-muscle-group coverage: count curated OVERLAY entries whose source
  // exercise targets the group as primary OR secondary (glutes rely on
  // secondary compounds). This is the meaningful gate — the raw catalog is
  // trivially well covered, the curated overlay is the engine's pool.
  const coverage = new Map<string, Set<string>>();
  for (const group of Object.keys(TAXONOMY)) coverage.set(group, new Set());
  for (const ov of overlay) {
    const src = byId.get(ov.freeExerciseDbId);
    if (!src) continue; // already reported as unknown id below
    const muscles = [...src.primaryMuscles, ...src.secondaryMuscles];
    for (const [group, names] of Object.entries(TAXONOMY)) {
      if (muscles.some((m) => names.includes(m))) coverage.get(group)!.add(ov.freeExerciseDbId);
    }
  }
  for (const [group, ids] of coverage) {
    if (ids.size < MIN_PER_GROUP) {
      fail(`muscle group '${group}' has ${ids.size} curated overlay exercises (< ${MIN_PER_GROUP})`);
    }
  }

  // Overlay integrity.
  const catalogIds = new Set(catalog.map((e) => e.id));
  for (const ov of overlay) {
    if (!ov.freeExerciseDbId || !catalogIds.has(ov.freeExerciseDbId)) {
      fail(`overlay entry references unknown freeExerciseDbId '${ov.freeExerciseDbId}'`);
    }
    if (!ov.exercisedbId || !ov.exercisedbId.trim()) {
      fail(`overlay entry ${ov.freeExerciseDbId} has no exercisedbId`);
    }
    if (!ov.esName || !ov.esName.trim()) {
      fail(`overlay entry ${ov.freeExerciseDbId} has no esName (fallback would apply)`);
    }
  }

  // Report.
  const catCounts: Record<string, number> = {};
  for (const ex of catalog) catCounts[ex.category] = (catCounts[ex.category] ?? 0) + 1;
  console.log("=== Gym catalog build report ===");
  console.log(`Input exercises: ${raw.length} | Catalog: ${catalog.length} (max ${MAX_CATALOG_ENTRIES})`);
  console.log(`Categories: ${JSON.stringify(catCounts)}`);
  console.log(`Overlay entries: ${overlay.length} (merged into ${overlay.length} catalog entries)`);
  console.log("Curated overlay coverage per muscle group (primary ∪ secondary):");
  for (const [group, ids] of coverage) {
    console.log(`  ${group}: ${ids.size}${ids.size < MIN_PER_GROUP ? "  ** INSUFFICIENT **" : ""}`);
  }

  // Fail loudly before writing outputs.
  if (violations.length > 0) {
    console.error("\nBUILD FAILED — validation violations:");
    for (const v of violations) console.error(`  ✗ ${v}`);
    process.exit(1);
  }

  // 5. Write outputs.
  const overlayOut = overlay.map((o) => ({
    freeExerciseDbId: o.freeExerciseDbId,
    esName: o.esName,
    esMuscleLabels: o.esMuscleLabels,
    sets: o.sets,
    reps: o.reps,
    exercisedbId: o.exercisedbId,
  }));
  await mkdir(OUTPUT_DIR, { recursive: true });
  await writeFile(join(OUTPUT_DIR, "catalog.json"), JSON.stringify(catalog, null, 2) + "\n", "utf8");
  await writeFile(join(OUTPUT_DIR, "overlay.json"), JSON.stringify(overlayOut, null, 2) + "\n", "utf8");
  console.log(`\nWrote ${OUTPUT_DIR}\\catalog.json (${catalog.length} entries)`);
  console.log(`Wrote ${OUTPUT_DIR}\\overlay.json (${overlayOut.length} entries)`);
  console.log("BUILD OK");
}

main().catch((err) => {
  console.error("BUILD FAILED — unexpected error:", err);
  process.exit(1);
});