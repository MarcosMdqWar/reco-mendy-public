"use client";

// components/gym/ExerciseModal.tsx
// Modal de detalle de ejercicio. Muestra el nombre en español, etiquetas
// de músculos (primaryMuscles mapeados vía MUSCLE_LABELS_ES a través de la taxonomía
// del engine), equipo (etiqueta genérica en español o crudo), sets x reps, un GIF de
// ExerciseDB perezoso y la lista de instrucciones. Las instrucciones vienen del dataset
// en inglés y se muestran crudas bajo la etiqueta "Instrucciones" — nada se traduce.
// Cae a solo instrucciones cuando el GIF no puede cargarse.
//
// GIF perezoso (sin prefetch): se obtiene solo cuando se abre el modal. Los ids del
// catálogo free-exercise-db usan guiones bajos y darían 400 contra el regex kebab-case
// del proxy, así que el id se resuelve a través del mapa free-exercise-db -> ExerciseDB
// del overlay antes de la solicitud; las entradas sin overlay caen al id
// crudo y degradan con elegancia a solo instrucciones.

import { useEffect, useState } from "react";
import type { OverlayEntry, RoutineExercise } from "@/lib/gym/types";
import { MUSCLE_ES } from "@/lib/gym/muscles";
import { freeExerciseDbImageUrl } from "@/lib/gym/exercises";
import { DiaTextReveal } from "@/components/ui/dia-text-reveal";
import styles from "./ExerciseModal.module.css";

const ACCENT = "#d9e0a0";

const EQUIPMENT_ES: Record<string, string> = {
  "body only": "Peso corporal",
  barbell: "Barra",
  dumbbell: "Mancuernas",
  cable: "Polea",
  machine: "Máquina",
  kettlebell: "Kettlebell",
  "medicine ball": "Balón medicinal",
  "exercise ball": "Balón de estabilidad",
  "ez barbell": "Barra EZ",
  bands: "Bandas elásticas",
  "foam roll": "Foam roller",
  assisted: "Asistido",
  other: "Otro",
};

type GifState = { status: "loading" | "ready" | "error"; gifUrl: string | null };

export default function ExerciseModal({
  exercise,
  onClose,
  blockedIds,
  onToggleBlock,
  onReplace,
}: {
  exercise: RoutineExercise;
  onClose: () => void;
  blockedIds: string[];
  onToggleBlock: (id: string) => void;
  onReplace: () => Promise<boolean>;
}) {
  const [gif, setGif] = useState<GifState>({ status: "loading", gifUrl: null });
  const [replacing, setReplacing] = useState(false);
  // Imágenes estáticas del dataset free-exercise-db (fallback cuando el GIF no está
  // disponible). El dataset suele tener 2 fotos (0.jpg y 1.jpg); cada <img> se
  // oculta con su propio onError si esa foto no existe para el id.
  const STATIC_IMAGE_INDEXES = [0, 1];
  const [hiddenImgs, setHiddenImgs] = useState<number[]>([]);

  const isBlocked = blockedIds.includes(exercise.exerciseId);

  // Cerrar con Escape — mismo patrón que MediaDetailModal.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  // Cuando el ejercicio cambia tras un ♻ (o al abrir el modal con otro ejercicio),
  // se resetea el estado de reemplazo y los fallbacks de imagen para que el GIF y la
  // animación DiaTextReveal arranquen frescos.
  useEffect(() => {
    setReplacing(false);
    setHiddenImgs([]);
  }, [exercise.exerciseId]);

  // Obtención perezosa del GIF, disparada solo al abrir el modal (sin prefetch).
  useEffect(() => {
    setGif({ status: "loading", gifUrl: null });
    let cancelled = false;
    (async () => {
      try {
        const { default: overlay } = await import("@/lib/gym/data/overlay.json");
        const entry = (overlay as OverlayEntry[]).find(
          (o) => o.freeExerciseDbId === exercise.exerciseId
        );
        const proxyId = entry?.exercisedbId ?? exercise.exerciseId;
        const res = await fetch(`/api/gym/exercisedb?id=${proxyId}`);
        const data = await res.json().catch(() => null);
        if (cancelled) return;
        if (!res.ok || !data?.gifUrl) throw new Error("gif unavailable");
        setGif({ status: "ready", gifUrl: data.gifUrl });
      } catch {
        if (!cancelled) setGif({ status: "error", gifUrl: null });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [exercise.exerciseId]);

  const muscles = exercise.primaryMuscles.map((m) => MUSCLE_ES[m] ?? m);
  const equipment = exercise.equipment
    ? EQUIPMENT_ES[exercise.equipment] ?? exercise.equipment
    : null;

  return (
    <div onClick={onClose} className={styles.overlay}>
      <div
        onClick={(e) => e.stopPropagation()}
        className={styles.modal}
      >
        <div
          key={exercise.exerciseId}
          className={styles.scrollArea}
        >
          {/* Header: name + close + replace */}
          <div className={styles.header}>
            <h2 className={styles.title}>
              <DiaTextReveal text={exercise.esName} textColor={ACCENT} />
            </h2>
            <div className={styles.actions}>
              <button
                onClick={onClose}
                aria-label="Cerrar"
                className={styles.closeBtn}
              >
                ✕
              </button>
              <button
                onClick={async () => {
                  setReplacing(true);
                  const replaced = await onReplace();
                  if (!replaced) setReplacing(false);
                }}
                aria-label="Buscar alternativa"
                title="Buscar alternativa"
                disabled={replacing}
                className={styles.replaceBtn}
              >
                ♻
              </button>
            </div>
          </div>

          {/* Lazy GIF / loading spinner / static-image fallback / instructions-only */}
          {gif.status === "loading" && (
            <div className={`spinner-container ${styles.gifSpinner}`}>
              <span className="spinner-icon" />
              <span className={styles.spinnerText}>
                Cargando GIF...
              </span>
            </div>
          )}
          {gif.status === "ready" && gif.gifUrl && (
            <img
              src={gif.gifUrl}
              alt={`${exercise.esName} GIF`}
              className={styles.gif}
            />
          )}
          {gif.status === "error" && (
            <div
              className={styles.staticImages}
            >
              {STATIC_IMAGE_INDEXES.map((idx) =>
                hiddenImgs.includes(idx) ? null : (
                  <img
                    key={idx}
                    src={freeExerciseDbImageUrl(exercise.exerciseId, idx)}
                    alt={exercise.esName}
                    onError={() =>
                      setHiddenImgs((cur) =>
                        cur.includes(idx) ? cur : [...cur, idx]
                      )
                    }
                    className={styles.staticImg}
                  />
                )
              )}
            </div>
          )}

          {/* Sets x reps */}
          <div className={styles.sectionRow}>
            <span
              className={styles.setsBadge}
            >
              {exercise.sets} × {exercise.reps}
            </span>
          </div>

          {/* Muscles */}
          <div className={styles.muscles}>
            {muscles.map((m) => (
              <span
                key={m}
                className={styles.muscle}
              >
                {m}
              </span>
            ))}
          </div>

          {/* Equipment */}
          {equipment && (
            <div className={styles.sectionRow}>
              <span className={styles.metaLabel}>
                EQUIPO{" "}
              </span>
              <span className={styles.metaValue}>{equipment}</span>
            </div>
          )}

          {/* Instructions — English dataset, shown raw (project UI is ES) */}
          {exercise.instructions.length > 0 && (
            <div>
              <p className={styles.instructionsTitle}>
                INSTRUCCIONES
              </p>
              <ol className={styles.instructionsList}>
                {exercise.instructions.map((step, i) => (
                  <li key={i} className={styles.instructionStep}>
                    {step}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>

        {/* Toggle "Bloquear ejercicio" al pie del modal: refleja el estado bloqueado
            y llama onToggleBlock(exerciseId). */}
        <div
          className={styles.footer}
        >
          <button
            onClick={() => onToggleBlock(exercise.exerciseId)}
            data-blocked={isBlocked}
            className={styles.blockBtn}
          >
            {isBlocked ? "Desbloquear ejercicio" : "Bloquear ejercicio"}
          </button>
        </div>
      </div>
    </div>
  );
}