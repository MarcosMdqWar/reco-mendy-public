// lib/gym/storage.ts
// Persistencia en localStorage para la rutina de gimnasio + preferencias.
// Sigue lib/countries.ts:57-85: todo acceso está
// envuelto en try/catch con guard de `typeof window`, y el JSON corrupto
// resuelve a null para que la UI caiga al formulario de configuración.

import type { Routine, WorkoutPreferences } from "./types";

export const ROUTINE_KEY = "reco-mendy-gym-routine";
export const PREFS_KEY = "reco-mendy-gym-prefs";
export const BLOCKED_KEY = "reco-mendy-gym-blocked";

function isRoutineExercise(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const e = value as Record<string, unknown>;
  return (
    typeof e.exerciseId === "string" &&
    typeof e.esName === "string" &&
    typeof e.sets === "number" &&
    typeof e.reps === "string" &&
    Array.isArray(e.primaryMuscles) &&
    Array.isArray(e.instructions)
  );
}

function isRoutineDay(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const d = value as Record<string, unknown>;
  return (
    typeof d.dayIndex === "number" &&
    typeof d.label === "string" &&
    typeof d.training === "boolean" &&
    Array.isArray(d.exercises) &&
    d.exercises.every(isRoutineExercise)
  );
}

function isRoutineShape(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const obj = value as Record<string, unknown>;
  if (!Array.isArray(obj.days) || !obj.days.every(isRoutineDay)) return false;
  if (typeof obj.meta !== "object" || obj.meta === null) return false;
  const meta = obj.meta as Record<string, unknown>;
  return (
    typeof meta.split === "string" &&
    typeof meta.daysPerWeek === "number" &&
    typeof meta.seed === "number"
  );
}

function isStringArray(value: unknown): boolean {
  return Array.isArray(value) && value.every((v) => typeof v === "string");
}

function isNumberArray(value: unknown): boolean {
  return Array.isArray(value) && value.every((v) => typeof v === "number");
}

// Campos opcionales: prefs viejas guardadas sin las mejoras cargan igual y las
// nuevas entradas se tratan como false / [] en el consumidor (?? / ?? []).
function optionalNumberArray(value: unknown): boolean {
  return value === undefined || isNumberArray(value);
}

function optionalBoolean(value: unknown): boolean {
  return value === undefined || typeof value === "boolean";
}

function isPrefsShape(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const obj = value as Record<string, unknown>;
  return (
    typeof obj.daysPerWeek === "number" &&
    typeof obj.split === "string" &&
    isStringArray(obj.priority) &&
    typeof obj.maxSetsPerDay === "number" &&
    typeof obj.maxReps === "number" &&
    Array.isArray(obj.injuries) &&
    typeof obj.gymOpenSat === "boolean" &&
    typeof obj.gymOpenSun === "boolean" &&
    typeof obj.seed === "number" &&
    optionalNumberArray(obj.holidayWeekdays) &&
    optionalBoolean(obj.groupByMuscle)
  );
}

function readJSON<T>(key: string, isShape: (value: unknown) => boolean): T | null {
  try {
    if (typeof window === "undefined") return null;
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isShape(parsed) ? (parsed as T) : null;
  } catch {
    return null;
  }
}

function writeJSON(key: string, value: unknown): void {
  try {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // localStorage puede estar bloqueado (modo privado) — ignorar silenciosamente
  }
}

export function loadRoutine(): Routine | null {
  return readJSON<Routine>(ROUTINE_KEY, isRoutineShape);
}

export function saveRoutine(routine: Routine): void {
  writeJSON(ROUTINE_KEY, routine);
}

export function loadPrefs(): WorkoutPreferences | null {
  return readJSON<WorkoutPreferences>(PREFS_KEY, isPrefsShape);
}

export function savePrefs(prefs: WorkoutPreferences): void {
  writeJSON(PREFS_KEY, prefs);
}

// Lista de ejercicios bloqueados: array de ids persistido como
// JSON bajo BLOCKED_KEY. Reusa el guard isStringArray existente (líneas 50-52) —
// un valor corrupto (no-array o con entradas no-string) resuelve a [] sin lanzar.
// La lista sobrevive recargas.
export function loadBlockedIds(): string[] {
  return readJSON<string[]>(BLOCKED_KEY, isStringArray) ?? [];
}

export function saveBlockedIds(ids: string[]): void {
  writeJSON(BLOCKED_KEY, ids);
}