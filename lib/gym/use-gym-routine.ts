// lib/gym/use-gym-routine.ts
// Hook que posee el estado de rutina de gimnasio + preferencias, espejo de lib/use-lists.ts
// (useState + useEffect + useCallback). Lee los datos guardados post-mount para que la UI
// renderice primero un skeleton neutro — sin mismatch de hidratación.
// Catalog + overlay se importan dinámicamente en el momento de generar para mantener los
// ~770KB de datos JSON fuera del bundle principal (decisión: envío de Catalog → import dinámico).

import { useCallback, useEffect, useRef, useState } from "react";
import type { Exercise, OverlayEntry, Routine, WorkoutPreferences } from "./types";
import {
  loadBlockedIds,
  loadPrefs,
  loadRoutine,
  ROUTINE_KEY,
  saveBlockedIds,
  savePrefs,
  saveRoutine,
} from "./storage";
import { generate as generateRoutine } from "./engine";
import { adjust } from "./holidays";
import { countExcluded } from "./injuries";
import { overlayFor } from "./exercises";

export function useGymRoutine() {
  const [routine, setRoutine] = useState<Routine | null>(null);
  const [prefs, setPrefs] = useState<WorkoutPreferences | null>(null);
  const [loading, setLoading] = useState(true);
  const [excludedCount, setExcludedCount] = useState(0);
  const [blockedIds, setBlockedIds] = useState<string[]>([]);
  const [blockedEntries, setBlockedEntries] = useState<{ id: string; esName: string }[]>([]);
// Espejo sincrónico del estado de bloqueo: toggleBlocked lo actualiza ANTES de
// regenerar, de modo que generate() lea la lista fresca sin carrera de closures.
  const blockedRef = useRef<string[]>([]);

// Lectura post-mount — storage.ts ya protege con `typeof window`, y el SSR
// renderiza el skeleton mientras este effect se resuelve.
  useEffect(() => {
    const loadedBlocked = loadBlockedIds();
    blockedRef.current = loadedBlocked;
    setBlockedIds(loadedBlocked);
    setRoutine(loadRoutine());
    setPrefs(loadPrefs());
    setLoading(false);
  }, []);

  const generate = useCallback(async (nextPrefs: WorkoutPreferences) => {
    setLoading(true);
    try {
      const [{ default: catalog }, { default: overlay }] = await Promise.all([
        import("@/lib/gym/data/catalog.json"),
        import("@/lib/gym/data/overlay.json"),
      ]);
// El catálogo se filtra ANTES del engine — los ids bloqueados nunca llegan a
// generateRoutine (ni resucitan entre generaciones). Se lee del ref
// sincrónico, no del estado, para que toggleBlocked->regenerate vea la lista nueva.
      const blocked = new Set(blockedRef.current);
      const filtered = (catalog as Exercise[]).filter((e) => !blocked.has(e.id));
      const generated = generateRoutine(nextPrefs, filtered, overlay as OverlayEntry[]);
      const routine = adjust(
        generated,
        nextPrefs.holidayWeekdays,
        {
          sat: nextPrefs.gymOpenSat,
          sun: nextPrefs.gymOpenSun,
        },
        nextPrefs.priority,
      );
      saveRoutine(routine);
      savePrefs(nextPrefs);
      setRoutine(routine);
      setPrefs(nextPrefs);
    } finally {
      setLoading(false);
    }
  }, []);

// El ÚNICO camino de regeneración (variedad): incrementar el seed y volver a
// ejecutar el engine puro. Mismos topes de volumen, distinto orden de ejercicios.
  const regenerate = useCallback(async () => {
    if (!prefs) return;
    const next = { ...prefs, seed: prefs.seed + 1 };
    await generate(next);
  }, [prefs, generate]);

// Actualiza la rutina en estado y la persiste.
// swapDayContents se compone en GymPage: el hook expone el setter genérico.
  const updateRoutine = useCallback((next: Routine) => {
    setRoutine(next);
    saveRoutine(next);
  }, []);

// Efecto perezoso ÚNICO: excludedCount (solo lesiones, independiente del
// blocklist) + blockedEntries (ids con esName vía overlayFor; fallback al id crudo).
// Keyed en [prefs, blockedIds] para cubrir rutinas guardadas Y recién generadas con
// un solo camino de código; ambos imports dinámicos quedan cacheados por el bundler.
  useEffect(() => {
    if (!prefs) return;
    let cancelled = false;
    (async () => {
      try {
        const [{ default: catalog }, { default: overlay }] = await Promise.all([
          import("@/lib/gym/data/catalog.json"),
          import("@/lib/gym/data/overlay.json"),
        ]);
        if (cancelled) return;
        setExcludedCount(countExcluded(catalog as Exercise[], prefs.injuries));
        setBlockedEntries(
          blockedIds.map((id) => {
            const entry = overlayFor(id, overlay as OverlayEntry[]);
            return { id, esName: entry?.esName ?? id };
          }),
        );
      } catch {
        if (!cancelled) {
          setExcludedCount(0);
          setBlockedEntries(blockedIds.map((id) => ({ id, esName: id })));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [prefs, blockedIds]);

// Bloquea/desbloquea un ejercicio: actualiza estado + ref +
// storage; si hay rutina, la regenera para que el ejercicio bloqueado desaparezca
// (ningún día se queda corto). Desbloquear NO regenera (vuelve en
// la próxima regeneración manual). El ref sincrónico evita la carrera entre el
// toggle y la lectura de generate().
  const toggleBlocked = useCallback(
    async (id: string) => {
      const wasBlocked = blockedRef.current.includes(id);
      const next = wasBlocked
        ? blockedRef.current.filter((x) => x !== id)
        : [...blockedRef.current, id];
      blockedRef.current = next;
      setBlockedIds(next);
      saveBlockedIds(next);
// Solo el BLOQUEO regenera (ningún día se queda corto).
// Desbloquear NO auto-regenera — el ejercicio vuelve al pool en la próxima
// regeneración manual. El ref ya quedó actualizado sincrónicamente arriba.
      if (!wasBlocked && routine) await regenerate();
    },
    [routine, regenerate],
  );

  const clear = useCallback(() => {
    try {
      if (typeof window !== "undefined") {
        window.localStorage.removeItem(ROUTINE_KEY);
      }
    } catch {
      // localStorage puede estar bloqueado (modo privado) — ignorar silenciosamente
    }
    setRoutine(null);
  }, []);

  return {
    routine,
    prefs,
    loading,
    generate,
    regenerate,
    updateRoutine,
    excludedCount,
    blockedIds,
    blockedEntries,
    toggleBlocked,
    clear,
  };
}