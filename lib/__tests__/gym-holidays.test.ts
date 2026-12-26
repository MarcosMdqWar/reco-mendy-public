// lib/__tests__/gym-holidays.test.ts
// Tests for lib/gym/holidays.ts.
//
// Fixtures are hand-built Routine objects (deterministic control over day
// totals and muscle layout). Holidays are WEEKDAY INDEXES (0=Monday .. 6=Sunday):
// the user picks a day of the week, not a date, and that day is always rest.

import { describe, it, expect } from "vitest";
import { adjust } from "@/lib/gym/holidays";
import type { Routine, RoutineDay, RoutineExercise, SplitType } from "@/lib/gym/types";

// ---------------------------------------------------------------------------
// Fixture helpers
// ---------------------------------------------------------------------------

function ex(id: string, sets: number, muscles: string[]): RoutineExercise {
  return {
    exerciseId: id,
    esName: id.replaceAll("_", " "),
    sets,
    reps: "8-12",
    primaryMuscles: [...muscles],
    equipment: null,
    instructions: ["Do it."],
  };
}

function day(
  dayIndex: number,
  label: string,
  training: boolean,
  exercises: RoutineExercise[] = [],
): RoutineDay {
  return { dayIndex, label, training, exercises: [...exercises] };
}

function buildRoutine(
  split: SplitType,
  daysPerWeek: number,
  trainingDays: RoutineDay[],
  seed = 1,
): Routine {
  const days: RoutineDay[] = [];
  for (let i = 0; i < 7; i++) {
    const t = trainingDays.find((d) => d.dayIndex === i);
    days.push(t ?? day(i, "Descanso", false));
  }
  return { days, meta: { split, daysPerWeek, seed } };
}

function totalSets(d: RoutineDay): number {
  return d.exercises.reduce((sum, e) => sum + e.sets, 0);
}

function weeklySets(r: Routine): number {
  return r.days.reduce((sum, d) => sum + totalSets(d), 0);
}

function exerciseIds(r: Routine): string[] {
  return r.days.flatMap((d) => d.exercises.map((e) => e.exerciseId));
}

// ---------------------------------------------------------------------------
// 15% margin redistribution in Pase 2
// ---------------------------------------------------------------------------

describe("Margin redistribution in distribute (Pase 2)", () => {
  // cap = max day total = 10 (Mon holiday session). Tue/Wed carry 7 sets each.
  // Mon's 5 x 2-set session: 2 caben por tope normal, 2 por el margen del 15%
  // (11 <= 11.5), 1 se descarta -> 80% reacomodado, 1 descartado.
  const routine = buildRoutine("ppl", 3, [
    day(0, "Pecho", true, [
      ex("h_1", 2, ["chest"]),
      ex("h_2", 2, ["shoulders"]),
      ex("h_3", 2, ["triceps"]),
      ex("h_4", 2, ["biceps"]),
      ex("h_5", 2, ["back"]),
    ]),
    day(1, "Espalda", true, [
      ex("t_a", 3, ["back"]),
      ex("t_b", 4, ["biceps"]),
    ]),
    day(2, "Pierna", true, [
      ex("t_c", 3, ["quads"]),
      ex("t_d", 4, ["hamstrings"]),
    ]),
  ]);

  it("relocates at least 80% of the holiday session instead of discarding it", () => {
    const adjusted = adjust(routine, [0], { sat: true, sun: true });
    const ids = exerciseIds(adjusted);

    const kept = ["h_1", "h_2", "h_3", "h_4", "h_5"].filter((id) => ids.includes(id));
    expect(kept.length).toBeGreaterThanOrEqual(4); // 4/5 = 80%
    expect(adjusted.discardedExercises).toBeLessThanOrEqual(1);
  });

  it("reports the discarded count only for exercises that fit nowhere", () => {
    const adjusted = adjust(routine, [0], { sat: true, sun: true });
    expect(adjusted.discardedExercises).toBe(1);
    // Weekly volume: 10 (Mon) + 7 (Tue) + 7 (Wed) = 24; se conservan 22 (2 sets descartados).
    expect(weeklySets(adjusted)).toBe(22);
  });
});

// ---------------------------------------------------------------------------
// Rest-day weekday -> no-op
// ---------------------------------------------------------------------------

describe("Rest-day weekday is a no-op", () => {
  const ppl = buildRoutine("ppl", 3, [
    day(0, "Pecho", true, [ex("chest_press", 4, ["chest"])]),
    day(1, "Espalda", true, [ex("lat_pulldown", 4, ["back"])]),
    day(2, "Pierna", true, [ex("squat", 4, ["quads"])]),
  ]);

  it("leaves the routine unchanged for a Thursday (index 3, rest) weekday", () => {
    const adjusted = adjust(ppl, [3], { sat: true, sun: true });
    expect(adjusted).toEqual(ppl);
  });

  it("still no-ops even when the weekday falls on a closed Sunday (index 6)", () => {
    const adjusted = adjust(ppl, [6], { sat: true, sun: false });
    expect(adjusted).toEqual(ppl);
  });

  it("ignores out-of-range weekday indexes entirely", () => {
    expect(adjust(ppl, [7, -1, 99], { sat: true, sun: true })).toEqual(ppl);
  });
});

// ---------------------------------------------------------------------------
// Weekday on a training day shifts to an open adjacent day
// ---------------------------------------------------------------------------

describe("Weekday on a training day shifts to an open adjacent day", () => {
  // Bro 5 days: Fri (index 4) carries the 4-set arms session; Sat/Sun are rest.
  const bro = buildRoutine("bro", 5, [
    day(0, "Pecho", true, [ex("bench", 2, ["chest"])]),
    day(1, "Espalda", true, [ex("row", 2, ["back"])]),
    day(2, "Hombros", true, [ex("ohp", 2, ["shoulders"])]),
    day(3, "Pierna", true, [ex("squat", 2, ["quads"])]),
    day(4, "Brazos", true, [ex("biceps_curl", 2, ["biceps"]), ex("forearm_curl", 2, ["forearms"])]),
  ]);

  it("moves Friday's (index 4) session to Saturday when the gym is open", () => {
    const adjusted = adjust(bro, [4], { sat: true, sun: true });

    expect(adjusted.days[4].training).toBe(false);
    expect(adjusted.days[4].label).toBe("Descanso");
    expect(adjusted.days[4].exercises).toEqual([]);

    expect(adjusted.days[5].training).toBe(true);
    expect(adjusted.days[5].label).toBe("Brazos");
    expect(adjusted.days[5].exercises).toEqual([
      ex("biceps_curl", 2, ["biceps"]),
      ex("forearm_curl", 2, ["forearms"]),
    ]);
    expect(weeklySets(adjusted)).toBe(weeklySets(bro));
  });

  it("does not shift to a closed Saturday; the session is distributed instead", () => {
    const adjusted = adjust(bro, [4], { sat: false, sun: true });

    expect(adjusted.days[4].training).toBe(false);
    expect(adjusted.days[5].training).toBe(false); // still rest, not used

    // Friday's exercises landed on Mon and Tue (greedy, most room first);
    // each day keeps its own existing exercise too.
    expect(adjusted.days[0].exercises.map((e) => e.exerciseId)).toContain("biceps_curl");
    expect(adjusted.days[1].exercises.map((e) => e.exerciseId)).toContain("forearm_curl");

    for (const d of adjusted.days) expect(totalSets(d)).toBeLessThanOrEqual(4);
    expect(weeklySets(adjusted)).toBe(weeklySets(bro));
  });
});

// ---------------------------------------------------------------------------
// No open adjacent day -> distribute, cap, Full Body no repeats
// ---------------------------------------------------------------------------

describe("Distribution without an open adjacent day", () => {
  it("PPL: distributes the missed session across remaining training days, cap respected", () => {
    const ppl = buildRoutine("ppl", 3, [
      day(0, "Pecho", true, [
        ex("chest_press", 4, ["chest"]),
        ex("shoulder_press", 3, ["shoulders"]),
        ex("triceps_ext", 2, ["triceps"]),
      ]),
      day(1, "Espalda", true, [ex("lat_pulldown", 3, ["back"]), ex("biceps_curl", 2, ["biceps"])]),
      day(2, "Pierna", true, [ex("squat", 3, ["quads"])]),
    ]);
    // Monday (index 0) has no adjacent open non-training day: Sun is out of
    // week and Tue trains.
    const adjusted = adjust(ppl, [0], { sat: true, sun: true });

    expect(adjusted.days[0].training).toBe(false);
    for (const d of adjusted.days) expect(totalSets(d)).toBeLessThanOrEqual(9);
    // Weekly volume preserved: 9 (Mon) + 5 (Tue) + 3 (Wed) = 17.
    expect(weeklySets(adjusted)).toBe(17);

    const ids = exerciseIds(adjusted);
    expect(ids).toContain("chest_press");
    expect(ids).toContain("shoulder_press");
    expect(ids).toContain("triceps_ext");
  });

  it("Full Body: never repeats a muscle group on a day that already trains it", () => {
    const fb = buildRoutine("full-body", 3, [
      day(0, "Full Body", true, [ex("chest_press", 3, ["chest"]), ex("lat_pulldown", 3, ["back"])]),
      day(1, "Full Body", true, [ex("chest_fly", 2, ["chest"]), ex("barbell_row", 2, ["back"])]),
      day(2, "Full Body", true, [ex("push_up", 2, ["chest"]), ex("db_row", 2, ["back"])]),
    ]);
    const adjusted = adjust(fb, [0], { sat: true, sun: true });

    expect(adjusted.days[0].training).toBe(false);
    // Every remaining day trains chest+back, so Mon's session cannot be placed
    // without repeating a muscle — the recovery rule wins over volume.
    for (const d of adjusted.days) {
      const muscles = d.exercises.flatMap((e) => e.primaryMuscles);
      expect(new Set(muscles).size, `day ${d.dayIndex}`).toBe(muscles.length);
      expect(totalSets(d)).toBeLessThanOrEqual(6);
    }
    expect(adjusted.days[1]).toEqual(fb.days[1]);
    expect(adjusted.days[2]).toEqual(fb.days[2]);
    expect(exerciseIds(adjusted)).not.toContain("chest_press");
    expect(exerciseIds(adjusted)).not.toContain("lat_pulldown");
  });
});

// ---------------------------------------------------------------------------
// Two weekdays same week, both handled, volume preserved
// ---------------------------------------------------------------------------

describe("Two rest weekdays in the same week", () => {
  it("shifts the later session and distributes the earlier one, preserving volume", () => {
    const ppl = buildRoutine("ppl", 3, [
      day(0, "Pecho", true, [ex("chest_press", 8, ["chest"])]),
      day(1, "Espalda", true, [ex("lat_pulldown", 2, ["back"]), ex("biceps_curl", 2, ["biceps"])]),
      day(2, "Pierna", true, [ex("squat", 4, ["quads"])]),
    ]);
    // Tue (index 1) + Wed (index 2) are both rest weekdays.
    const adjusted = adjust(ppl, [1, 2], { sat: true, sun: true });

    expect(adjusted.days[1].training).toBe(false);
    expect(adjusted.days[2].training).toBe(false);

    // Wed's session shifted to Thu; Tue's session distributed into Thu too.
    expect(adjusted.days[3].training).toBe(true);
    expect(adjusted.days[3].label).toBe("Pierna");
    expect(totalSets(adjusted.days[3])).toBe(8);

    for (const d of adjusted.days) expect(totalSets(d)).toBeLessThanOrEqual(8);
    // 8 (Mon) + 4 (Tue) + 4 (Wed) = 16, all preserved across Mon + Thu.
    expect(weeklySets(adjusted)).toBe(16);
  });
});

// ---------------------------------------------------------------------------
// Explicit priority in collapse (Pase 3)
// ---------------------------------------------------------------------------

describe("Explicit priority in collapse (Pase 3)", () => {
  // Mon + Tue holidays leave only Wed (index 2) -> collapse into one day.
  // Chest domina el volumen (15 vs 1); sin prioridad explícita glutes/hamstrings
  // se tratan como no prioritarios y se descartan al pasarse del tope (cap = 6).
  const routine = buildRoutine("ppl", 3, [
    day(0, "Pecho", true, [
      ex("chest_press_a", 5, ["chest"]),
      ex("glute_ex", 1, ["glutes"]),
    ]),
    day(1, "Espalda", true, [
      ex("chest_press_b", 5, ["chest"]),
      ex("ham_ex", 1, ["hamstrings"]),
    ]),
    day(2, "Pierna", true, [ex("chest_press_c", 5, ["chest"])]),
  ]);

  it("keeps glutes/hamstrings even over cap when priority is explicit", () => {
    const adjusted = adjust(routine, [0, 1], { sat: true, sun: true }, ["glutes", "hamstrings"]);
    const ids = exerciseIds(adjusted);

    expect(adjusted.days.filter((d) => d.training).length).toBe(1);
    expect(ids).toContain("glute_ex");
    expect(ids).toContain("ham_ex");
  });

  it("drops them when priority is empty (volume fallback considers chest dominant)", () => {
    const adjusted = adjust(routine, [0, 1], { sat: true, sun: true });
    const ids = exerciseIds(adjusted);

    expect(ids).not.toContain("glute_ex");
    expect(ids).not.toContain("ham_ex");
  });
});

// ---------------------------------------------------------------------------
// Week with a single training day -> re-fit, priority never dropped
// ---------------------------------------------------------------------------

describe("Single training day re-fit", () => {
  it("fits ALL exercises into the one remaining day, dropping only non-priority", () => {
    // Chest is the clear priority muscle (12 weekly sets vs 4 for the rest).
    const ppl = buildRoutine("ppl", 3, [
      day(0, "Pecho", true, [
        ex("chest_press_a", 4, ["chest"]),
        ex("shoulder_press", 4, ["shoulders"]),
        ex("triceps_ext", 4, ["triceps"]),
      ]),
      day(1, "Espalda", true, [
        ex("chest_press_b", 4, ["chest"]),
        ex("lat_pulldown", 4, ["back"]),
        ex("biceps_curl", 4, ["biceps"]),
      ]),
      day(2, "Pierna", true, [
        ex("chest_press_c", 4, ["chest"]),
        ex("squat", 4, ["quads"]),
        ex("calf_raise", 4, ["calves"]),
      ]),
    ]);
    // Mon + Tue rest weekdays leave only Wed (index 2) training.
    const adjusted = adjust(ppl, [0, 1], { sat: true, sun: true });

    expect(adjusted.days[0].training).toBe(false);
    expect(adjusted.days[1].training).toBe(false);
    expect(adjusted.days[2].training).toBe(true);

    // Cap = 12 (max original day total). All three chest exercises fit.
    expect(totalSets(adjusted.days[2])).toBe(12);
    const ids = exerciseIds(adjusted);
    expect(ids).toContain("chest_press_a");
    expect(ids).toContain("chest_press_b");
    expect(ids).toContain("chest_press_c");

    // Non-priority exercises dropped once the cap is hit.
    for (const id of ["shoulder_press", "triceps_ext", "lat_pulldown", "biceps_curl", "squat", "calf_raise"]) {
      expect(ids).not.toContain(id);
    }

    for (const d of adjusted.days) expect(totalSets(d)).toBeLessThanOrEqual(12);
  });
});