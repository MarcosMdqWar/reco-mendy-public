"use client";

// components/gym/GymConfigForm.tsx
// Recolecta todos los inputs de la rutina (RF-10). Puramente
// presentacional: eleva el objeto WorkoutPreferences vía onGenerate. Textos de UI en
// español neutro; código/identificadores en inglés. Estilos en GymConfigForm.module.css.

import { useState } from "react";
import type {
  InjuryId,
  MuscleGroup,
  SplitType,
  WorkoutPreferences,
} from "@/lib/gym/types";
import { MUSCLE_LABELS_ES } from "@/lib/gym/muscles";
import { clampDaysPerWeek } from "@/lib/gym/splits";
import styles from "./GymConfigForm.module.css";

const SPLIT_LABELS_ES: Record<SplitType, string> = {
  ppl: "PPL",
  "full-body": "Full Body",
  "upper-lower": "Upper/Lower",
  "push-pull": "Push/Pull",
  bro: "Bro",
};

const INJURY_LABELS_ES: Record<InjuryId, string> = {
  rodilla: "Rodilla",
  hombro: "Hombro",
  "espalda-baja": "Espalda baja",
  codo: "Codo",
  muneca: "Muñeca",
};

const MUSCLE_GROUPS: MuscleGroup[] = [
  "chest",
  "back",
  "shoulders",
  "biceps",
  "triceps",
  "forearms",
  "quads",
  "hamstrings",
  "glutes",
  "calves",
  "abs",
  "traps",
  "lower-back",
];

const INJURY_IDS: InjuryId[] = ["rodilla", "hombro", "espalda-baja", "codo", "muneca"];

// Días de la semana para el selector de descanso fijo (0=Lunes .. 6=Domingo).
const WEEKDAY_LABELS_ES = [
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
  "Domingo",
];

const DEFAULT_PREFS: WorkoutPreferences = {
  daysPerWeek: 3,
  split: "ppl",
  priority: [],
  maxSetsPerDay: 20,
  maxReps: 15,
  injuries: [],
  holidayWeekdays: [],
  gymOpenSat: true,
  gymOpenSun: false,
  groupByMuscle: false,
  seed: 1,
};

export default function GymConfigForm({
  initialPrefs,
  onGenerate,
}: {
  initialPrefs: WorkoutPreferences | null;
  onGenerate: (prefs: WorkoutPreferences) => void;
}) {
  const base = initialPrefs ?? DEFAULT_PREFS;

  const [daysPerWeek, setDaysPerWeek] = useState<number | string>(base.daysPerWeek);
  const [split, setSplit] = useState<SplitType>(base.split);
  const [priority, setPriority] = useState<MuscleGroup[]>(base.priority);
  const [maxSetsPerDay, setMaxSetsPerDay] = useState<number | string>(base.maxSetsPerDay);
  const [maxReps, setMaxReps] = useState<number | string>(base.maxReps);
  const [injuries, setInjuries] = useState<InjuryId[]>(base.injuries);
  // Tolerante a prefs viejas: campos nuevos ausentes caen a defaults (?? / ?? []).
  const [holidayWeekdays, setHolidayWeekdays] = useState<number[]>(base.holidayWeekdays ?? []);
  const [gymOpenSat, setGymOpenSat] = useState(base.gymOpenSat);
  const [gymOpenSun, setGymOpenSun] = useState(base.gymOpenSun);
  const [groupByMuscle, setGroupByMuscle] = useState<boolean>(base.groupByMuscle ?? false);

// Clamp: nunca es un error — el valor ajustado es lo que recibe el engine,
// y un aviso se lo indica al usuario. Se calcula en vivo para que se actualice mientras se escribe.
  const numericDays = typeof daysPerWeek === "number" ? daysPerWeek : (Number(daysPerWeek) || 3);
  const { days: clampedDays, clamped } = clampDaysPerWeek(split, numericDays);

  const togglePriority = (m: MuscleGroup) =>
    setPriority((prev) =>
      prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m],
    );

  const toggleInjury = (id: InjuryId) =>
    setInjuries((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );

  const toggleHolidayWeekday = (i: number) =>
    setHolidayWeekdays((prev) =>
      prev.includes(i) ? prev.filter((x) => x !== i) : [...prev, i],
    );

   const handleSubmit = (e: React.FormEvent) => {
     e.preventDefault();
     onGenerate({
       daysPerWeek: clampedDays,
       split,
       priority,
       maxSetsPerDay: typeof maxSetsPerDay === "number" ? maxSetsPerDay : (Number(maxSetsPerDay) || 20),
       maxReps: typeof maxReps === "number" ? maxReps : (Number(maxReps) || 15),
       injuries,
       holidayWeekdays,
       gymOpenSat,
       gymOpenSun,
       groupByMuscle,
       seed: base.seed,
     });
   };

   return (
     <div className={styles.root}>
       <form
         onSubmit={handleSubmit}
         className={styles.form}
       >
         {/* Días por semana */}
         <div>
           <div className={styles.label}>Días por semana</div>
           <input
             type="number"
             inputMode="numeric"
             pattern="[0-9]*"
             min={1}
             max={7}
             value={daysPerWeek}
             onChange={(e) => {
               const val = e.target.value;
               if (val === "") {
                 setDaysPerWeek("");
               } else {
                 const n = Number(val);
                 setDaysPerWeek(isNaN(n) ? "" : Math.min(7, Math.max(1, n)));
               }
             }}
             onBlur={() => {
               if (daysPerWeek === "" || isNaN(Number(daysPerWeek))) {
                 setDaysPerWeek(1);
               }
             }}
             className={styles.input}
           />
          {clamped && (
            <p
              className={styles.warning}
            >
              Días ajustados: {SPLIT_LABELS_ES[split]} admite {clampedDays}{" "}
              {clampedDays === 1 ? "día" : "días"}
            </p>
          )}
        </div>

        {/* Split */}
        <div>
          <div className={styles.label}>Split</div>
          <select
            value={split}
            onChange={(e) => setSplit(e.target.value as SplitType)}
            className={`${styles.input} ${styles.select}`}
          >
            {(Object.keys(SPLIT_LABELS_ES) as SplitType[]).map((s) => (
              <option key={s} value={s}>
                {SPLIT_LABELS_ES[s]}
              </option>
            ))}
          </select>
        </div>

        {/* Agrupar por músculo (display-only, no cambia el engine ni el seed) */}
        <div>
          <div className={styles.label}>Visualización</div>
          <label
            className={styles.checkLabel}
          >
            <input
              type="checkbox"
              checked={groupByMuscle}
              onChange={(e) => setGroupByMuscle(e.target.checked)}
              className={styles.checkbox}
            />
            Agrupar ejercicios del mismo músculo
          </label>
        </div>

        {/* Prioridad */}
        <div>
          <div className={styles.label}>Prioridad (opcional)</div>
          <div className={styles.chips}>
            {MUSCLE_GROUPS.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => togglePriority(m)}
                data-active={priority.includes(m)}
                className={styles.chip}
              >
                {MUSCLE_LABELS_ES[m]}
              </button>
            ))}
          </div>
          {priority.length === 0 && (
            <p className={styles.hint}>
              Ninguna seleccionada
            </p>
          )}
        </div>

         {/* Máx. series / reps */}
         <div className={styles.row}>
           <div className={styles.col}>
             <div className={styles.label}>Máx. series por día</div>
             <input
               type="number"
               inputMode="numeric"
               pattern="[0-9]*"
               min={1}
               value={maxSetsPerDay}
               onChange={(e) => {
                 const val = e.target.value;
                 if (val === "") {
                   setMaxSetsPerDay("");
                 } else {
                   const n = Number(val);
                   setMaxSetsPerDay(isNaN(n) ? "" : Math.max(1, n));
                 }
               }}
               onBlur={() => {
                 if (maxSetsPerDay === "" || isNaN(Number(maxSetsPerDay))) {
                   setMaxSetsPerDay(1);
                 }
               }}
               className={styles.input}
             />
           </div>
           <div className={styles.col}>
             <div className={styles.label}>Máx. reps</div>
             <input
               type="number"
               inputMode="numeric"
               pattern="[0-9]*"
               min={1}
               value={maxReps}
               onChange={(e) => {
                 const val = e.target.value;
                 if (val === "") {
                   setMaxReps("");
                 } else {
                   const n = Number(val);
                   setMaxReps(isNaN(n) ? "" : Math.max(1, n));
                 }
               }}
               onBlur={() => {
                 if (maxReps === "" || isNaN(Number(maxReps))) {
                   setMaxReps(1);
                 }
               }}
               className={styles.input}
             />
           </div>
         </div>

        {/* Lesiones */}
        <div>
          <div className={styles.label}>Lesiones (opcional)</div>
          <div className={styles.chips}>
            {INJURY_IDS.map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => toggleInjury(id)}
                data-active={injuries.includes(id)}
                className={styles.chip}
              >
                {INJURY_LABELS_ES[id]}
              </button>
            ))}
          </div>
          {/* G: nota solo con lesiones activas */}
          {injuries.length > 0 && (
            <p
              className={styles.warningSmall}
            >
              Los ejercicios que involucren estas zonas se excluirán de la rutina
            </p>
          )}
        </div>

        {/* Días de descanso fijos */}
        <div>
          <div className={styles.label}>Días de descanso (opcional)</div>
          <div className={styles.chips}>
            {WEEKDAY_LABELS_ES.map((label, i) => (
              <button
                key={i}
                type="button"
                onClick={() => toggleHolidayWeekday(i)}
                data-active={holidayWeekdays.includes(i)}
                className={styles.chip}
              >
                {label}
              </button>
            ))}
          </div>
          <p className={styles.hint}>
            El día elegido siempre será de descanso
          </p>
        </div>

        {/* Horario del gimnasio */}
        <div>
          <div className={styles.label}>Gimnasio abierto</div>
          <div className={styles.row}>
            <label
              className={styles.checkLabel}
            >
              <input
                type="checkbox"
                checked={gymOpenSat}
                onChange={(e) => setGymOpenSat(e.target.checked)}
                className={styles.checkbox}
              />
              Sábado
            </label>
            <label
              className={styles.checkLabel}
            >
              <input
                type="checkbox"
                checked={gymOpenSun}
                onChange={(e) => setGymOpenSun(e.target.checked)}
                className={styles.checkbox}
              />
              Domingo
            </label>
          </div>
        </div>

        <button
          type="submit"
          className={styles.submitBtn}
        >
          Generar rutina
        </button>
      </form>
    </div>
  );
}