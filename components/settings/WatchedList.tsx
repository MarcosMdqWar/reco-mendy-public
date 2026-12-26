// components/settings/WatchedList.tsx
// Lista de "Ya vistas" / "Ya jugados" extraída de app/settings/page.tsx.
// Posee su estado local (orden por rating + radar de géneros) y delega las
// mutations (remove, rate) to the page via callbacks. The empty-state, the
// "No vista"/"No jugado" verbs and the count word derive from the plural
// watchedLabel root ("Ya vistas" | "Ya jugados").

"use client";

import React, { useEffect, useState } from "react";
import StarRating from "@/components/StarRating";
import GenreRadar from "@/components/GenreRadar";
import { getUserArchetype } from "@/lib/user-archetypes";
import { getPb } from "@/lib/pocketbase";
import type { WatchedItem } from "@/lib/use-lists";
import { deriveWatchedLabels } from "@/components/settings/mediaSettings";
import styles from "./WatchedList.module.css";

interface WatchedListProps {
  items: WatchedItem[];
  mediaType: string; // media_type for radar fetch + rating PATCH ("peliculas" | "series" | "videojuegos")
  watchedLabel: string; // plural root: "Ya vistas" | "Ya jugados"
  emptyText: string;
  onRemove: (movieId: number) => void;
  onRate: (movieId: number, rating: number | null) => void;
  onOpenDetail: (item: WatchedItem) => void;
}

export default function WatchedList({ items, mediaType, watchedLabel, emptyText, onRemove, onRate, onOpenDetail }: WatchedListProps) {
  const { noView, noViewTitle } = deriveWatchedLabels(watchedLabel);

  // Rating sort (local to this body)
  const [ratingSort, setRatingSort] = useState<"best" | "recent">("best");

  // Genre radar (local to this body)
  const [radarData, setRadarData] = useState<{ genres: { label: string; value: number; items: { movie_title: string; movie_year?: number | null; created: string; rating: number | null }[] }[] } | null>(null);
  const [radarLoading, setRadarLoading] = useState(false);
  const [radarShowEmpty, setRadarShowEmpty] = useState(false);

  // Resetear el radar al cambiar de media type (mirror del efecto de la page)
  useEffect(() => {
    setRadarData(null);
    setRadarShowEmpty(false);
  }, [mediaType]);

  const loadRadar = async () => {
    setRadarLoading(true);
    try {
      const res = await fetch(`/api/stats/radar?media_type=${mediaType}`, {
        headers: { Authorization: `Bearer ${getPb().authStore.token ?? ''}` },
      });
      const data = await res.json();
      setRadarData(Array.isArray(data) ? null : data);
    } catch {
      setRadarData(null);
    } finally {
      setRadarLoading(false);
    }
  };

  const sorted = [...items].sort((a, b) => {
    if (ratingSort === "best") {
      // Desc: rated first (by rating desc), then unrated at bottom
      const ra = a.rating ?? -1, rb = b.rating ?? -1;
      if (ra !== rb) return rb - ra;
      // si mismo rating o ambos sin, ordenar por fecha de creación (más nuevo primero)
      return new Date(b.created).getTime() - new Date(a.created).getTime();
    }
    return new Date(b.created).getTime() - new Date(a.created).getTime();
  });

  return (
    <>
      {items.length === 0 && (
        <div className={styles.empty}>
          {emptyText}
        </div>
      )}

      {/* Sort controls */}
      <div className={styles.sortBar}>
        {(["best", "recent"] as const).map(s => (
          <button key={s} onClick={() => setRatingSort(s)}
            className={`${styles.sortBtn}${ratingSort === s ? ` ${styles.sortActive}` : ""}`}
          >
            {s === "best" ? "★ Mejores" : "⏱ Más recientes"}
          </button>
        ))}
        <button
          onClick={loadRadar}
          disabled={radarLoading}
          className={`${styles.radarBtn}${radarLoading ? ` ${styles.loading}` : ""}`}
        >
          {radarLoading ? "⌛ Calculando..." : "📊 Ver estadísticas"}
        </button>
      </div>

      {radarData && !radarLoading && (
        <div className={styles.radarCard}>
          <p className={styles.radarTitle}>
            Géneros más vistos
          </p>
          {/* Mini toggle: mostrar/ocultar géneros sin películas vistas */}
          <label className={styles.toggleLabel}>
            <span onClick={e => {
              e.stopPropagation();
              setRadarShowEmpty(v => !v);
            }} className={`${styles.toggleTrack}${radarShowEmpty ? ` ${styles.toggleTrackOn}` : ""}`}>
              <span className={`${styles.toggleThumb}${radarShowEmpty ? ` ${styles.toggleThumbOn}` : ""}`} />
            </span>
            Mostrar géneros sin ver
          </label>
          <GenreRadar
            content={radarData.genres ?? []}
            showEmpty={radarShowEmpty}
          />
          {(() => {
            const top = (radarData.genres ?? [])
              .filter(g => g.value > 0 && g.label.trim().toLowerCase() !== "otro")
              .sort((x, y) => y.value - x.value)
              .slice(0, 2)
              .map(g => g.label);
            if (top.length === 0) return null;
            const archetype = getUserArchetype(top[0], top[1]);
            if (!archetype) return null;
            return (
              <div className={styles.archetype}>
                <p className={styles.archetypeLabel}>
                  🧬 Tu perfil
                </p>
                <p className={styles.archetypeTitle}>
                  {archetype.title}
                </p>
                <p className={styles.archetypeDesc}>
                  {archetype.description}
                </p>
              </div>
            );
          })()}
        </div>
      )}

      {sorted.map(item => {
        const hasRating = item.rating != null && item.rating !== 0;
        return (
        <div key={item.id} className={`${styles.item}${
          hasRating
            ? (item.rating ?? 0) >= 8 ? ` ${styles.itemHigh}` : (item.rating ?? 0) >= 5 ? ` ${styles.itemMid}` : ` ${styles.itemLow}`
            : ""
        }`}>
          {item.movie_poster && (
            <img src={item.movie_poster} alt={item.movie_title}
              onClick={() => onOpenDetail(item)}
              title="Ver información"
              className={styles.poster}
            />
          )}
          <div className={styles.body}>
            <p className={styles.title}>
              {item.movie_title}
              {item.movie_year && (
                <span className={styles.year}>
                  ({item.movie_year})
                </span>
              )}
            </p>
            <div className={styles.ratingRow}>
              <StarRating
                value={item.rating}
                onChange={(val) => onRate(item.movie_id, val)}
                size="sm"
                accentColor="#f7e3ba"
              />
            </div>
          </div>
          {/* Borrar puntuación — solo si tiene */}
          {hasRating && (
            <button
              onClick={() => onRate(item.movie_id, null)}
              title="Quitar puntuación"
              className={`${styles.actionBtn} ${styles.clearBtn}`}
            >
              ✘
            </button>
          )}
          <button
            onClick={() => onRemove(item.movie_id)}
            title={noViewTitle}
            className={`${styles.actionBtn} ${styles.unwatchBtn}`}
          >
            ↺ {noView}
          </button>
        </div>
        );
      })}
    </>
  );
}