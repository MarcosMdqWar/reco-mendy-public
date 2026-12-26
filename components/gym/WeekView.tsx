"use client";

// components/gym/WeekView.tsx
// Grilla de rutina de 7 días (RF-10). Desktop: una columna por día (Lunes..Domingo);
// móvil: lista apilada. Los días de entrenamiento listan cada ejercicio (esName +
// sets x reps) y abren el ExerciseModal al hacer clic; los días de descanso muestran
// "Descanso" en vertical. Permite agregar, quitar, reordenar y mover ejercicios entre
// días (drag & drop nativo + botones), agrupar por músculo y navegar con flechas.
//
// Layout: el ratio de columnas se lee de la CSS var `--gym-cols` (training más ancho
// que descanso) porque la media query de móvil debe poder sobrescribirlo; el switch
// responsive vive en WeekView.module.css. Fallback: repeat(7, minmax(0,1fr)).
//
// Agrupación: por defecto, corridas contiguas de la etiqueta de display
// (muscleDisplayFor); con "Agrupar ejercicios del mismo músculo" activo, agrupación
// global por etiqueta (lib/gym/grouping.ts). La sub-cabecera muestra "[code] nombre"
// en el color del músculo; sin mapear, etiqueta cruda y color neutro.

import { useMemo, useState } from "react";
import type { Routine, RoutineExercise } from "@/lib/gym/types";
import { groupExercisesFor } from "@/lib/gym/grouping";
import { setsByMuscleGroup } from "@/lib/gym/sets";
import { collapseReps } from "@/lib/gym/reps";
import { DiaTextReveal } from "@/components/ui/dia-text-reveal";
import ExerciseSearchModal from "./ExerciseSearchModal";
import styles from "./WeekView.module.css";

const ACCENT = "#d9e0a0";

const WEEKDAYS_ES = ["LUNES", "MARTES", "MIÉRCOLES", "JUEVES", "VIERNES", "S", "D"];

// Par ←/→ de un día en el strip superior (fuera de la card). Bordes
// deshabilitados: dayIndex 0 sin izquierda, dayIndex 6 sin derecha.
function DayArrows({
  dayIndex,
  onSwapDay,
}: {
  dayIndex: number;
  onSwapDay: (a: number, b: number) => void;
}) {
  return (
    <div className={styles.arrowGroup}>
      <button
        onClick={() => onSwapDay(dayIndex, dayIndex - 1)}
        disabled={dayIndex === 0}
        aria-label={`Mover ${WEEKDAYS_ES[dayIndex]} a la izquierda`}
        className={styles.arrowBtn}
      >
        ↩
      </button>
      <button
        onClick={() => onSwapDay(dayIndex, dayIndex + 1)}
        disabled={dayIndex === 6}
        aria-label={`Mover ${WEEKDAYS_ES[dayIndex]} a la derecha`}
        className={styles.arrowBtn}
      >
        ↪
      </button>
    </div>
  );
}

// Chip de ejercicio con drag nativo + drop target + botón "x" en
// hover. El chip es un div role=button (no un <button>) para poder anidar el "x" como
// <button> real. Como drop target, sobre él se resuelve el índice de inserción: mismo
// día -> reorder (fromIndex -> thisIndex), otro día -> move (insert en thisIndex).
// Nombre con WebkitTextStroke 0.5px del color del grupo (mismo color de su cabecera).
// ♻ en hover: reemplaza el ejercicio vía onReplace (primitiva genérica del GymPage).
// Cuando reveal=true (el id recién llegó de un ♻) el nombre se anima con DiaTextReveal
// una sola vez; el chip remonta por key={exerciseId} así que la animación no se repite.
function ExerciseChip({
  ex,
  color,
  onOpen,
  onRemove,
  onReplace,
  onUpdateSets,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDragLeave,
  onDrop,
  isDropTarget,
  reveal,
}: {
  ex: RoutineExercise;
  color: string;
  onOpen: () => void;
  onRemove: () => void;
  onReplace: () => Promise<boolean>;
  onUpdateSets: (sets: number, reps: string) => void;
  onDragStart: (e: React.DragEvent) => void;
  onDragEnd: () => void;
  onDragOver: (e: React.DragEvent) => void;
  onDragLeave: () => void;
  onDrop: (e: React.DragEvent) => void;
  isDropTarget: boolean;
  reveal: boolean;
}) {
  const [hover, setHover] = useState(false);
  const [replacing, setReplacing] = useState(false);
  // Botón ✎: modal de edición de series/repeticiones.
  const [editingSetsReps, setEditingSetsReps] = useState(false);
  const [draftSets, setDraftSets] = useState(ex.sets);
  const [draftReps, setDraftReps] = useState(ex.reps);

  // Abre el editor resincronizando los drafts con los valores ACTUALES. El chip NO
  // remonta al editar solo sets/reps (key={exerciseId} se mantiene), así que un
  // useState inicial no bastaría para una segunda edición del mismo ejercicio.
  const openSetsRepsEditor = () => {
    setDraftSets(ex.sets);
    setDraftReps(ex.reps);
    setEditingSetsReps(true);
  };

  const saveSetsReps = () => {
    onUpdateSets(Number(draftSets), draftReps);
    setEditingSetsReps(false);
  };

  return (
    <>
      <div
        role="button"
        tabIndex={0}
        draggable
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        onClick={onOpen}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onOpen();
          }
        }}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => {
          setHover(false);
        }}
        data-drop-target={isDropTarget}
        className={styles.chip}
        style={{ "--chip-color": color } as React.CSSProperties}
      >
      <span
        className={`${styles.chipName} ${reveal ? styles.chipNameReveal : ""}`}
      >
        {reveal ? (
          <DiaTextReveal
            text={ex.esName}
            textColor="#ffffff"
            colors={["#e5ff00", "#00fff2", "#3cff00", "#0004ff"]}
            fontWeight="normal"
            duration={3}
            lift={true}
            className="align-baseline leading-[1.15]"
          />
        ) : (
          ex.esName
        )}
      </span>
      <span className={styles.chipMeta}>
        {/* Valor único: collapseReps cubre datos guardados con rango */}
        {ex.sets} × {collapseReps(ex.reps)}
      </span>
      {hover && (
        <>
        <div
          className={styles.chipActions}
        >
          <button
            onClick={(e) => {
              e.stopPropagation();
              onRemove();
            }}
            onMouseDown={(e) => e.stopPropagation()}
            aria-label={`Quitar ${ex.esName}`}
            title="Quitar"
            className={styles.chipRemoveBtn}
          >
            ✕
          </button>
          <button
            onClick={async (e) => {
              e.stopPropagation();
              setReplacing(true);
              const replaced = await onReplace();
              // Si se aplicó, el chip remonta por key={exerciseId} y replacing se
              // resetea solo; solo volvemos a habilitar cuando no hay alternativa.
              if (!replaced) setReplacing(false);
            }}
            onMouseDown={(e) => e.stopPropagation()}
            disabled={replacing}
            aria-label="Buscar alternativa"
            title="Buscar alternativa"
            className={styles.chipReplaceBtn}
          >
            ♻
          </button>
        </div>
        {/* Botón ✎ abajo a la izquierda del chip: editar series/repeticiones.
            Mismo estilo visual que ✕/♻ pero con hover ámbar (#ffb005, paleta del
            proyecto). onMouseDown con stopPropagation para no romper el drag. */}
        <div
          className={styles.chipBottomActions}
        >
          <button
            onClick={(e) => {
              e.stopPropagation();
              openSetsRepsEditor();
            }}
            onMouseDown={(e) => e.stopPropagation()}
            aria-label="Editar series y repeticiones"
            title="Editar series y repeticiones"
            className={styles.chipEditBtn}
          >
            ✎
          </button>
        </div>
        </>
      )}
      </div>

      {/* Modal de edición de series/repeticiones. Hermano del div role=button
          (no anidado, para no romper la semántica ni el drag). Click afuera cierra;
          todos los eventos del modal con stopPropagation. */}
      {editingSetsReps && (
        <div
          onClick={() => setEditingSetsReps(false)}
          className={styles.editOverlay}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={styles.editDialog}
          >
            <div
              className={styles.editTitle}
            >
              Editar ejercicio
            </div>
            <div className={styles.editName}>
              {ex.esName}
            </div>
            <div className={styles.editRow}>
              <label
                className={styles.editField}
              >
                Series
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={draftSets}
                  onChange={(e) => setDraftSets(Number(e.target.value))}
                  className={styles.editInput}
                />
              </label>
              <label
                className={styles.editField}
              >
                Repeticiones
                <input
                  type="text"
                  value={draftReps}
                  onChange={(e) => setDraftReps(e.target.value)}
                  placeholder="8"
                  className={styles.editInput}
                />
              </label>
            </div>
            <div className={styles.editFooter}>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setEditingSetsReps(false);
                }}
                className={styles.cancelBtn}
              >
                Cancelar
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  saveSetsReps();
                }}
                className={styles.saveBtn}
              >
                Guardar
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default function WeekView({
  routine,
  onOpenExercise,
  onRegenerate,
  onEditPrefs,
  onSwapDay,
  onAddExercise,
  onRemoveExercise,
  onMoveExercise,
  onReorderExercise,
  onMoveExerciseToIndex,
  excludedCount = 0,
  blockedEntries,
  onToggleBlock,
  groupByMuscle,
  onReplaceExercise,
  onUpdateExerciseSets,
  lastReplacedId,
}: {
  routine: Routine;
  onOpenExercise: (ex: RoutineExercise) => void;
  onRegenerate: () => void;
  onEditPrefs: () => void;
  onSwapDay?: (a: number, b: number) => void;
  onAddExercise: (dayIndex: number, ex: RoutineExercise) => void;
  onRemoveExercise: (dayIndex: number, exerciseId: string) => void;
  onMoveExercise: (fromDayIndex: number, toDayIndex: number, exerciseId: string) => void;
  onReorderExercise: (dayIndex: number, fromIndex: number, toIndex: number) => void;
  onMoveExerciseToIndex: (
    fromDayIndex: number,
    toDayIndex: number,
    exerciseId: string,
    toIndex: number,
  ) => void;
  excludedCount?: number;
  blockedEntries: { id: string; esName: string }[];
  onToggleBlock: (id: string) => void;
  groupByMuscle: boolean;
  onReplaceExercise: (dayIndex: number, exerciseId: string) => Promise<boolean>;
  onUpdateExerciseSets: (dayIndex: number, exerciseId: string, sets: number, reps: string) => void;
  lastReplacedId: string | null;
}) {
  const [searchDay, setSearchDay] = useState<number | null>(null);
  const [dragOverDay, setDragOverDay] = useState<number | null>(null);
  const [dragOverChip, setDragOverChip] = useState<{ dayIndex: number; index: number } | null>(null);

  // Ratio por tipo de día (training más ancho que descanso). El ancho depende de
  // `training && exercises.length > 0`: un día de training vaciado vuelve a colapsar
  // a 0.5fr como descanso.
  const gymCols = routine.days
    .map((d) =>
      d.training && d.exercises.length > 0 ? "minmax(0,1.0fr)" : "minmax(0,0.30fr)",
    )
    .join(" ");

  const setTotals = useMemo(() => setsByMuscleGroup(routine), [routine]);

  const handleDragStart = (
    e: React.DragEvent,
    exerciseId: string,
    fromDayIndex: number,
    fromIndex: number,
  ) => {
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData(
      "text/plain",
      JSON.stringify({ exerciseId, fromDayIndex, fromIndex }),
    );
  };

  const handleDrop = (e: React.DragEvent, targetDayIndex: number) => {
    e.preventDefault();
    setDragOverDay(null);
    setDragOverChip(null);
    try {
      const raw = e.dataTransfer.getData("text/plain");
      if (!raw) return;
      const data = JSON.parse(raw) as { exerciseId?: unknown; fromDayIndex?: unknown };
      if (
        typeof data.exerciseId === "string" &&
        typeof data.fromDayIndex === "number"
      ) {
        // Drop sobre el fondo de la card: mismo día no-op / cross-day append al final.
        onMoveExercise(data.fromDayIndex, targetDayIndex, data.exerciseId);
      }
    } catch {
      // payload de drag malformado (drag externo) — ignorar silenciosamente
    }
  };

  // Drag sobre un chip: highlight + índice de inserción = índice del chip.
  const handleChipDragOver = (
    e: React.DragEvent,
    targetDayIndex: number,
    targetIndex: number,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "move";
    setDragOverChip({ dayIndex: targetDayIndex, index: targetIndex });
    setDragOverDay((cur) => (cur === targetDayIndex ? null : cur));
  };

  // Drop sobre un chip. Mismo día -> reorderExercise (fromIndex -> targetIndex);
  // otro día -> moveExerciseToIndex (inserta en esa posición exacta del día destino).
  const handleChipDrop = (
    e: React.DragEvent,
    targetDayIndex: number,
    targetIndex: number,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverChip(null);
    setDragOverDay(null);
    try {
      const raw = e.dataTransfer.getData("text/plain");
      if (!raw) return;
      const data = JSON.parse(raw) as {
        exerciseId?: unknown;
        fromDayIndex?: unknown;
        fromIndex?: unknown;
      };
      if (
        typeof data.exerciseId === "string" &&
        typeof data.fromDayIndex === "number" &&
        typeof data.fromIndex === "number"
      ) {
        if (data.fromDayIndex === targetDayIndex) {
          onReorderExercise(data.fromDayIndex, data.fromIndex, targetIndex);
        } else {
          onMoveExerciseToIndex(
            data.fromDayIndex,
            targetDayIndex,
            data.exerciseId,
            targetIndex,
          );
        }
      }
    } catch {
      // payload de drag malformado (drag externo) — ignorar silenciosamente
    }
  };

  const searchDayEntry =
    searchDay !== null ? routine.days.find((d) => d.dayIndex === searchDay) : null;

  return (
    <div>
      {/* Las flechas de swap se renderizan dentro de cada columna de día
          (ver .dayColumn), así al apilarse en mobile quedan pegadas a su tarjeta
          en vez de amontonarse en una tira aparte arriba de la grilla. */}

      <div className={styles.weekGrid} style={{ "--gym-cols": gymCols } as React.CSSProperties}>
        {routine.days.map((day) => {
          const isDragOver = dragOverDay === day.dayIndex;
          // Índice plano del chip dentro de day.exercises (corridas contiguas).
          let flatIndex = 0;
          // Botón "+": visible en todo día sin ejercicios (descanso o día de
          // entrenamiento vaciado) y en los días de entrenamiento con ejercicios.
          const addButton = (
            <button
              onClick={() => setSearchDay(day.dayIndex)}
              aria-label={`Agregar ejercicio a ${WEEKDAYS_ES[day.dayIndex]}`}
              title="Agregar ejercicio"
              className={styles.addBtn}
            >
              +
            </button>
          );
          return (
            <div key={day.dayIndex} className={styles.dayColumn}>
              {onSwapDay && (
                <div className={styles.arrowsDay}>
                  <DayArrows dayIndex={day.dayIndex} onSwapDay={onSwapDay} />
                </div>
              )}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  if (dragOverDay !== day.dayIndex) setDragOverDay(day.dayIndex);
                }}
                onDragLeave={() => setDragOverDay((cur) => (cur === day.dayIndex ? null : cur))}
                onDrop={(e) => handleDrop(e, day.dayIndex)}
                data-drag-over={isDragOver}
                data-training={day.training}
                className={styles.dayCard}
              >
                <div>
                <span
                  className={styles.weekday}
                >
                  {WEEKDAYS_ES[day.dayIndex]}
                </span>
              </div>

              {day.exercises.length > 0 ? (
                <>
                  <div className={styles.dayList}>
                    {groupExercisesFor(day.exercises, groupByMuscle).map((group, gi) => (
                      <div
                        key={gi}
                        className={styles.dayGroup}
                      >
                        {/* Sub-cabecera "[code] nombre" en color + stroke */}
                        <div
                          className={styles.groupLabel}
                          style={{ "--group-color": group.color } as React.CSSProperties}
                        >
                          {group.code ? `[${group.code}] ${group.label}` : group.label}
                        </div>
                        {group.exercises.map((ex) => {
                          const chipIndex = flatIndex;
                          flatIndex += 1;
                          return (
                            <ExerciseChip
                              key={ex.exerciseId}
                              ex={ex}
                              color={group.color}
                              isDropTarget={
                                dragOverChip?.dayIndex === day.dayIndex &&
                                dragOverChip.index === chipIndex
                              }
                              onOpen={() => onOpenExercise(ex)}
                              onRemove={() => onRemoveExercise(day.dayIndex, ex.exerciseId)}
                              onReplace={() =>
                                onReplaceExercise(day.dayIndex, ex.exerciseId)
                              }
                              onUpdateSets={(sets, reps) =>
                                onUpdateExerciseSets(day.dayIndex, ex.exerciseId, sets, reps)
                              }
                              reveal={lastReplacedId === ex.exerciseId}
                              onDragStart={(e) =>
                                handleDragStart(e, ex.exerciseId, day.dayIndex, chipIndex)
                              }
                              onDragEnd={() => {
                                setDragOverDay(null);
                                setDragOverChip(null);
                              }}
                              onDragOver={(e) =>
                                handleChipDragOver(e, day.dayIndex, chipIndex)
                              }
                              onDragLeave={() => setDragOverChip(null)}
                              onDrop={(e) => handleChipDrop(e, day.dayIndex, chipIndex)}
                            />
                          );
                        })}
                      </div>
                    ))}
                  </div>

                  {addButton}
                </>
              ) : day.training ? (
                // Día de entrenamiento vaciado: colapsa a ancho angosto y solo el "+".
                addButton
              ) : (
                // "Descanso" vertical para el ancho 0.5fr.
                <>
                  <div
                    className={styles.restLabel}
                  >
                    Descanso
                  </div>
                  {addButton}
                </>
              )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Series por grupo muscular debajo de la grilla (solo con grupos >= 1 serie) */}
      {setTotals.length > 0 && (
        <div
          className={styles.setTotalsCard}
        >
          <div
            className={styles.setTotalsTitle}
          >
            SERIES POR GRUPO MUSCULAR
          </div>
          <div className={styles.setTotalsList}>
            {setTotals.map((t) => (
              <span
                key={t.label}
                className={styles.setChip}
                style={{ "--set-color": t.color } as React.CSSProperties}
              >
                {t.label}: {t.sets} series
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Contador de excluidos por lesiones, solo cuando N>0 */}
      {excludedCount > 0 && (
        <p
          className={styles.excludedNote}
        >
          {excludedCount} ejercicios excluidos por tus lesiones
        </p>
      )}

      {/* Sección "Bloqueados": lista con control de desbloqueo por entrada
          + empty state */}
      <div
        className={styles.blockedCard}
      >
        <div
          className={styles.blockedTitle}
        >
          BLOQUEADOS
        </div>
        {blockedEntries.length === 0 ? (
          <div className={styles.blockedEmpty}>
            Sin ejercicios bloqueados
          </div>
        ) : (
          <div className={styles.blockedList}>
            {blockedEntries.map((entry) => (
              <div
                key={entry.id}
                className={styles.blockedRow}
              >
                <span className={styles.blockedName}>
                  {entry.esName}
                </span>
                <button
                  onClick={() => onToggleBlock(entry.id)}
                  className={styles.unblockBtn}
                >
                  Desbloquear
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div
        className={styles.actionsBar}
      >
        <button
          onClick={onRegenerate}
          className={styles.actionBtn}
          style={{ "--btn-color": ACCENT } as React.CSSProperties}
        >
          Regenerar rutina ⟳
        </button>
        <button
          onClick={onEditPrefs}
          className={styles.actionBtn}
          style={{ "--btn-color": "#60a5fa" } as React.CSSProperties}
        >
          Editar preferencias ✎
        </button>
      </div>

      {searchDayEntry && (
        <ExerciseSearchModal
          dayLabel={searchDayEntry.label}
          onClose={() => setSearchDay(null)}
          onAdd={(ex) => {
            onAddExercise(searchDayEntry.dayIndex, ex);
            setSearchDay(null);
          }}
        />
      )}
    </div>
  );
}