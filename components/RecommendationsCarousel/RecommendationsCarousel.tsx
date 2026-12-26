"use client";

import React, { useRef, useState } from "react";
import ElectricBorder from "@/components/ElectricBorder";
import Sparkle from "react-sparkle";
import StarRating from "@/components/StarRating";
import { derivePlayedLabels } from "@/components/mediaTypeConfig";
import { cn } from "@/lib/utils";
import type { WishlistInput, WatchedInput, BlocklistInput } from "@/lib/use-lists";
import type { UsageResult } from "@/lib/use-usage";
import styles from "./RecommendationsCarousel.module.css";

interface RecoItem {
  id: number;
  title: string;
  year?: number;
  baseyear?: string | number;
  poster?: string;
  overview?: string;
  genres?: string[];
  reason?: string;
  profile?: string;
  seasons?: number;
  networks?: string[];
  cast?: string[];
}

interface Props {
  items: RecoItem[];
  currentIndex: number;
  onIndexChange: (i: number) => void;
  onDetail: (item: RecoItem) => void;
  onExplanation: (item: RecoItem, baseTitle: string) => void;
  explanations: Record<number, string>;
  loadingExplanations: Record<number, boolean>;
  baseMovieTitle: string;
  accentColor: string;
  toggleWishlist: (movie: WishlistInput, source: { id?: number; title: string }) => void;
  toggleWatched: (movie: WatchedInput) => void;
  toggleBlocklist: (movie: BlocklistInput) => void;
  wishlistIds: Set<number>;
  watchedIds: Set<number>;
  blocklistIds: Set<number>;
  usage: UsageResult | null;
  loggedIn: boolean;
  ratings?: Map<number, number>;
  onRate?: (movieId: number, rating: number) => void;
  playedLabel?: string; // "Ya vista" (audiovisual, default); videojuegos pasa "Ya jugado"
}

const POSTER_W = 144;

const PLOT_COLOR = "#7899cd";
const PROMPT_COLOR = "#8ec9ff"; // celeste claro, distinto del azul acero de Por trama
const isPlotLike = (p?: string) => p === "plot" || p === "prompt";
const profileColor = (p?: string) => (p === "prompt" ? PROMPT_COLOR : PLOT_COLOR);

export default function RecommendationsCarousel({
  items,
  currentIndex,
  onIndexChange,
  onDetail,
  onExplanation,
  explanations,
  loadingExplanations,
  baseMovieTitle,
  accentColor,
  toggleWishlist,
  toggleWatched,
  toggleBlocklist,
  wishlistIds,
  watchedIds,
  blocklistIds,
  usage,
  loggedIn,
  ratings,
  onRate,
  playedLabel = "Ya vista",
}: Props) {
  // Labels del botón "vista/jugado" derivadas del root: el default
  // "Ya vista" reproduce exactamente los labels audiovisuales actuales.
  const played = derivePlayedLabels(playedLabel);
  const touchStartX = useRef<number | null>(null);
  const [hoveredWhyId, setHoveredWhyId] = useState<number | null>(null);
  const [hoveredWishlistId, setHoveredWishlistId] = useState<number | null>(null);
  const [hoveredWatchedId, setHoveredWatchedId] = useState<number | null>(null);

  if (items.length === 0) return null;

  const current = items[currentIndex];
  if (!current) return null;

  const plotLike = isPlotLike(current.profile);

  // Navegación circular
  const prev = () => onIndexChange((currentIndex - 1 + items.length) % items.length);
  const next = () => onIndexChange((currentIndex + 1) % items.length);

  const onTouchStart = (e: React.TouchEvent) => { touchStartX.current = e.touches[0].clientX; };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const delta = touchStartX.current - e.changedTouches[0].clientX;
    if (Math.abs(delta) > 40) { if (delta > 0) next(); else prev(); }
    touchStartX.current = null;
  };

  // ── Render helpers ──
  const renderPosterImg = (item: RecoItem, active: boolean, watched: boolean, wishlisted: boolean) => {
    const addHeart = (el: React.ReactNode) => {
      if (!wishlisted) return el;
      return (
        <div className={styles.heartWrap}>
          {el}
          <span className={styles.heartIcon}>♥</span>
        </div>
      );
    };

    if (!item.poster) {
      return addHeart(
        <div className={styles.noPoster}>Sin póster</div>
      );
    }

    if (isPlotLike(item.profile)) {
      return addHeart(
        <ElectricBorder className={`plot-border ${styles.electricPoster}`} color={profileColor(item.profile)} speed={0.8} chaos={0.04}>
          <img
            src={item.poster} alt={item.title} width={POSTER_W}
            className={cn(styles.posterImg, styles.posterPlot)}
            style={{ "--profile-color": profileColor(item.profile) } as React.CSSProperties}
          />
        </ElectricBorder>
      );
    }

    if (watched) {
      return addHeart(
        <ElectricBorder className={`Watched ${styles.electricPoster}`} color="#4caf8a" speed={1.0} chaos={0.04}>
          <img
            src={item.poster} alt={item.title} width={POSTER_W}
            className={cn(styles.posterImg, styles.posterWatched)}
          />
        </ElectricBorder>
      );
    }

    return addHeart(
      <img
        src={item.poster} alt={item.title} width={POSTER_W}
        className={cn(styles.posterImg, active ? styles.posterAccentActive : styles.posterAccentInactive)}
      />
    );
  };

  const renderPosterWithOverlay = (item: RecoItem) => {
    const blocked = blocklistIds.has(item.id);
    return (
      <div className={styles.posterWrap}>
        {renderPosterImg(item, true, watchedIds.has(item.id), wishlistIds.has(item.id))}
        {blocked && (
          <div className={styles.blockOverlay}>
            <p className={styles.blockLabel}>
              ⊘ Bloqueada
            </p>
            <button
              onClick={(e) => { e.stopPropagation(); toggleBlocklist({ movie_id: item.id, movie_title: item.title, movie_poster: item.poster, genres: item.genres }); }}
              className={styles.unblockBtn}
            >
              ↺ Desbloquear
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className={styles.root}
      style={
        {
          "--accent": accentColor,
          ...(plotLike ? { "--plot-color": profileColor(current.profile) } : {}),
        } as React.CSSProperties
      }
    >
      {/* ── Texto de ayuda ── */}
      <p className={styles.helpText}>
        Presione en el poster para ver información relevante
      </p>

      {/* Título */}
      <h5 className={styles.titleRow}>
        <span className={cn(styles.titleText, plotLike && styles.titleTextPlot)}>
          {current.title}
        </span>
        {(current.year || current.baseyear) && (
          <span className={styles.baseyear}>
            ({current.baseyear || current.year})
          </span>
        )}
      </h5>

      {/* Reason */}
      {current.reason && (
        <p className={cn(styles.reason, plotLike && styles.reasonPlot)}>
          <strong className={styles.reasonLabel}>Razón:</strong>{" "}
          <span className={plotLike ? styles.reasonTextPlot : undefined}>
            {current.reason}
          </span>
        </p>
      )}

      {/* ── 3D Coverflow ── */}
      <div className={styles.content}>
        {/* Escena 3D (sin flechas laterales) */}
        <div
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
          className={styles.scene}
        >
          {items.map((item, i) => {
            // Normalización circular pareja para cualquier cantidad de items
            const total = items.length;
            let norm = i - currentIndex;
            const half = Math.floor((total - 1) / 2);
            if (norm > half) norm -= total;
            if (norm < -half) norm += total;

            const isActive = norm === 0;
            const absNorm = Math.abs(norm);
            const sign = Math.sign(norm);

            const rotateY = norm * 9;                                   // 38° por paso
            const translateX = Math.pow(absNorm, 0.93) * sign * 182; // era 115
            const translateZ = isActive ? 150 : -absNorm * 120;               // hacia atrás (negativo)
            const scaleFactor = isActive ? 1.01 : Math.max(0.4, 1 - absNorm * 0.03);
            const opacityVal = isActive ? 1 : Math.max(0, 1 - absNorm * 0.2);
            const zIdx = isActive ? 10 : Math.max(1, 6 - absNorm);   // cercanos > lejanos

            return (
              <div
                key={item.id}
                onClick={() => {
                  if (!isActive) { onIndexChange(i); return; }
                  if (onDetail) onDetail(item);
                }}
                className={cn(
                  styles.item,
                  isActive
                    ? cn(
                      styles.itemActive,
                      typeof onDetail === "function" ? styles.itemActiveDetail : styles.itemActiveDefault
                    )
                    : styles.itemInactive
                )}
                style={{
                  "--tx": translateX,
                  "--tz": translateZ,
                  "--ry": rotateY,
                  "--scale": scaleFactor,
                  "--opacity": opacityVal,
                  "--z": zIdx,
                } as React.CSSProperties}
              >
                {isActive ? (
                  <div className={styles.bounceWrap}>
                    {renderPosterWithOverlay(item)}
                  </div>
                ) : blocklistIds.has(item.id) ? (
                  renderPosterWithOverlay(item)
                ) : (
                  renderPosterImg(item, false, watchedIds.has(item.id), wishlistIds.has(item.id))
                )}
              </div>
            );
          })}
        </div>

        {/* Navegación: flechas + indicadores en la misma fila */}
        {items.length > 1 && (
          <div className={styles.navRow}>
            {/* ← */}
            <button
              onClick={prev}
              className={styles.arrow}
            >↩</button>

            {/* Indicadores — si es plot usan azul */}
            {items.map((_, i) => (
              <div
                key={i}
                onClick={() => onIndexChange(i)}
                className={cn(
                  styles.dot,
                  i === currentIndex && (plotLike ? styles.dotActivePlot : styles.dotActive)
                )}
              />
            ))}

            {/* → */}
            <button
              onClick={next}
              className={styles.arrow}
            >↪</button>
          </div>
        )}
      </div>

      {/* ── Info + Botones de la película activa ── */}
      <div className={styles.info}>

        {/* Botones de acción */}
        <div className={styles.actions}>

          {/* ── List actions (solo loggedIn) ── */}
          {loggedIn && (
            <>
              {/* ♥ Wishlist */}
              <button
                onClick={() => toggleWishlist(
                  {
                    movie_id: current.id,
                    movie_title: current.title,
                    movie_poster: current.poster,
                    movie_year: current.baseyear ? Number(current.baseyear) : current.year,
                    movie_overview: current.overview,
                    profile: current.profile,
                    reason: current.reason,
                    genres: current.genres,
                  },
                  { id: undefined, title: baseMovieTitle }
                )}
                title={wishlistIds.has(current.id) ? "Quitar de wishlist" : "Guardar en wishlist"}
                onMouseEnter={() => setHoveredWishlistId(current.id)}
                onMouseLeave={() => setHoveredWishlistId(null)}
                className={cn(
                  styles.actionBase,
                  styles.wishlistBtn,
                  hoveredWishlistId === current.id
                    ? styles.wishlistHover
                    : wishlistIds.has(current.id) ? styles.wishlistActive : undefined
                )}
              >
                {wishlistIds.has(current.id)
                  ? "♥ Guardada"
                  : hoveredWishlistId === current.id
                    ? "♥ Guardar"
                    : "♡ Guardar"}
              </button>

              {/* ✓ Ya vista */}
              <button
                onClick={() => toggleWatched({
                  movie_id: current.id,
                  movie_title: current.title,
                  movie_poster: current.poster,
                  movie_year: current.baseyear ? Number(current.baseyear) : current.year,
                  movie_overview: current.overview,
                  genres: current.genres,
                })}
                title={watchedIds.has(current.id) ? `Marcar como no ${played.shortLower}` : `Marcar como ya ${played.shortLower}`}
                onMouseEnter={() => setHoveredWatchedId(current.id)}
                onMouseLeave={() => setHoveredWatchedId(null)}
                className={cn(
                  styles.actionBase,
                  styles.watchedBtn,
                  hoveredWatchedId === current.id
                    ? styles.watchedHover
                    : watchedIds.has(current.id) ? styles.watchedActive : undefined
                )}
              >
                {watchedIds.has(current.id)
                  ? `✓ ${played.shortTitle}`
                  : hoveredWatchedId === current.id
                    ? `✓ ${played.full}`
                    : `○ ${played.full}`}
              </button>

              {/* 🚫 Blocklist */}
              <button
                onClick={() => toggleBlocklist({
                  movie_id: current.id,
                  movie_title: current.title,
                  movie_poster: current.poster,
                  genres: current.genres,
                })}
                title={blocklistIds.has(current.id) ? "Desbloquear" : "No recomendar más"}
                className={cn(
                  styles.actionBase,
                  styles.blockBtn,
                  blocklistIds.has(current.id) && styles.blockBtnBlocked
                )}
              >
                {blocklistIds.has(current.id) ? "↺ Desbloquear" : "⊘ Bloquear"}
              </button>
            </>
          )}
        </div>

        {/* ⭐ StarRating si ya fue vista */}
        {loggedIn && watchedIds.has(current.id) && ratings !== undefined && (
          <div className={styles.ratingWrap}>
            <div className={styles.ratingLabel}>
              Tu puntuación
            </div>
            <StarRating
              value={ratings.get(current.id) ?? null}
              onChange={(val) => onRate?.(current.id, val)}
              size="md"
              accentColor="#f7e3ba"
            />
          </div>
        )}

        <div className={styles.whyRow}>
          {/* ── Por Qué? ── */}
          <button
            className={cn(
              "btn-ia",
              styles.whyBtn,
              usage && !usage.features.explanation && styles.whyBtnDisabled
            )}
            onClick={() => onExplanation(current, baseMovieTitle)}
            onMouseEnter={() => setHoveredWhyId(current.id)}
            onMouseLeave={() => setHoveredWhyId(null)}
          >
            {hoveredWhyId === current.id && (
              <Sparkle key={`why-${current.id}`} color="#976bff" count={16} minSize={4} maxSize={8} fadeOutSpeed={20} flicker={false} />
            )}
            <span className={styles.whyLabel}>
              {usage && !usage.features.explanation ? "✧¿Por qué? (Mid+)" : "✧¿Por qué?✧"}
            </span>
          </button>
        </div>

        {/* ── Explanation/Explicacion ── */}
        {explanations[current.id] && (
          <div
            className={cn(
              styles.explanation,
              plotLike && styles.explanationPlot,
              loadingExplanations[current.id] && styles.explanationLoading
            )}
          >
            {explanations[current.id]}
          </div>
        )}
      </div>
    </div>
  );
}
