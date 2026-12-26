"use client";

// components/gym/GymPage.tsx
// Orquestador de la card Gym. Consume useGymRoutine().
// skeleton neutro mientras carga, WeekView cuando existe una rutina (con el
// ExerciseModal conectado al ejercicio seleccionado), GymConfigForm en caso contrario.
// El estado se eleva vía el hook — props hacia abajo, callbacks hacia arriba. Textos de
// UI en español neutro; estilos en GymPage.module.css.
//
// Decisión de "Editar preferencias": un flag local `editing` muestra el formulario sobre
// la rutina existente SIN llamar a clear(), de modo que una rutina guardada solo se
// reemplaza cuando el usuario envía nuevas preferencias. "Borrar
// rutina" llama a clear() para eliminar la rutina guardada.

import { useCallback, useState } from "react";
import { useGymRoutine } from "@/lib/gym/use-gym-routine";
import { swapDayContents } from "@/lib/gym/reorder";
import {
  addExerciseToDay,
  moveExercise,
  moveExerciseToIndex,
  removeExercise,
  reorderExercise,
  updateExerciseSetsReps,
} from "@/lib/gym/edits";
import { findAlternative, replaceExercise } from "@/lib/gym/replace";
import { applyInjuries } from "@/lib/gym/injuries";
import { collapseReps } from "@/lib/gym/reps";
import type { Exercise, RoutineExercise } from "@/lib/gym/types";
import GymConfigForm from "./GymConfigForm";
import WeekView from "./WeekView";
import ExerciseModal from "./ExerciseModal";
import styles from "./GymPage.module.css";

export default function GymPage() {
  const {
    routine,
    prefs,
    loading,
    generate,
    regenerate,
    clear,
    updateRoutine,
    excludedCount,
    blockedIds,
    blockedEntries,
    toggleBlocked,
  } = useGymRoutine();
  const [editing, setEditing] = useState(false);
  const [selectedExercise, setSelectedExercise] = useState<RoutineExercise | null>(null);
  const [lastReplacedId, setLastReplacedId] = useState<string | null>(null);

// C: composición del swap — swapDayContents (puro, clona) + updateRoutine
// (setRoutine + saveRoutine). El hook expone el setter genérico.
  const handleSwapDay = useCallback(
    (a: number, b: number) => {
      if (!routine) return;
      updateRoutine(swapDayContents(routine, a, b));
    },
    [routine, updateRoutine],
  );

  // Edición de ejercicios: mismas primitivas puras (clonan) + updateRoutine.
  const handleAddExercise = useCallback(
    (dayIndex: number, exercise: RoutineExercise) => {
      if (!routine) return;
      updateRoutine(addExerciseToDay(routine, dayIndex, exercise));
    },
    [routine, updateRoutine],
  );

  const handleRemoveExercise = useCallback(
    (dayIndex: number, exerciseId: string) => {
      if (!routine) return;
      updateRoutine(removeExercise(routine, dayIndex, exerciseId));
    },
    [routine, updateRoutine],
  );

  const handleMoveExercise = useCallback(
    (fromDayIndex: number, toDayIndex: number, exerciseId: string) => {
      if (!routine) return;
      updateRoutine(moveExercise(routine, fromDayIndex, toDayIndex, exerciseId));
    },
    [routine, updateRoutine],
  );

  // Reordenar dentro del mismo día (drop sobre un chip del mismo día).
  const handleReorderExercise = useCallback(
    (dayIndex: number, fromIndex: number, toIndex: number) => {
      if (!routine) return;
      updateRoutine(reorderExercise(routine, dayIndex, fromIndex, toIndex));
    },
    [routine, updateRoutine],
  );

  // Mover entre días insertando en una posición exacta (drop sobre un chip).
  const handleMoveExerciseToIndex = useCallback(
    (fromDayIndex: number, toDayIndex: number, exerciseId: string, toIndex: number) => {
      if (!routine) return;
      updateRoutine(moveExerciseToIndex(routine, fromDayIndex, toDayIndex, exerciseId, toIndex));
    },
    [routine, updateRoutine],
  );

  // ✎ Editar series/repeticiones: primitiva pura updateExerciseSetsReps (clona,
  // clampa sets >= 1 y colapsa reps a valor único) + updateRoutine. Si el modal de
  // detalle muestra el mismo ejercicio, se refleja el cambio ahí también (mismo patrón
  // que el ♻ de replaceExerciseAt).
  const handleUpdateExerciseSets = useCallback(
    (dayIndex: number, exerciseId: string, sets: number, reps: string) => {
      if (!routine) return;
      updateRoutine(updateExerciseSetsReps(routine, dayIndex, exerciseId, sets, reps));
      if (selectedExercise?.exerciseId === exerciseId) {
        setSelectedExercise((cur) => (cur ? { ...cur, sets, reps: collapseReps(reps) } : cur));
      }
    },
    [routine, updateRoutine, selectedExercise],
  );

  // ♻ Buscar alternativa: reemplaza el ejercicio identificado por
  // (dayIndex, exerciseId) por el primer candidato del catálogo que comparte su mismo
  // grupo muscular de display, excluyendo los ids bloqueados, los excluidos por lesiones
  // y los ya usados en el día. El reemplazo hereda sets/reps del ejercicio original
  // (misma carga, mismo slot — la rutina no cambia de volumen). Devuelve true si se
  // aplicó. Lo usan el ♻ del chip de WeekView y, vía handleReplaceExercise, el del modal.
  const replaceExerciseAt = useCallback(
    async (dayIndex: number, exerciseId: string): Promise<boolean> => {
      if (!routine) return false;
      const day = routine.days.find((d) => d.dayIndex === dayIndex);
      if (!day) return false;
      const old = day.exercises.find((e) => e.exerciseId === exerciseId);
      if (!old) return false;
      const [{ default: catalog }] = await Promise.all([
        import("@/lib/gym/data/catalog.json"),
      ]);
      const usedInDay = new Set(day.exercises.map((e) => e.exerciseId));
      const blocked = new Set(blockedIds);
      let pool = (catalog as Exercise[]).filter((e) => !blocked.has(e.id));
      if (prefs?.injuries?.length) pool = applyInjuries(pool, prefs.injuries);
      const alt = findAlternative(old, pool, usedInDay);
      if (!alt) return false;
      const replacement: RoutineExercise = {
        exerciseId: alt.id,
        esName: alt.esName ?? alt.name,
        sets: old.sets,
        reps: old.reps,
        primaryMuscles: [...alt.primaryMuscles],
        equipment: alt.equipment ?? null,
        instructions: [...alt.instructions],
      };
      updateRoutine(replaceExercise(routine, exerciseId, replacement));
      // Si el modal muestra el mismo ejercicio reemplazado, actualizarlo para que siga
      // mostrando la alternativa (el ♻ del modal depende de esta prop para resetearse).
      if (selectedExercise?.exerciseId === exerciseId) setSelectedExercise(replacement);
      // Sweep de DiaTextReveal en el chip (1.5s) + margen; el cleanup evita que una
      // futura remount por otras razones vuelva a reproducir la animación. Se limpia
      // justo después del sweep para que el outline del grupo vuelva rápido.
      setLastReplacedId(replacement.exerciseId);
      setTimeout(
        () => setLastReplacedId((cur) => (cur === replacement.exerciseId ? null : cur)),
        1800,
      );
      return true;
    },
    [routine, updateRoutine, blockedIds, prefs, selectedExercise],
  );

  // Wrapper compatible con el ExerciseModal (onReplace: () => Promise<boolean>): resuelve
  // día + id desde el ejercicio seleccionado y delega en la primitiva genérica.
  const handleReplaceExercise = useCallback(async (): Promise<boolean> => {
    if (!routine || !selectedExercise) return false;
    const day = routine.days.find((d) =>
      d.exercises.some((e) => e.exerciseId === selectedExercise.exerciseId),
    );
    if (!day) return false;
    return replaceExerciseAt(day.dayIndex, selectedExercise.exerciseId);
  }, [routine, selectedExercise, replaceExerciseAt]);

// Skeleton neutro mientras se resuelve la lectura de storage post-mount — el
// formulario nunca parpadea al recargar.
  if (loading) {
    return (
      <div
        className={styles.loading}
      >
        Cargando...
      </div>
    );
  }

  if (routine && !editing) {
    return (
      <div className={styles.wrap}>
        <p
          className={styles.summary}
        >
          Tu rutina · {routine.meta.split.replace("-", " ")} ·{" "}
          {routine.meta.daysPerWeek} días/semana
        </p>

        <WeekView
          routine={routine}
          onOpenExercise={setSelectedExercise}
          onRegenerate={() => regenerate()}
          onEditPrefs={() => setEditing(true)}
          onSwapDay={handleSwapDay}
          onAddExercise={handleAddExercise}
          onRemoveExercise={handleRemoveExercise}
          onMoveExercise={handleMoveExercise}
          onReorderExercise={handleReorderExercise}
          onMoveExerciseToIndex={handleMoveExerciseToIndex}
          excludedCount={excludedCount}
          blockedEntries={blockedEntries}
          onToggleBlock={toggleBlocked}
          groupByMuscle={prefs?.groupByMuscle ?? false}
          onReplaceExercise={replaceExerciseAt}
          onUpdateExerciseSets={handleUpdateExerciseSets}
          lastReplacedId={lastReplacedId}
        />

        <div
          className={styles.clearBar}
        >
          <button
            onClick={() => clear()}
            className={styles.actionBtn}
            style={{ "--btn-color": "#ff4d4f" } as React.CSSProperties}
          >
            Borrar rutina 🗑
          </button>
        </div>

        {selectedExercise && (
          <ExerciseModal
            exercise={selectedExercise}
            onClose={() => setSelectedExercise(null)}
            blockedIds={blockedIds}
            onToggleBlock={toggleBlocked}
            onReplace={handleReplaceExercise}
          />
        )}
      </div>
    );
  }

  return (
    <GymConfigForm
      initialPrefs={prefs}
      onGenerate={(p) => {
        setEditing(false);
        generate(p);
      }}
    />
  );
}