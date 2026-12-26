// components/MediaCarousel/MediaCarousel.tsx
// Carousel genérico compartido por Películas y Series (y cualquier categoría futura).
// Los campos comunes van en BaseMediaItem; los específicos se inyectan
// via renderExtraDetails (render prop) para no acoplar el componente a ninguna categoría.

import React, { useRef } from "react";
import ElectricBorder from "@/components/ElectricBorder";
import AudioPreviewButton from "@/components/AudioPreviewButton";
import { cn } from "@/lib/utils";
import styles from "./MediaCarousel.module.css";

// ── Campos compartidos por todas las categorías ───────────────────
export interface BaseMediaItem {
    id: number;
    title: string;
    baseyear?: string | number;
    year?: number;
    poster?: string;
    overview?: string;
    genres?: string[];
    runtime?: string;
    popularity?: number;
    vote_average?: string;
    cast?: string[];
    // campos de recomendación (no se muestran en el carousel pero viajan con el objeto)
    score?: number;
    profile?: string;
    reason?: string;
    keywords?: string[];
    // música (Deezer) — el preview de 30s y la metadata viajan con el item
    artist?: string;
    album?: string;
    preview?: string;
    duration?: number | null;
    release_date?: string | null;
}

interface MediaCarouselProps<T extends BaseMediaItem> {
    items: T[];
    currentIndex: number;
    onIndexChange: (i: number) => void;
    onSearch: (id: number) => void;
    accentColor?: string;          // color del borde/glow del poster activo
    searchLabel?: string;          // texto del botón "Ver similares"
    // Render prop: campos extra que van arriba del overview (director, networks, seasons…)
    renderExtraDetails?: (item: T) => React.ReactNode;
    onDetail?: (item: T) => void;             // click en poster central → modal
    onBlock?: (item: T) => void;             // bloquear desde búsqueda
    blocklistIds?: Set<number>;               // para mostrar estado bloqueado
    watchedIds?: Set<number>; //Usa electricborder verde
    onPlaceholderClick?: () => void;
}

function MetaTag({ icon, label }: { icon: string; label: string }) {
    return (
        <span className={styles.metaTag}>
            <span className={styles.metaIcon}>{icon}</span> {label}
        </span>
    );
}

export default function MediaCarousel<T extends BaseMediaItem>({
    items,
    currentIndex,
    onIndexChange,
    onSearch,
    accentColor = "#f7e3ba",
    searchLabel = "⟳ Ver similares",
    renderExtraDetails,
    onDetail,
    onBlock,
    blocklistIds,
    watchedIds,
    onPlaceholderClick,
}: MediaCarouselProps<T>) {
    const touchStartX = useRef<number | null>(null);

    // Generación de items: cambia SOLO cuando items cambia de referencia (nueva búsqueda).
    // La key del bounce wrapper usa esto en vez de currentIndex, así la animación
    // no se repite al navegar con las flechas.
    const itemsGenerationRef = useRef(0);
    const prevItemsRef = useRef(items);
    if (items !== prevItemsRef.current) {
        itemsGenerationRef.current++;
        prevItemsRef.current = items;
    }

    const current = items[currentIndex];
    if (!current) return null;

    // ── Placeholder "+" — render separado, sin 3D ni flechas ──
    const isPlaceholder = items.length === 1 && items[0].id === -1;
    if (isPlaceholder) {
      return (
        <div
          className={styles.placeholderRoot}
          style={{ "--accent": accentColor } as React.CSSProperties}
        >
          <div className={styles.inner}>
            <div className={cn(styles.leftCol, styles.leftColWide)}>
              <div
                onClick={() => onPlaceholderClick?.()}
                className={styles.placeholderBox}
              >
                <span className={styles.placeholderPlus}>✚</span>
              </div>
            </div>
          </div>
        </div>
      );
    }

    // Navegación infinita circular
    const prev = () => onIndexChange((currentIndex - 1 + items.length) % items.length);
    const next = () => onIndexChange((currentIndex + 1) % items.length);

    const onTouchStart = (e: React.TouchEvent) => { touchStartX.current = e.touches[0].clientX; };
    const onTouchEnd = (e: React.TouchEvent) => {
        if (touchStartX.current === null) return;
        const delta = touchStartX.current - e.changedTouches[0].clientX;
        if (Math.abs(delta) > 40) { if (delta > 0) next(); else prev(); }
        touchStartX.current = null;
    };

    return (
        <div
            className={styles.root}
            style={{ "--accent": accentColor } as React.CSSProperties}
        >
            <div className={styles.inner}>

                {/* ── Columna izquierda: coverflow 3D ── */}
                <div className={styles.leftCol}>
                    <div className={styles.arrowRow}>

                        {/* Flecha izquierda */}
                        <button
                            onClick={prev}
                            className={cn(styles.arrow, styles.arrowLeft)}
                        >↩</button>

                        {/* Escena 3D */}
                        <div
                            onTouchStart={onTouchStart}
                            onTouchEnd={onTouchEnd}
                            className={styles.scene}
                        >
                            {items.map((item, i) => {
                                const offset = i - currentIndex;
                                const norm = items.length === 3 && Math.abs(offset) > 1
                                    ? offset - Math.sign(offset) * items.length
                                    : offset;
                                const isActive = norm === 0;

                                // Poster + overlay: misma estructura siempre (activo/inactivo),
                                // solo cambia si lleva el wrapper de animación. Keys estables para
                                // que React no intente remover nodos que ya no son hijos.
                                const posterContent = item.poster ? (
                                    watchedIds?.has(item.id) ? (
                                        <ElectricBorder
                                            className={"Watched"}
                                            color="#4caf8a"
                                            speed={1.3}
                                            chaos={0.04}
                                            borderRadius={8}
                                        >
                                             <img
                                                 src={item.poster} alt={item.title} width={130}
                                                 className={styles.posterWatched}
                                             />
                                        </ElectricBorder>
                                    ) : (
                                        <img
                                            src={item.poster}
                                            alt={item.title}
                                            width={130}
                                            className={isActive ? styles.posterActive : styles.posterInactive}
                                        />)
                                ) : (
                                    <div className={isActive ? styles.noPosterActive : styles.noPosterInactive}>Sin póster</div>
                                );

                                const blockOverlay = blocklistIds?.has(item.id) ? (
                                    <div className={cn(
                                        styles.blockOverlayInactive,
                                        !onBlock && styles.blockOverlayInactiveNoBlock,
                                        isActive && styles.blockOverlayActive
                                    )}>
                                        <p className={isActive ? styles.blockLabelActive : styles.blockLabelInactive}>
                                            ⊘ Bloqueada
                                        </p>
                                        {onBlock && (
                                            <button
                                                onClick={(e) => { e.stopPropagation(); onBlock(item); }}
                                                className={isActive ? styles.unblockBtnActive : styles.unblockBtnInactive}
                                            >
                                                ↺ Desbloquear
                                            </button>
                                        )}
                                    </div>
                                ) : null;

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
                                                ? cn(styles.itemActive, onDetail ? styles.itemActiveDetail : styles.itemActiveDefault)
                                                : styles.itemInactive
                                        )}
                                        style={{
                                            "--offset": norm,
                                            "--z": isActive ? 0 : 100,
                                            "--scale": isActive ? 1.05 : 0.70,
                                        } as React.CSSProperties}
                                    >
                                        <div className={styles.posterWrap}>
                                            {isActive ? (
                                                // Activo: animación de bounce. Key por ítem + índice activo,
                                                // así se remonta (y se ve el rebote) cada vez que se activa
                                                // un ítem, incluso si ya estuvo activo antes.
                                                <div key={`bounce-wrap-${currentIndex}-${item.id}`} className={styles.bounceWrap}>
                                                    {posterContent}
                                                    {blockOverlay}
                                                </div>
                                            ) : (
                                                <>
                                                    {posterContent}
                                                    {blockOverlay}
                                                </>
                                            )}
                                            <AudioPreviewButton
                                                src={item.preview}
                                                className={styles.audioPreviewHover}
                                            />
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        {/* Flecha derecha */}
                        <button
                            onClick={next}
                            className={cn(styles.arrow, styles.arrowRight)}
                        >↪</button>
                    </div>

                    {/* Indicadores: se renderizan también con un solo ítem real, para conservar
                        el alto de la fila y que el botón de búsqueda quede donde el usuario lo
                        espera. El placeholder (id -1) no los muestra: ahí no hay navegación. */}
                    {items.length > 0 && current.id !== -1 && (
                        <div className={styles.dots}>
                            {items.map((_, i) => (
                                <div
                                    key={i}
                                    onClick={() => onIndexChange(i)}
                                    className={cn(styles.dot, i === currentIndex && styles.dotActive)}
                                />
                            ))}
                        </div>
                    )}
                    {current.id !== -1 && (
                        <>
                            <button
                                className={cn("btn-search", styles.searchBtn)}
                                onClick={() => onSearch(current.id)}
                            >
                                {searchLabel}
                            </button></>
                    )}
                </div>

                {/* ── Columna derecha: detalles ── */}
                {current.id !== -1 && (
                    <div
                        key={current.id}
                        className={styles.details}
                    >
                        <h4>
                            <span className={styles.title}>
                                {current.title}
                            </span>
                            {current.baseyear && (
                                <span className={styles.baseyear}>
                                    ({current.baseyear})
                                </span>
                            )}
                        </h4>

                        {/* Géneros */}
                        {current.genres && current.genres.length > 0 && (
                            <div className={styles.genres}>
                                {current.genres.map(g => (
                                    <span key={g} className={styles.genre}>{g}</span>
                                ))}
                            </div>
                        )}

                        {/* Meta común */}
                        <div className={styles.metaRow}>
                            {current.runtime && <MetaTag icon="⏱" label={current.runtime} />}
                            {current.vote_average && <MetaTag icon="★" label={current.vote_average} />}
                            {current.popularity && <MetaTag icon="↑" label={`Pop. ${current.popularity}`} />}
                        </div>

                        {/* Campos extra específicos de cada categoría (director, networks, seasons…) */}
                        <div className={styles.extra}
                        >{renderExtraDetails?.(current)}</div>

                        {/* Overview */}
                        {current.overview && (
                            <p className={styles.overview}>
                                {current.overview}
                            </p>
                        )}

                        {/* Cast (común a ambas categorías) */}
                        {current.cast && current.cast.length > 0 && (
                            <div className={styles.cast}>
                                <span className={styles.castLabel}>Reparto: </span>
                                <span className={styles.castNames}>{current.cast.join(", ")}</span>
                            </div>
                        )}

                    </div>)}
            </div>
        </div>
    );
}
