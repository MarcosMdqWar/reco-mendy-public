// components/GenreSelector.tsx
// Selector de géneros y estado de ánimo para recomendaciones sin película base.
// Devuelve los genre IDs seleccionados via onConfirm.

"use client";
import React, { useState } from "react";
import { MOVIE_GENRES, SERIES_GENRES, GAME_GENRES, GAME_MOODS } from "@/lib/genres";
import { cn } from "@/lib/utils";
import styles from "./GenreSelector.module.css";

export { MOVIE_GENRES, SERIES_GENRES, GAME_GENRES, GAME_MOODS }; // re-exported para compatibilidad con imports existentes

// Estado de ánimo → genre IDs
const MOODS: Record<string, { genres: number[]; emoji: string; label: string; desc: string }> = {
  aventurero: {
    emoji: "🗺️", label: "Aventurero",
    desc: "Acción · Aventura · Fantasía",
    genres: [12, 28, 14],
  },
  relajado: {
    emoji: "☕", label: "Relajado",
    desc: "Comedia · Romance · Animación",
    genres: [35, 10749, 16],
  },
  adrenalinico: {
    emoji: "😰", label: "Adrenalinico",
    desc: "Terror · Thriller",
    genres: [27, 53],
  },
  reflexivo: {
    emoji: "🤔", label: "Reflexivo",
    desc: "Drama · Documental",
    genres: [18, 99],
  },
  epico: {
    emoji: "⚔️", label: "Épico",
    desc: "Acción · Fantasía · Sci-Fi",
    genres: [28, 14, 878],
  },
  misterioso: {
    emoji: "🔍", label: "Misterioso",
    desc: "Misterio · Thriller · Terror",
    genres: [9648, 53, 27],
  },
  romantico: {
    emoji: "💕", label: "Romántico",
    desc: "Romance · Drama · Comedia",
    genres: [10749, 18, 35],
  },
};

interface GenreSelectorProps {
  accentColor: string;
  mediaType: "peliculas" | "series" | "videojuegos" | "musica";
  onConfirm: (genreIds: number[]) => void;
  loading?: boolean;
}

export default function GenreSelector({
  accentColor, mediaType, onConfirm, loading,
}: GenreSelectorProps) {
  const genres = mediaType === "series" ? SERIES_GENRES : mediaType === "videojuegos" ? GAME_GENRES : MOVIE_GENRES;
  // Los moods de videojuegos vienen de lib/genres (GAME_MOODS); peliculas/series
  // siguen usando el mapa local (MOODS) — output idéntico al actual.
  const moods = mediaType === "videojuegos" ? GAME_MOODS : MOODS;
  const [selected, setSelected]       = useState<Set<number>>(new Set());
  const [activeMood, setActiveMood]   = useState<string | null>(null);
  const [tab, setTab]                 = useState<"genero" | "animo">("animo");

  const toggleGenre = (id: number) => {
    setActiveMood(null); // deseleccionar mood si se toca un género manualmente
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const selectMood = (key: string) => {
    const mood = moods[key];
    setActiveMood(key);
    setSelected(new Set(mood.genres));
  };

  const clearAll = () => {
    setSelected(new Set());
    setActiveMood(null);
  };

  return (
    <div
      className={styles.root}
      style={{ "--accent": accentColor } as React.CSSProperties}
    >

      {/* Tabs Género / Estado de ánimo */}
      <div className={styles.tabs}>
        {(["animo", "genero"] as const).map(t => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={cn(styles.tab, tab === t && styles.tabActive)}
          >
            {t === "animo" ? "🎭 Estado de ánimo" : "🎬 Por género"}
          </button>
        ))}
      </div>

      {/* Tab: Estado de ánimo */}
      {tab === "animo" && (
        <div>
          <p className={styles.hint}>
            ¿Cómo te sentís hoy?
          </p>
          <div className={styles.moodList}>
            {Object.entries(moods).map(([key, mood]) => (
              <button
                key={key}
                onClick={() => selectMood(key)}
                className={cn(styles.moodBtn, activeMood === key && styles.moodBtnActive)}
              >
                <span className={styles.moodEmoji}>{mood.emoji}</span>
                <span>{mood.label}</span>
                <span className={styles.moodDesc}>
                  {mood.desc}
                </span>
              </button>
            ))}
          </div>

          {/* Géneros preseleccionados por el mood — editables */}
          {selected.size > 0 && (
            <div>
              <p className={styles.selectedHint}>
                Géneros seleccionados — podés ajustar
              </p>
              <div className={styles.selectedList}>
                {genres.map(g => (
                  <button
                    key={g.id}
                    onClick={() => toggleGenre(g.id)}
                    className={cn(styles.chip, selected.has(g.id) && styles.chipActive)}
                  >
                    {g.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab: Por género */}
      {tab === "genero" && (
        <div>
          <p className={styles.hint}>
            Priorizar por <span className={styles.hintAccent}>género</span>
          </p>
          <div className={styles.genreList}>
            {genres.map(g => (
              <button
                key={g.id}
                onClick={() => toggleGenre(g.id)}
                className={cn(styles.genreChip, selected.has(g.id) && styles.genreChipActive)}
              >
                {g.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Botones de acción */}
      <div className={styles.actions}>
        {selected.size > 0 && (
          <button onClick={clearAll} className={styles.clearBtn}>
            ✕ Limpiar
          </button>
        )}
        <button
          onClick={() => selected.size > 0 && onConfirm([...selected])}
          disabled={selected.size === 0 || loading}
          className={styles.confirmBtn}
        >
          {loading
            ? "Buscando..."
            : selected.size === 0
            ? "Seleccioná al menos un género"
            : `Recomendar (${selected.size} género${selected.size > 1 ? "s" : ""})`}
        </button>
      </div>
    </div>
  );
}
