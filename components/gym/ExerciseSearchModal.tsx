"use client";

// components/gym/ExerciseSearchModal.tsx
// Búsqueda de ejercicios sobre el catálogo LOCAL (lib/gym/data/catalog.json — 654
// ejercicios, sin red ni ExerciseDB). Filtra por nombre (esName del overlay en
// español preferido), name crudo y músculos primarios (raw + etiqueta ES), todo
// case-insensitive. Al seleccionar construye el RoutineExercise con
// catalogExerciseToRoutine y llama onAdd — el modal se cierra. Hint de empty state y
// error state. El catálogo + overlay se importan dinámicamente al abrir para no
// inflar el bundle principal (mismo patrón que use-gym-routine).

import { useEffect, useMemo, useRef, useState } from "react";
import type { Exercise, OverlayEntry, RoutineExercise } from "@/lib/gym/types";
import { catalogExerciseToRoutine } from "@/lib/gym/edits";
import { muscleDisplayFor } from "@/lib/gym/muscles";
import { collapseReps } from "@/lib/gym/reps";
import styles from "./ExerciseSearchModal.module.css";

type CatalogData = { catalog: Exercise[]; overlay: OverlayEntry[] };

const MAX_RESULTS = 50;

export default function ExerciseSearchModal({
  dayLabel,
  onClose,
  onAdd,
}: {
  dayLabel: string;
  onClose: () => void;
  onAdd: (exercise: RoutineExercise) => void;
}) {
  const [data, setData] = useState<CatalogData | null>(null);
  const [error, setError] = useState(false);
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  // Carga perezosa del catálogo + overlay, disparada solo al abrir el modal.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [{ default: catalog }, { default: overlay }] = await Promise.all([
          import("@/lib/gym/data/catalog.json"),
          import("@/lib/gym/data/overlay.json"),
        ]);
        if (cancelled) return;
        setData({
          catalog: catalog as Exercise[],
          overlay: overlay as OverlayEntry[],
        });
      } catch {
        if (!cancelled) setError(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Cerrar con Escape + foco inicial en el input.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    inputRef.current?.focus();
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  const results = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    let list = data.catalog;
    if (q) {
      list = list.filter((ex) => {
        const esName = (ex.esName ?? "").toLowerCase();
        const raw = ex.name.toLowerCase();
        const muscles = ex.primaryMuscles
          .map((m) => `${m} ${muscleDisplayFor(m).label}`)
          .join(" ")
          .toLowerCase();
        return esName.includes(q) || raw.includes(q) || muscles.includes(q);
      });
    }
    return list.slice(0, MAX_RESULTS);
  }, [data, query]);

  const muscleLabel = (ex: Exercise): string => {
    const raw = ex.primaryMuscles[0];
    return raw ? muscleDisplayFor(raw).label : "Sin grupo";
  };

  return (
    <div
      onClick={onClose}
      className={styles.overlay}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={styles.modal}
      >
        {/* Header */}
        <div
          className={styles.header}
        >
          <h3 className={styles.title}>
            Agregar ejercicio · {dayLabel}
          </h3>
          <button
            onClick={onClose}
            aria-label="Cerrar"
            className={styles.closeBtn}
          >
            ✕
          </button>
        </div>

        {/* Search input */}
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar por nombre o músculo..."
          aria-label="Buscar ejercicio"
          className={styles.searchInput}
        />

        {/* States */}
        {error ? (
          <div className={styles.stateError}>
            No se pudo cargar el catálogo local.
          </div>
        ) : data === null ? (
          <div className={styles.stateLoading}>
            Cargando catálogo...
          </div>
        ) : (
          <div
            className={styles.results}
          >
            {results.length === 0 ? (
              <div
                className={styles.emptyState}
              >
                Sin resultados para «{query.trim()}». Probá con otro nombre o músculo.
              </div>
            ) : (
              results.map((ex) => (
                <button
                  key={ex.id}
                  onClick={() => {
                    onAdd(catalogExerciseToRoutine(ex, data.overlay));
                    onClose();
                  }}
                  className={styles.resultItem}
                >
                  <span className={styles.resultName}>
                    {ex.esName ?? ex.name}
                  </span>
                  <span className={styles.resultMeta}>
                    {ex.sets ?? 3} × {collapseReps(ex.reps ?? "8")} · {muscleLabel(ex)}
                  </span>
                </button>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}