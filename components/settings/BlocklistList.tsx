// components/settings/BlocklistList.tsx
// Lista de bloqueados extraída de app/settings/page.tsx. Recibe los ítems y
// callbacks; la página posee el estado y las mutaciones.

"use client";

import React from "react";
import type { BlocklistItem } from "@/lib/use-lists";
import styles from "./BlocklistList.module.css";

interface BlocklistListProps {
  items: BlocklistItem[];
  emptyText: string;
  onRemove: (movieId: number) => void;
  onOpenDetail: (item: BlocklistItem) => void;
}

export default function BlocklistList({ items, emptyText, onRemove, onOpenDetail }: BlocklistListProps) {
  if (items.length === 0) {
    return (
      <div className={styles.empty}>
        {emptyText}
      </div>
    );
  }

  return (
    <>
      {items.map(item => (
        <div key={item.id} className={styles.item}>
          {item.movie_poster && (
            <img src={item.movie_poster} alt={item.movie_title}
              onClick={() => onOpenDetail(item)}
              title="Ver información"
              className={styles.poster}
            />
          )}
          <p className={styles.title}>
            {item.movie_title}
          </p>
          <button
            onClick={() => onRemove(item.movie_id)}
            title="Desbloquear"
            className={styles.unblockBtn}
          >
            ↺ Desbloquear
          </button>
        </div>
      ))}
    </>
  );
}