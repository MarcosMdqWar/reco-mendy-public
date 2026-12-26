// components/WishlistPanel.tsx
// Panel lateral que muestra la wishlist del usuario con el contexto
// de la recomendación (qué película base generó cada entrada).
// Se abre con un botón flotante en MediaPage.

"use client";
import React, { useState } from 'react';
import type { WishlistItem } from '@/lib/use-lists';
import { cn } from '@/lib/utils';
import styles from './WishlistPanel.module.css';

interface WishlistPanelProps {
  wishlist: WishlistItem[];
  accentColor: string;
  onRemove: (movieId: number) => void;
  onClose: () => void;
}

const PROFILE_LABELS: Record<string, string> = {
  saga:      'Saga',
  director:  'Director',
  genre:     'Género',
  cast:      'Elenco',
  discovery: 'Descubrimiento',
  plot:      'Trama',
  prompt:    'Descripción',
};

export default function WishlistPanel({ wishlist, accentColor, onRemove, onClose }: WishlistPanelProps) {
  const [removingId, setRemovingId] = useState<number | null>(null);

  const handleRemove = async (movieId: number) => {
    setRemovingId(movieId);
    await onRemove(movieId);
    setRemovingId(null);
  };

  return (
    // Overlay semitransparente
    <div
      onClick={onClose}
      className={styles.overlay}
      style={{ "--accent": accentColor } as React.CSSProperties}
    >
      {/* Panel — stopPropagation para que el click interno no cierre */}
      <div
        onClick={e => e.stopPropagation()}
        className={styles.panel}
      >
        {/* Header */}
        <div className={styles.header}>
          <div>
            <p className={styles.title}>
              ♥ Mi Wishlist
            </p>
            <p className={styles.count}>
              {wishlist.length} {wishlist.length === 1 ? 'título guardado' : 'títulos guardados'}
            </p>
          </div>
          <button
            onClick={onClose}
            className={styles.closeBtn}
          >
            ✕ Cerrar
          </button>
        </div>

        {/* Lista vacía */}
        {wishlist.length === 0 && (
          <div className={styles.empty}>
            <span className={styles.emptyHeart}>♡</span>
            <p className={styles.emptyText}>
              Guardá películas desde las recomendaciones usando el botón ♥
            </p>
          </div>
        )}

        {/* Items */}
        <div className={styles.items}>
          {wishlist.map(item => (
            <div
              key={item.id}
              className={cn(styles.item, removingId === item.movie_id && styles.itemRemoving)}
            >
              <div className={styles.itemRow}>
                {/* Poster */}
                {item.movie_poster && (
                  <img src={item.movie_poster} alt={item.movie_title}
                    className={styles.poster} />
                )}

                <div className={styles.info}>
                  {/* Título + año */}
                  <p className={styles.itemTitle}>
                    {item.movie_title}
                    {item.movie_year && (
                      <span className={styles.itemYear}>
                        ({item.movie_year})
                      </span>
                    )}
                  </p>

                  {/* Contexto de recomendación */}
                  {item.source_title && (
                    <p className={styles.source}>
                      Recomendada a partir de{' '}
                      <span className={styles.sourceTitle}>{item.source_title}</span>
                    </p>
                  )}

                  {/* Badge de perfil */}
                  {item.profile && (
                    <span className={styles.badge}>
                      {PROFILE_LABELS[item.profile] ?? item.profile}
                    </span>
                  )}

                  {/* Razón */}
                  {item.reason && (
                    <p className={styles.reason}>
                      {item.reason}
                    </p>
                  )}
                </div>

                {/* Botón quitar */}
                <button
                  onClick={() => handleRemove(item.movie_id)}
                  disabled={removingId === item.movie_id}
                  className={styles.removeBtn}
                  title="Quitar de wishlist"
                >
                  ✕
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
