// lib/__tests__/gym-storage.test.ts
// Tests for lib/gym/storage.ts: save/load round-trip, corrupted JSON
// resolves to null without crashing, and blocked ids persist across reloads.
//
// vitest runs in the node environment (no jsdom), so localStorage is stubbed
// with a Map-backed globalThis.localStorage here instead of adding a jsdom
// dependency.

import { describe, it, expect, beforeEach } from "vitest";
import {
  BLOCKED_KEY,
  ROUTINE_KEY,
  PREFS_KEY,
  loadBlockedIds,
  loadPrefs,
  loadRoutine,
  saveBlockedIds,
  savePrefs,
  saveRoutine,
} from "@/lib/gym/storage";
import type { Routine, WorkoutPreferences } from "@/lib/gym/types";

// ---------------------------------------------------------------------------
// localStorage stub (node environment)
// ---------------------------------------------------------------------------

const store = new Map<string, string>();

const localStorageStub: Storage = {
  get length() {
    return store.size;
  },
  clear: () => {
    store.clear();
  },
  getItem: (key: string) => store.get(key) ?? null,
  key: (index: number) => Array.from(store.keys())[index] ?? null,
  removeItem: (key: string) => {
    store.delete(key);
  },
  setItem: (key: string, value: string) => {
    store.set(key, String(value));
  },
};

Object.defineProperty(globalThis, "window", {
  value: { localStorage: localStorageStub },
  configurable: true,
  writable: true,
});

beforeEach(() => store.clear());

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function exercise(id: string, sets: number) {
  return {
    exerciseId: id,
    esName: id.replaceAll("_", " "),
    sets,
    reps: "8-12",
    primaryMuscles: ["chest"],
    equipment: null,
    instructions: ["Do it."],
  };
}

const ROUTINE_FIXTURE: Routine = {
  days: [
    { dayIndex: 0, label: "Pecho", training: true, exercises: [exercise("chest_press", 4)] },
    { dayIndex: 1, label: "Espalda", training: true, exercises: [exercise("lat_pulldown", 4)] },
    { dayIndex: 2, label: "Pierna", training: true, exercises: [exercise("squat", 4)] },
    { dayIndex: 3, label: "Descanso", training: false, exercises: [] },
    { dayIndex: 4, label: "Descanso", training: false, exercises: [] },
    { dayIndex: 5, label: "Descanso", training: false, exercises: [] },
    { dayIndex: 6, label: "Descanso", training: false, exercises: [] },
  ],
  meta: { split: "ppl", daysPerWeek: 3, seed: 7 },
};

const PREFS_FIXTURE: WorkoutPreferences = {
  daysPerWeek: 3,
  split: "ppl",
  priority: ["chest"],
  maxSetsPerDay: 20,
  maxReps: 15,
  injuries: [],
  holidayWeekdays: [3],
  gymOpenSat: true,
  gymOpenSun: false,
  groupByMuscle: true,
  seed: 1,
};

// ---------------------------------------------------------------------------
// Persist / reload round-trip
// ---------------------------------------------------------------------------

describe("Save -> load round-trip", () => {
  it("saveRoutine -> loadRoutine returns a deep-equal routine", () => {
    saveRoutine(ROUTINE_FIXTURE);
    expect(loadRoutine()).toEqual(ROUTINE_FIXTURE);
  });

  it("savePrefs -> loadPrefs returns a deep-equal prefs object", () => {
    savePrefs(PREFS_FIXTURE);
    expect(loadPrefs()).toEqual(PREFS_FIXTURE);
  });

  it("a later save overwrites the earlier stored value", () => {
    saveRoutine(ROUTINE_FIXTURE);
    const next: Routine = {
      ...ROUTINE_FIXTURE,
      meta: { split: "bro", daysPerWeek: 5, seed: 9 },
    };
    saveRoutine(next);
    expect(loadRoutine()).toEqual(next);
  });

  it("returns null when nothing was stored yet", () => {
    expect(loadRoutine()).toBeNull();
    expect(loadPrefs()).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Corrupted JSON -> null, no crash
// ---------------------------------------------------------------------------

describe("Corrupted storage resolves to null", () => {
  it("returns null for unparseable routine JSON", () => {
    window.localStorage.setItem(ROUTINE_KEY, "{ not valid json");
    expect(() => loadRoutine()).not.toThrow();
    expect(loadRoutine()).toBeNull();
  });

  it("returns null for JSON that parses but is not a routine shape", () => {
    window.localStorage.setItem(ROUTINE_KEY, JSON.stringify({ nope: true }));
    expect(loadRoutine()).toBeNull();
  });

  it("returns null for unparseable prefs JSON", () => {
    window.localStorage.setItem(PREFS_KEY, "42");
    expect(() => loadPrefs()).not.toThrow();
    expect(loadPrefs()).toBeNull();
  });

  it("returns null for JSON that parses but is not a prefs shape", () => {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify({ random: "value" }));
    expect(loadPrefs()).toBeNull();
  });

  it("returns null for a routine with a wrong-typed but parseable day (days[].exercises is a string)", () => {
    window.localStorage.setItem(
      ROUTINE_KEY,
      JSON.stringify({
        days: [
          { dayIndex: 0, label: "Pecho", training: true, exercises: "nope" },
        ],
        meta: { split: "ppl", daysPerWeek: 3, seed: 7 },
      })
    );
    expect(loadRoutine()).toBeNull();
  });

  it("returns null for a routine with a wrong-typed exercise inside a valid day", () => {
    window.localStorage.setItem(
      ROUTINE_KEY,
      JSON.stringify({
        days: [
          {
            dayIndex: 0,
            label: "Pecho",
            training: true,
            exercises: [{ exerciseId: "chest_press", esName: "Pecho", sets: "many", reps: 12 }],
          },
        ],
        meta: { split: "ppl", daysPerWeek: 3, seed: 7 },
      })
    );
    expect(loadRoutine()).toBeNull();
  });

  it("returns null for prefs with a wrong-typed but parseable field (priority is a string)", () => {
    window.localStorage.setItem(
      PREFS_KEY,
      JSON.stringify({ ...PREFS_FIXTURE, priority: "chest" })
    );
    expect(loadPrefs()).toBeNull();
  });

  it("returns null for prefs with a wrong-typed holidayWeekdays field", () => {
    window.localStorage.setItem(
      PREFS_KEY,
      JSON.stringify({ ...PREFS_FIXTURE, holidayWeekdays: "wed" })
    );
    expect(loadPrefs()).toBeNull();
  });

  it("returns null for prefs with a wrong-typed groupByMuscle field", () => {
    window.localStorage.setItem(
      PREFS_KEY,
      JSON.stringify({ ...PREFS_FIXTURE, groupByMuscle: "yes" })
    );
    expect(loadPrefs()).toBeNull();
  });

  it("loads legacy prefs saved before the new fields existed (tolerant, no invalidation)", () => {
    const legacy = {
      daysPerWeek: 3,
      split: "ppl",
      priority: [],
      maxSetsPerDay: 20,
      maxReps: 15,
      gender: "male",
      injuries: [],
      holidays: ["2026-08-20"],
      gymOpenSat: true,
      gymOpenSun: false,
      seed: 1,
    };
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(legacy));
    expect(() => loadPrefs()).not.toThrow();
    const loaded = loadPrefs();
    expect(loaded).not.toBeNull();
    // Los campos nuevos se omiten; el consumidor usa defaults (?? false / ?? []).
    const asRecord = loaded as unknown as Record<string, unknown>;
    expect(asRecord.holidayWeekdays).toBeUndefined();
    expect(asRecord.groupByMuscle).toBeUndefined();
  });

  it("an invalid stored routine does not poison a subsequent valid save", () => {
    window.localStorage.setItem(ROUTINE_KEY, "garbage");
    expect(loadRoutine()).toBeNull();
    saveRoutine(ROUTINE_FIXTURE);
    expect(loadRoutine()).toEqual(ROUTINE_FIXTURE);
  });
});

// ---------------------------------------------------------------------------
// Blocked ids persist across reloads
// ---------------------------------------------------------------------------

describe("Blocked ids persist across reloads", () => {
  it("saveBlockedIds -> loadBlockedIds returns the same list", () => {
    saveBlockedIds(["ex-1", "ex-2"]);
    expect(loadBlockedIds()).toEqual(["ex-1", "ex-2"]);
  });

  it("returns an empty list when nothing was stored yet", () => {
    expect(loadBlockedIds()).toEqual([]);
  });

  it("a later save overwrites the earlier stored list", () => {
    saveBlockedIds(["ex-1"]);
    saveBlockedIds(["ex-1", "ex-2"]);
    expect(loadBlockedIds()).toEqual(["ex-1", "ex-2"]);
  });
});

// ---------------------------------------------------------------------------
// Corrupt blocked storage resolves to empty, no crash
// ---------------------------------------------------------------------------

describe("Corrupt storage resolves to empty", () => {
  it("returns [] for unparseable JSON without throwing", () => {
    window.localStorage.setItem(BLOCKED_KEY, "{ not valid json");
    expect(() => loadBlockedIds()).not.toThrow();
    expect(loadBlockedIds()).toEqual([]);
  });

  it("returns [] for JSON that parses but is an object", () => {
    window.localStorage.setItem(BLOCKED_KEY, JSON.stringify({ nope: true }));
    expect(loadBlockedIds()).toEqual([]);
  });

  it("returns [] for a numeric array", () => {
    window.localStorage.setItem(BLOCKED_KEY, JSON.stringify([1, 2, 3]));
    expect(loadBlockedIds()).toEqual([]);
  });

  it("returns [] for a mixed array containing non-strings", () => {
    window.localStorage.setItem(BLOCKED_KEY, JSON.stringify(["ex-1", 42]));
    expect(loadBlockedIds()).toEqual([]);
  });

  it("an invalid stored blocklist does not poison a subsequent valid save", () => {
    window.localStorage.setItem(BLOCKED_KEY, "garbage");
    expect(loadBlockedIds()).toEqual([]);
    saveBlockedIds(["ex-1"]);
    expect(loadBlockedIds()).toEqual(["ex-1"]);
  });
});