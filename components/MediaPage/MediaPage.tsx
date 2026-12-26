"use client";

import { useState, useRef, useEffect } from "react";
import React from 'react';
import { useRouter } from "next/navigation";
import { getRandomLoadingMessage } from "@/lib/random-loading-quote";

import ElectricBorder from '@/components/ElectricBorder';
import { DiaTextReveal } from "@/components/ui/dia-text-reveal"
import { Input } from 'antd';
import '@/app/customAntd.css';

import MediaCarousel, { BaseMediaItem } from "@/components/MediaCarousel";

import { checkUsage, type UsageResult } from "@/lib/use-usage";
import UsageBadge from "@/components/usage-badge";
import { isLoggedIn } from "@/lib/pocketbase";

import { useLists } from "@/lib/use-lists";
import WishlistPanel from "@/components/WishlistPanel";
import MediaDetailModal from "@/components/MediaDetailModal";
import RecommendationsCarousel from "@/components/RecommendationsCarousel";


import GenreSelector from "@/components/GenreSelector";
import TMDbAttribution from "@/components/TMDbAttribution";
import IGDBAttribution from "@/components/IGDBAttribution";
import DeezerAttribution from "@/components/DeezerAttribution";
import { getCrossRecommendationLabel } from "@/components/mediaTypeConfig";
import type { MediaType } from "@/components/mediaTypeConfig";
import { cn } from "@/lib/utils";
import styles from "./MediaPage.module.css";

interface MediaItem extends BaseMediaItem {
  director?: string;
  seasons?: number;
  networks?: string[];
  creators?: string[];
  studio?: string;       // videojuegos (GameItem.studio)
  platforms?: string[];  // videojuegos (GameItem.platforms)
  artist?: string;       // música (track.artist)
  album?: string;        // música (track.album)
  mediaType?: MediaType; // cross-result hint: peliculas|series from from=videojuegos
}

// Props para flexibilizar el comportamiento entre Películas y Series
interface MediaPageProps {
  apiPath: string;
  searchQueryParam: string;
  titleType: string;
  titleHighlightColor: string;
  accentColor: string;
  /** Placeholder por defecto (si no se especifican los de tipo). */
  searchPlaceholder?: string;
  /** Placeholder cuando el tipo es canción. */
  searchPlaceholderTrack?: string;
  /** Placeholder cuando el tipo es álbum. */
  searchPlaceholderAlbum?: string;
  emptySearchError: string;
  notFoundErrorText: (query: string) => string;
  searchClassName: string;
  renderExtraDetails: (item: MediaItem) => React.ReactNode;
  /** Tabs secundarios de tipo de búsqueda (ej: Canciones / Álbumes). */
  searchTypes?: { value: string; label: string }[];
  /** Nombre del query param que viaja a /buscar, /random y /recomendacion. */
  searchTypeParam?: string;
  /** Desactiva por completo las listas de usuario (wishlist/blocklist/watched). */
  disableLists?: boolean;
}

const { Search } = Input;
// ── Placeholder para el carousel antes de que el usuario busque ──
const EMPTY_PLACEHOLDER: MediaItem = {
  id: -1,
  title: "Buscar película...",
  poster: undefined,
  overview: undefined,
  genres: [],
};

// ── Búsqueda por prompt ──
const MAX_PROMPT_LENGTH = 500;

// ── Página principal ──────────────────────────────────────────────
export default function MediaPage({
  apiPath,
  searchQueryParam,
  titleType,
  titleHighlightColor,
  accentColor,
  searchPlaceholder = "",
  searchPlaceholderTrack,
  searchPlaceholderAlbum,
  emptySearchError,
  notFoundErrorText,
  searchClassName,
  renderExtraDetails,
  searchTypes,
  searchTypeParam = "type",
  disableLists = false,
}: MediaPageProps) {

  const router = useRouter();
  const [movies, setMovies] = useState<MediaItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [recommendations, setRecommendations] = useState<MediaItem[]>([]);
  const [recoCurrentIndex, setRecoCurrentIndex] = useState(0);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingRecommendations, setLoadingRecommendations] = useState(false);
  const [promptQuery, setPromptQuery] = useState("");
  const [loadingPrompt, setLoadingPrompt] = useState(false);
  const charsLeft = MAX_PROMPT_LENGTH - promptQuery.length;
  // El botón de prompt se deshabilita con menos de 5 caracteres o mientras busca
  const promptDisabled = promptQuery.trim().length < 5 || loadingPrompt;
  const isLoadingRecs = useRef(false); // ref síncrona para evitar doble click
  const hasLoadedOnce = useRef(false); // true después del primer resultado exitoso
  const [explanations, setExplanations] = useState<Record<number, string>>({});
  const [loadingExplanations, setLoadingExplanations] = useState<Record<number, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  // ── Mounted flag — evita hydration mismatch con isLoggedIn() ──────
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  // Resetear el índice del carousel de recomendaciones cuando empieza un lote
  // nuevo. Depende del largo y no del array: el SSE hace append ítem por ítem,
  // así que con [recommendations] el índice volvía a 0 en cada llegada.
  useEffect(() => {
    if (recommendations.length === 0) setRecoCurrentIndex(0);
  }, [recommendations.length]);
  // Limpiar la recomendación cruzada cuando cambia el contenido base
  useEffect(() => { setCrossItem(null); }, [movies, currentIndex]);
  // Auto-scroll suave — solo la PRIMERA vez que aparecen recomendaciones
  const recoContainerRef = useRef<HTMLDivElement>(null);
  const hasAutoScrolled = useRef(false);
  useEffect(() => {
    if (recommendations.length > 0 && !hasAutoScrolled.current) {
      hasAutoScrolled.current = true;
      requestAnimationFrame(() => {
        recoContainerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
    if (recommendations.length === 0) {
      hasAutoScrolled.current = false; // reset para próxima búsqueda
    }
  }, [recommendations]);
  // ── Usage / auth ──────────────────────────────────────────────────
  const [usage, setUsage] = useState<UsageResult | null>(null);
  const [loadingUsage, setLoadingUsage] = useState(false);
  const [showWishlist, setShowWishlist] = useState(false);

  const {
    wishlist, wishlistIds, blocklistIds, watchedIds, excludedFromRecoIds,
    toggleWishlist, toggleBlocklist, toggleWatched, removeFromWishlist,
    ratings, rateMovie,
  } = useLists(apiPath.replace('/api/', ''), { enabled: !disableLists });

  // ── Tipo de búsqueda opcional (ej: canciones vs álbumes) ─────────
  const [searchType, setSearchType] = useState<string>(searchTypes?.[0]?.value ?? "");
  const buildTypeQuery = (type?: string) =>
    type ? `&${searchTypeParam}=${encodeURIComponent(type)}` : "";
  const typeQuery = buildTypeQuery(searchType);
  const currentPlaceholder = searchType === "album"
    ? (searchPlaceholderAlbum ?? searchPlaceholder)
    : (searchPlaceholderTrack ?? searchPlaceholder);

  const [detailItem, setDetailItem] = useState<MediaItem | null>(null);

  // ── Recomendación cruzada (PRO) ──────────────────────────────────
  // Page media type — one of peliculas | series | videojuegos.
  // GenreSelector, the detail modal, the carousel playedLabel and the footer
  // attribution all branch on it.
  const mediaType: MediaType =
    apiPath.includes("videojuegos") ? "videojuegos"
      : apiPath.includes("series") ? "series"
        : apiPath.includes("musica") ? "musica"
          : "peliculas";
  const crossMediaType = apiPath.replace('/api/', '');        // "peliculas" | "series" | "videojuegos"
  const [crossItem, setCrossItem] = useState<MediaItem | null>(null);
  const [loadingCross, setLoadingCross] = useState(false);

  // Conocer el plan al montar (para mostrar el botón PRO sin esperar a recomendar)
  useEffect(() => {
    if (mounted && isLoggedIn()) {
      checkUsage().then(setUsage).catch(() => {});
    }
  }, [mounted]);

  const searchRef = useRef<React.ComponentRef<typeof Search> | null>(null);

  type SearchMode = "buscar" | "genero" | "prompt";
  const [searchMode, setSearchMode] = useState<SearchMode>("buscar");

  // ── 1 Aleatorio ──────────────────────────────────────────────────
  const getRandom = async () => {
    setError(null);
    setMovies([]);
    setCurrentIndex(0);
    setRecommendations([]);
    setExplanations({});
    setLoading(true);
    try {
      const res = await fetch(`${apiPath}/random?t=${Date.now()}${typeQuery}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`random respondió ${res.status}`);
      const data = await res.json();
      setMovies(Array.isArray(data) ? data : [data]);
      hasLoadedOnce.current = true;
    } catch (e) {
      console.error(e);
      setError("No se pudieron cargar los títulos.");
      setTimeout(() => setError(null), 4000);
    } finally {
      setLoading(false);
    }
  };
  // ── 2 Buscar ────
  const searchMedia = async (overrideType?: string) => {
    if (!query.trim()) return;
    setRecommendations([]);
    setExplanations({});
    setError(null);
    setLoading(true);
    try {
      const res = await fetch(
        `${apiPath}/buscar?${searchQueryParam}=${encodeURIComponent(query)}${buildTypeQuery(overrideType ?? searchType)}`,
        {
          headers: {
            // Solo blocklist — watched sigue apareciendo en búsqueda
            'X-Block-Search': [...blocklistIds].join(','),
          },
        }
      );
      if (res.status === 404) {
        setError(notFoundErrorText(query));
        setMovies([]);
        return;
      }
      if (!res.ok) throw new Error("Error en el servidor");
      const data = await res.json();
      setMovies(data);
      setCurrentIndex(Math.floor(data.length / 2));
      hasLoadedOnce.current = true;
    } catch (err) {
      console.error(err);
      setError(notFoundErrorText(query));
    } finally {
      setLoading(false);
    }
  };
  // ── 3 Recs ────
  const getRecommendations = async (itemId: number) => {
    // Evitar doble click — ref síncrona, ignora si ya hay una petición en curso
    if (isLoadingRecs.current) return;
    isLoadingRecs.current = true;
    // Verificar auth primero — sin login, mostrar error y no continuar
    if (!isLoggedIn()) {
      isLoadingRecs.current = false; // no dejar el ref trabado
      setError("Iniciá sesión para obtener recomendaciones.");
      setTimeout(() => setError(null), 4000);
      return;
    }
    setLoadingUsage(true);
    const result = await checkUsage();
    setUsage(result);
    setLoadingUsage(false);
    if (!result.allowed) {
      isLoadingRecs.current = false; // no dejar el ref trabado
      setError(result.error ?? "Límite diario alcanzado.");
      setTimeout(() => setError(null), 5000);
      return;
    }
    setRecommendations([]);
    setLoadingRecommendations(true);
    try {
      const res = await fetch(`${apiPath}/recomendacion?id=${itemId}${typeQuery}`, {
        headers: {
          'X-Allow-Plot': String(result.features.plot),
          // excludedFromRecoIds = blocklist + watched → ambos excluidos de recomendaciones
          'X-Blocked-Ids': [...excludedFromRecoIds].join(','),
          // blocklistIds solo → excluidos también de búsqueda (para pasarle al buscar/route si se implementa)
          'X-Block-Search': [...blocklistIds].join(','),
        },
      });
      const reader = res.body?.getReader();
      if (!reader) return;
      const decoder = new TextDecoder();
      let partialChunk = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const lines = (partialChunk + decoder.decode(value, { stream: true })).split("\n");
        partialChunk = lines.pop() || "";
        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          try {
            const data = JSON.parse(line.slice(6));
            if (data.error) {
              setError(data.error);
              setTimeout(() => setError(null), 5000);
            } else if (data.id && !excludedFromRecoIds.has(data.id)) {
              setRecommendations(prev => prev.some(s => s.id === data.id) ? prev : [...prev, data]);
            }
          } catch { /* chunk malformado */ }
        }
      }
    } catch (e) {
      console.error("SSE Error:", e);
    } finally {
      setLoadingRecommendations(false);
      isLoadingRecs.current = false;
    }
  };

  // Recomendaciones por género — sin película base
  const getRecommendationsByGenre = async (genreIds: number[]) => {
    if (isLoadingRecs.current) return;
    isLoadingRecs.current = true;
    if (!isLoggedIn()) {
      isLoadingRecs.current = false; // no dejar el ref trabado
      setError("Iniciá sesión para obtener recomendaciones.");
      setTimeout(() => setError(null), 4000);
      return;
    }

    setLoadingUsage(true);
    const result = await checkUsage();
    setUsage(result);
    setLoadingUsage(false);

    if (!result.allowed) {
      isLoadingRecs.current = false; // no dejar el ref trabado
      setError(result.error ?? "Límite diario alcanzado.");
      setTimeout(() => setError(null), 5000);
      return;
    }

    setRecommendations([]);
    setLoadingRecommendations(true);
    try {
      const res = await fetch(
        `${apiPath}/por-genero?genres=${genreIds.join(",")}`,
        {
          headers: {
            "X-Blocked-Ids": [...excludedFromRecoIds].join(","),
          },
        }
      );
      const reader = res.body?.getReader();
      if (!reader) return;
      const decoder = new TextDecoder();
      let partial = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const lines = (partial + decoder.decode(value, { stream: true })).split("\n");
        partial = lines.pop() || "";
        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          try {
            const data = JSON.parse(line.slice(6));
            if (data.error) {
              setError(data.error);
              setTimeout(() => setError(null), 5000);
            } else if (data.id && !excludedFromRecoIds.has(data.id)) {
              setRecommendations(prev =>
                prev.some(r => r.id === data.id) ? prev : [...prev, data]
              );
            }
          } catch { /* chunk malformado */ }
        }
      }
    } catch (e) {
      console.error("Error por-genero:", e);
    } finally {
      setLoadingRecommendations(false);
      isLoadingRecs.current = false;
    }
  };

  // Recomendaciones por prompt — RAG on-the-fly sin película base
  const getRecommendationsByPrompt = async () => {
    if (loadingPrompt || isLoadingRecs.current) return;
    isLoadingRecs.current = true;
    if (!isLoggedIn()) {
      setError("Iniciá sesión para obtener recomendaciones.");
      setTimeout(() => setError(null), 4000);
      isLoadingRecs.current = false;
      return;
    }

    setLoadingUsage(true);
    const result = await checkUsage();
    setUsage(result);
    setLoadingUsage(false);

    if (!result.allowed) {
      setError(result.error ?? "Límite diario alcanzado.");
      setTimeout(() => setError(null), 5000);
      isLoadingRecs.current = false;
      return;
    }

    setRecommendations([]);
    setLoadingRecommendations(true);
    setLoadingPrompt(true);
    try {
      const res = await fetch(
        `${apiPath}/por-prompt`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Blocked-Ids": [...excludedFromRecoIds].join(","),
          },
          body: JSON.stringify({ prompt: promptQuery.trim() }),
        }
      );
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setError(errData.error ?? "Error al procesar el prompt.");
        setTimeout(() => setError(null), 5000);
        return;
      }
      const reader = res.body?.getReader();
      if (!reader) return;
      const decoder = new TextDecoder();
      let partial = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const lines = (partial + decoder.decode(value, { stream: true })).split("\n");
        partial = lines.pop() || "";
        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          try {
            const data = JSON.parse(line.slice(6));
            if (data.error) {
              setError(data.error);
              setTimeout(() => setError(null), 5000);
            } else if (data.id && !excludedFromRecoIds.has(data.id)) {
              setRecommendations(prev =>
                prev.some(r => r.id === data.id) ? prev : [...prev, data]
              );
            }
          } catch { /* chunk malformado */ }
        }
      }
    } catch (e) {
      console.error("Error por-prompt:", e);
      setError("Error al procesar el prompt.");
      setTimeout(() => setError(null), 5000);
    } finally {
      setLoadingRecommendations(false);
      setLoadingPrompt(false);
      isLoadingRecs.current = false;
    }
  };

  // ── 4 LLM ────
  const getExplanation = async (item: MediaItem, baseTitle: string) => {
    // Verificar auth
    if (!isLoggedIn()) {
      setError("Iniciá sesión para obtener explicaciones.");
      setTimeout(() => setError(null), 4000);
      return;
    }
    // Verificar que el plan tenga acceso a LLM
    if (usage && !usage.features.explanation) {
      setError("La explicación con IA está disponible desde el plan Mid.");
      setTimeout(() => setError(null), 4000);
      return;
    }
    const randomMsg = getRandomLoadingMessage(mediaType);
    setLoadingExplanations(prev => ({ ...prev, [item.id]: true }));
    setExplanations(prev => ({ ...prev, [item.id]: randomMsg }));
    try {
      const res = await fetch(`${apiPath}/explicacion`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: item.title,
          base: baseTitle,
          reason: item.reason,
          year: item.year,
          baseyear: movies[currentIndex]?.baseyear || movies[currentIndex]?.year,
          overview: item.overview,
          baseOverview: movies[currentIndex]?.overview,
          genres: item.genres,
          keywords: item.keywords,
        }),
      });

      const reader = res.body?.getReader();
      if (!reader) throw new Error("No stream");
      const decoder = new TextDecoder();
      let accumulated = "";
      setExplanations(prev => ({ ...prev, [item.id]: "" }));

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        accumulated += decoder.decode(value, { stream: true });
        setExplanations(prev => ({ ...prev, [item.id]: accumulated }));
      }
    } catch (e) {
      setExplanations(prev => ({ ...prev, [item.id]: "No pude obtener una explicación." }));
      console.error(e);
    } finally {
      setLoadingExplanations(prev => ({ ...prev, [item.id]: false }));
    }
  };

  // ── 5 Cross (PRO) ────
  const getCrossRecommendation = async () => {
    const base = movies[currentIndex];
    if (!base) return;
    if (!isLoggedIn()) {
      setError("Iniciá sesión para obtener recomendaciones cruzadas.");
      setTimeout(() => setError(null), 4000);
      return;
    }
    setCrossItem(null);
    setLoadingCross(true);
    try {
      const typeParam = crossMediaType === "musica" && searchType ? `&type=${searchType}` : "";
      const res = await fetch(`/api/cross/recomendacion?from=${crossMediaType}&fromId=${base.id}${typeParam}`);
      if (res.status === 403) {
        setError("La recomendación cruzada es exclusiva del plan PRO.");
        setTimeout(() => setError(null), 4000);
        return;
      }
      if (!res.ok) throw new Error("Error en el servidor");
      const reader = res.body?.getReader();
      if (!reader) return;
      const decoder = new TextDecoder();
      let partial = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const lines = (partial + decoder.decode(value, { stream: true })).split("\n");
        partial = lines.pop() || "";
        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          try {
            const data = JSON.parse(line.slice(6));
            if (data.id) {
              const cross: MediaItem = { ...data };
              setCrossItem(cross);
            } else if (data.error) {
              setError(data.error);
              setTimeout(() => setError(null), 5000);
            }
          } catch { /* chunk malformado */ }
        }
      }
    } catch (e) {
      console.error("Cross SSE Error:", e);
      setError("No se pudo obtener la recomendación cruzada.");
      setTimeout(() => setError(null), 5000);
    } finally {
      setLoadingCross(false);
    }
  };

  // ── JSX ───────────────────────────────────────────────────────────
  return (
    <div
      className={styles.root}
      style={{
        "--accent": accentColor,
        "--title-highlight": titleHighlightColor,
      } as React.CSSProperties}
    >
      {/* Badge de plan/uso — esquina superior izquierda */}
      <UsageBadge usage={usage} loading={loadingUsage} />

      {/* Botón flotante wishlist — solo visible si hay sesión */}
      {mounted && isLoggedIn() && !disableLists && (
        <button
          onClick={() => setShowWishlist(true)}
          className={cn(styles.wishlistBtn, wishlist.length > 0 && styles.wishlistBtnActive)}
        >
          ♥ Wishlist {wishlist.length > 0 && `(${wishlist.length})`}
        </button>
      )}

      {/* Panel wishlist */}
      {showWishlist && !disableLists && (
        <WishlistPanel
          wishlist={wishlist}
          accentColor={accentColor}
          onRemove={removeFromWishlist}
          onClose={() => setShowWishlist(false)}
        />
      )}

      <p className={styles.pageTitle}>
        Recomendador de{" "}
        <span className={styles.titleHighlight}>
          {titleType}
        </span>
      </p>

      {/* Buscador
      <div style={{ padding: "2px 0" }}>
        <div style={{
          display: "flex", flexWrap: "wrap", flexDirection: "row", alignItems: "center",
          justifyContent: "center", margin: "5px auto 10px auto", gap: "12px",
        }}>
          <Search
            placeholder={currentPlaceholder}
            className={searchClassName}
            size="large"
            value={query}
            onChange={e => setQuery(e.target.value)}
            allowClear
            enterButton={
              <div style={{ display: "flex", alignItems: "center", justifyContent: "center", fontWeight: "bold" }}>
                <svg width="30" height="45" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" />
                </svg>
              </div>
            }
            loading={loading}
            style={{ width: "300px", alignContent: "center", fontFamily: "inherit" }}
            onSearch={(value, _, info) => {
              if (info?.source === "clear") { setError(null); return; }
              if (!value.trim()) { setError(emptySearchError); setTimeout(() => setError(null), 3000); return; }
              searchMedia();
            }}
          />
          <button className="btn-random" onClick={getRandom}>
            <img src="/dados_y.png" alt="dados" width={45} style={{ display: "inline", cursor: "pointer" }} />
          </button>
        </div>
      </div> */}

      {/* Tabs de tipo de búsqueda (ej: Canciones / Álbumes) — mismo estilo que los modos */}
      {searchTypes && searchTypes.length > 1 && (
        <div className={styles.tabs}>
          {searchTypes.map(t => (
            <button key={t.value} onClick={() => {
              if (t.value === searchType) return;
              setSearchType(t.value);
              setRecommendations([]);
              setExplanations({});
              setCurrentIndex(0);
              // Mismo término, otra categoría: repetir la búsqueda en vez de
              // dejar el carousel vacío con el spinner de "Cargando...".
              if (query.trim()) {
                void searchMedia(t.value);
              } else {
                setMovies([]);
              }
            }}
              className={cn(styles.tab, searchType === t.value && styles.tabActive)}>
              {t.label}
            </button>
          ))}
        </div>
      )}

      {/* Nuevo - Tabs de modo de búsqueda (Oculto para música) */}
      {mediaType !== "musica" && (
        <div className={styles.tabs}>
          {(["buscar", "genero", "prompt"] as SearchMode[]).map(m => (
            <button key={m} onClick={() => setSearchMode(m)}
              className={cn(styles.tab, searchMode === m && styles.tabActive)}>
              {m === "prompt" ? "✨ Por prompt" : m === "buscar" ? "🔍 Por título" : "🎭 Por género / ánimo"}
            </button>
          ))}
        </div>
      )}

      {/* Modo: Buscar */}
      {searchMode === "buscar" && (
        <div className={styles.searchRow}>
          <Search
            ref={searchRef}
            placeholder={currentPlaceholder}
            className={cn(searchClassName, styles.searchInput)}
            size="large"
            value={query}
            onChange={e => setQuery(e.target.value)}
            allowClear
            enterButton={
              <div className={styles.searchEnter}>
                <svg width="30" height="45" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" />
                </svg>
              </div>
            }
            loading={loading}
            onSearch={(value, _, info) => {
              if (info?.source === "clear") { setError(null); return; }
              if (!value.trim()) { setError(emptySearchError); setTimeout(() => setError(null), 3000); return; }
              searchMedia();
            }}
          />
          <button className="btn-random" onClick={getRandom}>
            <img src="/dados_y.png" alt="dados" width={45} className={styles.diceImg} />
          </button>
        </div>
      )}

      {/* Modo: Por género / ánimo */}
      {searchMode === "genero" && (
        <GenreSelector
          accentColor={accentColor}
          mediaType={mediaType}
          onConfirm={getRecommendationsByGenre}
          loading={loadingRecommendations}
        />
      )}

      {/* Modo: Por prompt */}
      {searchMode === "prompt" && (
        <div className={styles.promptRow}>
          <div className={styles.promptField}>
            <textarea
              value={promptQuery}
              onChange={(e) => {
                if (e.target.value.length <= MAX_PROMPT_LENGTH) {
                  setPromptQuery(e.target.value);
                  setError(null);
                }
              }}
              placeholder="Escribí tu descripción"
              rows={5}
              className={styles.promptTextarea}
            />
            {/* Contador de caracteres */}
            <span className={cn(styles.charCounter, charsLeft < 80 && styles.charCounterLow)}>
              {charsLeft}
            </span>
          </div>
          <button
            onClick={() => void getRecommendationsByPrompt()}
            disabled={promptDisabled}
            className={cn(styles.promptBtn, promptDisabled && styles.promptBtnDisabled)}
          >
            {loadingPrompt ? "Buscando..." : "✨ Recomendar"}
          </button>
          <p className={styles.promptHint}>
            El buscador semántico entiende descripciones libres con IA.
          </p>
        </div>
      )}

      {/* Error */}
      {error && (
        <div className={styles.errorBox}>
          <DiaTextReveal
            className="error-text-reveal" colors={["#ff0004", "#ff9900", "#ff0095"]}
            textColor="#ff4d4f" delay={0} repeat repeatDelay={2.5}
            fixedWidth={false} wrap text={[error, "Pruebe de nuevo", "Intente otra vez"]}
          />
        </div>
      )}

      {detailItem && (
        <MediaDetailModal
          item={detailItem}
          accentColor={accentColor}
          // Cross results from from=videojuegos carry their OWN mediaType hint
          // (peliculas|series) so the right modal config opens; fall back
          // to the page media type otherwise.
          mediaType={detailItem.mediaType ?? mediaType}
          resourceType={searchType || undefined}
          isWishlisted={wishlistIds.has(detailItem.id)}
          isWatched={watchedIds.has(detailItem.id)}
          isBlocked={blocklistIds.has(detailItem.id)}
          rating={ratings.get(detailItem.id) ?? null}
          onRate={(val) => rateMovie(detailItem.id, val)}
          onWishlist={() => toggleWishlist(
            { movie_id: detailItem.id, movie_title: detailItem.title, movie_poster: detailItem.poster, movie_year: detailItem.baseyear ? Number(detailItem.baseyear) : detailItem.year, movie_overview: detailItem.overview, genres: detailItem.genres },
            { id: detailItem.id, title: detailItem.title }
          )}
          onWatched={() => toggleWatched({
            movie_id: detailItem.id, movie_title: detailItem.title,
            movie_poster: detailItem.poster, movie_year: detailItem.baseyear ? Number(detailItem.baseyear) : detailItem.year,
            movie_overview: detailItem.overview, genres: detailItem.genres,
          })}
          onBlock={() => {
            toggleBlocklist({ movie_id: detailItem.id, movie_title: detailItem.title, movie_poster: detailItem.poster, genres: detailItem.genres });
            setDetailItem(null);
          }}
          onClose={() => setDetailItem(null)}
        />
      )}

      {/* Carousel
      {movies.length > 0 && (
        <MediaCarousel
          items={movies}
          currentIndex={currentIndex}
          onIndexChange={setCurrentIndex}
          onSearch={getRecommendations}
          accentColor={accentColor}
          renderExtraDetails={renderExtraDetails}
          // Nuevos callbacks:
          onDetail={(item) => setDetailItem(item)}
          onBlock={isLoggedIn() ? (item) => toggleBlocklist({
            movie_id: item.id,
            movie_title: item.title,
            movie_poster: item.poster,
            genres: item.genres,
          }) : undefined}
          blocklistIds={blocklistIds}
          watchedIds={watchedIds}
        />
      )} */}
      
      {/* Carousel — con placeholder solo la primera vez */}
      {searchMode === "buscar" && (
        movies.length > 0 ? (
          <MediaCarousel
            items={movies}
            currentIndex={currentIndex}
            onIndexChange={setCurrentIndex}
            onSearch={(id: number) => { if (movies.length > 0) void getRecommendations(id); }}
            accentColor={accentColor}
            renderExtraDetails={renderExtraDetails}
            onDetail={(item) => setDetailItem(item)}
            onBlock={isLoggedIn() ? (item) => toggleBlocklist({ movie_id: item.id, movie_title: item.title, movie_poster: item.poster, genres: item.genres }) : undefined}
            blocklistIds={blocklistIds}
            watchedIds={watchedIds}
          />
        ) : loading ? (
          <div className={styles.loadingBox}>
            <div className="spinner-icon" />
            <p className={styles.loadingText}>
              Cargando...
            </p>
          </div>
        ) : (
          // Sin resultados (o antes del primer fetch): placeholder, nunca un
          // spinner eterno.
          <MediaCarousel
            items={[EMPTY_PLACEHOLDER]}
            currentIndex={currentIndex}
            onIndexChange={setCurrentIndex}
            onSearch={() => {}}
            accentColor={accentColor}
            renderExtraDetails={renderExtraDetails}
            onPlaceholderClick={() => {
              const input = document.querySelector(".customAntdSearch input") as HTMLInputElement;
              input?.focus();
            }}
            blocklistIds={blocklistIds}
            watchedIds={watchedIds}
          />
        )
      )}
      
      {/* Spinner */}
      {loadingRecommendations && (
        <div className="spinner-container">
          <div className={cn("spinner-icon", styles.spinnerIconOffset)} />
          <p className={styles.spinnerText}>
            Buscando
          </p>
        </div>
      )}

      {/* Recomendaciones — Carousel */}
      {recommendations.length > 0 && (
        <div ref={recoContainerRef} className={styles.recoContainer}>
          <h2 className={styles.recoHeading}>
            <DiaTextReveal
              className="reco-text-reveal" colors={[accentColor, "#bbc2d4", "#000000"]}
              textColor={accentColor} delay={1} repeat repeatDelay={2.5}
              fixedWidth={false} text={["Recomendaciones"]}
            />
          </h2>
          <RecommendationsCarousel
            items={recommendations}
            currentIndex={recoCurrentIndex}
            onIndexChange={setRecoCurrentIndex}
            onDetail={(item) => setDetailItem(item)}
            onExplanation={getExplanation}
            explanations={explanations}
            loadingExplanations={loadingExplanations}
            baseMovieTitle={movies[currentIndex]?.title || ''}
            accentColor={accentColor}
            // videojuegos → "Ya jugado"; audiovisual default "Ya vista" reproduced verbatim
            playedLabel={mediaType === "videojuegos" ? "Ya jugado" : "Ya vista"}
            toggleWishlist={toggleWishlist}
            toggleWatched={toggleWatched}
            toggleBlocklist={toggleBlocklist}
            wishlistIds={wishlistIds}
            watchedIds={watchedIds}
            blocklistIds={blocklistIds}
            usage={usage}
            loggedIn={isLoggedIn()}
            ratings={ratings}
            onRate={(id, val) => rateMovie(id, val)}
          />
        </div>
      )}

      {/* Separador blanco — aparece solo tras Ver Similares, entre el carousel y la cruzada */}
      {recommendations.length > 0 && (
        <div className={styles.separator} />
      )}

      {/* Recomendación cruzada — exclusiva PRO */}
      {usage?.role === 'pro' && movies.length > 0 && (
        <div className={styles.crossSection}>
          <button
            onClick={() => void getCrossRecommendation()}
            disabled={loadingCross}
            className={cn(styles.crossBtn, loadingCross && styles.crossBtnLoading)}
          >
            {loadingCross
              ? "⇄ Buscando similar..."
              : getCrossRecommendationLabel(mediaType)}
          </button>

          {crossItem && (
            <div className={styles.crossBody}>
              <p className={styles.crossLabel}>
                ⇄ Recomendación cruzada exclusiva PRO
              </p>
              <div
                className={styles.crossPosterWrap}
                onClick={() => setDetailItem(crossItem)}
              >
                <ElectricBorder color="#ffffff" speed={0.6} chaos={0.03} borderRadius={6} className="">
                  <img
                    src={crossItem.poster}
                    alt={crossItem.title}
                    className={styles.crossPoster}
                  />
                </ElectricBorder>
              </div>
              <p className={styles.crossTitle}>
                {crossItem.title}
                {crossItem.year ? ` (${crossItem.year})` : ""}
              </p>
              <p className={styles.crossReason}>
                {crossItem.reason || ""}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Botón volver */}
      <button className={cn("btn-nav", styles.backBtn)}
        onClick={() => router.push('/')}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M19 12H5m7 7-7-7 7-7" />
        </svg>
        <span>INICIO</span>
      </button>

      {/* Atribución — TMDb para audiovisual, IGDB para videojuegos, Deezer para música */}
      {mediaType === "videojuegos" ? <IGDBAttribution /> : mediaType === "musica" ? <DeezerAttribution /> : <TMDbAttribution />}
    </div>
  );
}