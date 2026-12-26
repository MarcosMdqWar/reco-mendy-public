// components/settings/WishlistList.tsx
// Lista de wishlist extraída de app/settings/page.tsx. Recibe los ítems y
// callbacks; la página posee el estado y las mutaciones.
// El badge de vista ("YA VISTA" | "YA JUGADO") se deriva de watchedLabel.

"use client";

import React from "react";
import type { WishlistItem } from "@/lib/use-lists";
import { deriveWatchedLabels } from "@/components/settings/mediaSettings";
import styles from "./WishlistList.module.css";

const PROFILE_LABELS: Record<string, string> = {
  saga: "Saga", director: "Director", genre: "Género",
  cast: "Elenco", discovery: "Descubrimiento", plot: "Trama", prompt: "Descripción",
};

interface WishlistListProps {
  items: WishlistItem[];
  markedViewedIds: Set<number>;
  watchedLabel: string; // plural root: "Ya vistas" | "Ya jugados"
  emptyText: string;
  onRemove: (movieId: number) => void;
  onMarkWatched: (item: WishlistItem) => void;
  onOpenDetail: (item: WishlistItem) => void;
}

export default function WishlistList({ items, markedViewedIds, watchedLabel, emptyText, onRemove, onMarkWatched, onOpenDetail }: WishlistListProps) {
  const { badge, markTitle } = deriveWatchedLabels(watchedLabel);

  if (items.length === 0) {
    return (
      <div className={styles.empty}>
        {emptyText}
      </div>
    );
  }

  return (
    <>
      {items.map(item => {
        const isMarkedViewed = markedViewedIds.has(item.movie_id);
        // Si el source es el propio título → se agregó desde la búsqueda, no de una recomendación
        const isSearchAdd = !!item.source_title &&
          item.source_title.trim().toLowerCase() === (item.movie_title ?? "").trim().toLowerCase();
        return (
        <div key={item.id} className={`${styles.item}${isMarkedViewed ? ` ${styles.marked}` : ""}`}>
          {item.movie_poster && (
            <img src={item.movie_poster} alt={item.movie_title}
              onClick={() => onOpenDetail(item)}
              title="Ver información"
              className={styles.poster}
            />
          )}
          <div className={styles.body}>
            <p className={`${styles.title}${isMarkedViewed ? ` ${styles.titleMarked}` : ""}`}>
              {item.movie_title}
              {item.movie_year && (
                <span className={styles.year}>
                  ({item.movie_year})
                </span>
              )}
            </p>
            {isMarkedViewed && (
              <span className={styles.badge}>
                ✓ {badge}
              </span>
            )}
            {isSearchAdd ? (
              <p className={styles.sourceSearch}>
                🔎 Buscada
              </p>
            ) : item.source_title && (
              <p className={styles.source}>
                Por qué viste <span className={styles.sourceTitle}>{item.source_title}</span>
              </p>
            )}
            {item.profile && (
              <span className={styles.profile}>
                {PROFILE_LABELS[item.profile] ?? item.profile}
              </span>
            )}
            {item.reason && (
              <p className={styles.reason}>
                {item.reason}
              </p>
            )}
          </div>

          {/* Marcar como ya vista desde la wishlist */}
          <button
            onClick={() => onMarkWatched(item)}
            className={styles.markBtn}
            title={markTitle}
          >✔</button>

          <button
            onClick={() => onRemove(item.movie_id)}
            className={styles.removeBtn}
            title="Quitar de wishlist"
          >✘</button>
        </div>
        );
      })}
    </>
  );
}