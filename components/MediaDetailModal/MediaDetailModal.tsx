// components/MediaDetailModal/MediaDetailModal.tsx
// Modal de detalles que se abre al clickear el poster central del carousel.
// Recibe el item completo y callbacks de acción (wishlist, watched, block).

"use client";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { BaseMediaItem } from "@/components/MediaCarousel";
import StarRating from "@/components/StarRating";
import AudioPreviewButton from "@/components/AudioPreviewButton";
import { getCountry, flagEmoji, getCountryInfo } from "@/lib/countries";
import { getMediaTypeConfig, derivePlayedLabels } from "@/components/mediaTypeConfig";
import type { MediaType } from "@/components/mediaTypeConfig";
import { cn } from "@/lib/utils";
import styles from "./MediaDetailModal.module.css";

// Un activo del slider de capturas estilo Steam: imagen o video de YouTube.
type GalleryItem =
  | { type: "image"; src: string }
  | { type: "video"; key: string; name?: string | null };

// Episodio mejor valorado que devuelve /detalles (top de TMDb).
interface TopEpisode {
  season?: number;
  episode?: number;
  name?: string;
  rating?: number | null;
}

// Metadata de música que devuelve /api/musica/detalles (Deezer).
interface MusicTrack {
  id: number;
  title: string;
  duration?: number | null;
  preview?: string | null;
}

interface MusicInfo {
  artist?: string | null;
  album?: string | null;
  release_date?: string | null;
  duration?: number | null;
  bpm?: number | null;
  rank?: number | null;
  explicit_lyrics?: boolean | null;
  nb_tracks?: number | null;
  track_position?: number | null;
  link?: string | null;
  preview?: string | null;
  artistFans?: number | null;
  tracks?: MusicTrack[];
}

// Plataforma de "Dónde ver" (providers de TMDb por región).
interface WatchProvider {
  name: string;
  logo: string;
}

interface WatchProviders {
  link?: string;
  flatrate?: WatchProvider[];
  rent?: WatchProvider[];
  buy?: WatchProvider[];
  free?: WatchProvider[];
  ads?: WatchProvider[];
}

interface MediaDetailModalProps {
  item: BaseMediaItem & {
    director?: string;
    creators?: string[];
    seasons?: number;
    networks?: string[];
    // Campos de videojuegos (GameItem de IGDB) — ausentes en audiovisual
    studio?: string;
    platforms?: string[];
    links?: { steam?: string; metacritic?: string };
    trailer?: string;
    screenshots?: string[];
    videos?: string[]; // YouTube keys (videojuegos)
  };
  accentColor: string;
  mediaType?: MediaType;
  /** Subtipo del recurso para endpoints que distinguen (ej: música track|album). */
  resourceType?: string;
  isWishlisted: boolean;
  isWatched: boolean;
  isBlocked: boolean;
  rating: number | null;
  onRate: (val: number) => void;
  onWishlist: () => void;
  onWatched:  () => void;
  onBlock:    () => void;
  onClose:    () => void;
}

export default function MediaDetailModal({
  item, accentColor, mediaType = "peliculas", resourceType,
  isWishlisted, isWatched, isBlocked, rating, onRate,
  onWishlist, onWatched, onBlock, onClose,
}: MediaDetailModalProps) {

  // Configuración por tipo de medio: apiBase, labels, secciones y filas
  // extra. Las configs de peliculas/series reproducen exactamente el output
  // pre-configuración; solo "videojuegos" diverge (links de tiendas, estudio/
  // plataformas, sin RT/SeriesGraph/episodios/providers).
  const config = getMediaTypeConfig(mediaType);
  const played = derivePlayedLabels(config.watchedLabel);

  // Estado para el modal de poster ampliado
  const [posterOpen, setPosterOpen] = useState(false);

  // Trailer + IMDb + dónde ver — se traen del endpoint de detalles al abrir
  const [trailer, setTrailer] = useState<string | null>(null);
  const [imdbId, setImdbId] = useState<string | null>(null);
  const [trailerOpen, setTrailerOpen] = useState(false);
  const [linksLoading, setLinksLoading] = useState(false);

  // Música: metadata Deezer (BPM, duración, pistas, link, preview)
  const [musicInfo, setMusicInfo] = useState<MusicInfo | null>(null);

  // Slider de capturas estilo Steam — backdrops + videos YouTube (películas/series)
  const [backdrops, setBackdrops] = useState<string[]>([]);
  const [videos, setVideos] = useState<{ key: string; name: string | null }[]>([]);
  const [galleryIndex, setGalleryIndex] = useState(0);
  // Desplegable de palabras clave — colapsado por defecto
  const [keywordsOpen, setKeywordsOpen] = useState(false);
  // Ref a la fila de thumbs para auto-scroll horizontal al cambiar de imagen
  const thumbsRef = useRef<HTMLDivElement | null>(null);

  // Top 3 episodios de series (ranking por vote_average de TMDb)
  const [topEpisodes, setTopEpisodes] = useState<TopEpisode[]>([]);
  const [episodesLoading, setEpisodesLoading] = useState(false);

  // País elegido para ver disponibilidad de plataformas (localStorage).
  const country = useMemo(() => getCountry(), []);

  // Providers de "Dónde ver": { link, flatrate[], rent[], buy[], free[], ads[] } o null
  const [providers, setProviders] = useState<WatchProviders | null>(null);
  // true cuando el endpoint falló (diferente de "sin disponibilidad confirmada")
  const [providersError, setProvidersError] = useState(false);

  // "MÁS INFORMACIÓN": audiovisual lo muestra siempre (gates actuales);
  // videojuegos solo cuando el item trae links de tiendas (Metacritic/Steam)
  // o trailer embebido.
  const showInfoSection = config.sections.imdb || config.sections.rottenTomatoes || config.sections.seriesGraph || config.sections.trailer
    ? item.id >= 0 || linksLoading
    : Boolean(item.links?.steam || item.links?.metacritic || item.trailer);

  // Slider de capturas estilo Steam. Videojuegos: toda la data viaja en el item
  // (screenshots IGDB + videos YouTube). Películas/Series: vienen del fetch de
  // detalles (backdrops TMDb + videos). Imágenes primero, videos después.
  const gallery: GalleryItem[] = useMemo(() => {
    if (mediaType === "videojuegos") {
      const shots = (item.screenshots ?? []).map((src): GalleryItem => ({ type: "image", src }));
      const vids = (item.videos ?? []).map((key): GalleryItem => ({ type: "video", key }));
      return [...shots, ...vids];
    }
    const shots = backdrops.map((src): GalleryItem => ({ type: "image", src }));
    const vids = videos.map((v): GalleryItem => ({ type: "video", key: v.key, name: v.name }));
    return [...shots, ...vids];
  }, [mediaType, item.screenshots, item.videos, backdrops, videos]);

  // Auto-scroll: mantiene visible el thumb activo cuando galleryIndex cambia
  // (click en la imagen grande que avanza, click en un thumb, etc.)
  // Salta el primer render para no scrollear el modal al abrirlo.
  const galleryMountedRef = useRef(false);
  useEffect(() => {
    if (!galleryMountedRef.current) { galleryMountedRef.current = true; return; }
    if (gallery.length <= 1) return;
    const container = thumbsRef.current;
    if (!container) return;
    const active = container.children[Math.min(galleryIndex, gallery.length - 1)] as HTMLElement | undefined;
    if (!active) return;
    // Scroll SOLO horizontal del contenedor de thumbs — centra el thumb activo
    // sin tocar el scroll vertical del modal.
    const target = active.offsetLeft - (container.clientWidth - active.clientWidth) / 2;
    container.scrollTo({ left: target, behavior: "smooth" });
  }, [galleryIndex, gallery.length]);

  useEffect(() => {
    if (item.id < 0 || !item.id) return;
    let cancelled = false;
    setLinksLoading(true);
    setEpisodesLoading(true);
    // Reset del delta al cambiar de item: no mostrar datos del anterior
    setTrailer(null);
    setImdbId(null);
    setProviders(null);
    setProvidersError(false);
    setTopEpisodes([]);
    setBackdrops([]);
    setVideos([]);
    setGalleryIndex(0);
    setMusicInfo(null);
    // Videojuegos: toda la data extra viaja en el item (links/studio/platforms);
    // no hay endpoints de trailer/IMDb/providers que consultar.
    if (config.sections.imdb || config.sections.trailer || config.sections.providers || config.sections.musicMeta) {
      fetch(`${config.apiBase}/detalles?id=${item.id}&region=${country}${resourceType ? `&type=${resourceType}` : ""}`)
        .then(async (r) => {
          const d = await r.json().catch(() => null);
          if (!r.ok || !d || d.error) throw new Error("detalles failed");
          if (cancelled) return;
          setTrailer(d.trailer ?? null);
          setImdbId(d.imdbId ?? null);
          setProviders(d.watch?.providers ?? null);
          setBackdrops(d.backdrops ?? []);
          setVideos(d.videos ?? []);
          if (config.sections.musicMeta) setMusicInfo(d);
        })
        .catch(() => { if (!cancelled) setProvidersError(true); })
        .finally(() => { if (!cancelled) setLinksLoading(false); });
    } else {
      setLinksLoading(false);
    }
    // Top 3 episodios — fetch independiente, solo en series
    if (config.sections.episodes) {
      fetch(`/api/series/episodios-top?id=${item.id}`)
        .then(r => r.json())
        .then(d => { if (!cancelled) setTopEpisodes(d.top ?? []); })
        .catch(() => { if (!cancelled) setTopEpisodes([]); })
        .finally(() => { if (!cancelled) setEpisodesLoading(false); });
    } else {
      setEpisodesLoading(false);
    }
    return () => { cancelled = true; };
  }, [item.id, mediaType, config, country, resourceType]);

  // Cerrar con Escape (primero el zoom del poster, después el modal)
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (posterOpen) { setPosterOpen(false); return; }
      onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [posterOpen, onClose]);

  return (
    <>
    <div
      onClick={onClose}
      className={styles.overlay}
      style={{ "--accent": accentColor } as React.CSSProperties}
    >
      <div
        onClick={e => e.stopPropagation()}
        className={styles.modal}
      >
        {/* Contenido scrollable — la barra de acciones queda fija abajo */}
        <div className={styles.scrollArea}>
        {/* Header: poster + info principal */}
        <div className={styles.header}>
          {item.poster && (
            <img
              src={item.poster}
              alt={item.title}
              onClick={e => { e.stopPropagation(); setPosterOpen(true); }}
              title="Ampliar"
              className={styles.poster}
            />
          )}
          <div className={styles.infoCol}>
            <h2 className={styles.title}>
              {item.title}
            </h2>
            {(item.baseyear || item.year) && (
              <p className={styles.year}>
                {item.baseyear ?? item.year}
              </p>
            )}

            {/* Géneros */}
            {item.genres && item.genres.length > 0 && (
              <div className={styles.genres}>
                {item.genres.map(g => (
                  <span key={g} className={styles.genre}>{g}</span>
                ))}
              </div>
            )}

            {/* Meta */}
            <div className={styles.metaRow}>
              {item.runtime      && <MetaTag icon="⏱" label={item.runtime} />}
              {(item.seasons ?? 0) > 0 && <MetaTag icon="📺" label={`${item.seasons} temp.`} />}
              {item.vote_average && <MetaTag icon="★"  label={String(item.vote_average)} />}
              {item.popularity   && <MetaTag icon="↑"  label={`Pop. ${item.popularity}`} />}
            </div>
          </div>

          {/* Botón cerrar */}
        </div>

        {/* Música — metadata real de Deezer (no hay sinopsis) */}
        {config.sections.musicMeta && (
          <div className={styles.section}>
            <p className={styles.sectionLabel}>
              INFORMACIÓN
            </p>

            {item.artist && <DetailRow label="Artista" value={item.artist} color={accentColor} />}
            {item.album && <DetailRow label="Álbum" value={item.album} color={accentColor} />}
            {musicInfo?.release_date && (
              <DetailRow label="Lanzamiento" value={musicInfo.release_date} color={accentColor} />
            )}
            {formatMusicDuration(musicInfo?.duration ?? item.duration) && (
              <DetailRow
                label="Duración"
                value={formatMusicDuration(musicInfo?.duration ?? item.duration) as string}
                color={accentColor}
              />
            )}
            {musicInfo?.bpm ? (
              <DetailRow label="BPM" value={String(Math.round(musicInfo.bpm))} color={accentColor} />
            ) : null}
            {musicInfo?.nb_tracks ? (
              <DetailRow label="Pistas" value={String(musicInfo.nb_tracks)} color={accentColor} />
            ) : null}
            {musicInfo?.track_position ? (
              <DetailRow label="Pista N°" value={String(musicInfo.track_position)} color={accentColor} />
            ) : null}
            {musicInfo?.explicit_lyrics != null && (
              <DetailRow
                label="Explícito"
                value={musicInfo.explicit_lyrics ? "Sí" : "No"}
                color={accentColor}
              />
            )}
            {musicInfo?.rank ? (
              <DetailRow label="Popularidad Deezer" value={formatNumber(musicInfo.rank)} color={accentColor} />
            ) : null}
            {musicInfo?.artistFans != null && (
              <DetailRow
                label="Seguidores del artista"
                value={formatNumber(musicInfo.artistFans)}
                color={accentColor}
              />
            )}

            <div className={styles.musicActions}>
              <AudioPreviewButton
                variant="full"
                src={musicInfo?.preview ?? item.preview}
                label="Escuchar preview de 30s"
              />
              {musicInfo?.link && (
                <a
                  href={musicInfo.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.musicLink}
                  style={{ borderColor: accentColor, color: accentColor }}
                >
                  Abrir en Deezer ↗
                </a>
              )}
            </div>

            {(musicInfo?.tracks?.length ?? 0) > 0 && (
              <div className={styles.tracklist}>
                <p className={styles.sectionLabelFlush}>CANCIONES</p>
                <ol className={styles.tracklistItems}>
                  {musicInfo!.tracks!.map((t, i) => (
                    <li key={t.id} className={styles.trackRow}>
                      <span className={styles.trackNumber}>{String(i + 1).padStart(2, "0")}</span>
                      <span className={styles.trackTitle}>{t.title}</span>
                      <span className={styles.trackDuration}>{formatMusicDuration(t.duration) ?? "—"}</span>
                      <AudioPreviewButton src={t.preview} visible label={`Preview de ${t.title}`} />
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        )}

        {/* Overview */}
        {item.overview && mediaType !== "musica" && (
          <div className={styles.overviewBlock}>
            <p className={styles.sectionLabel}>
              SINOPSIS
            </p>
            <p className={styles.overviewText}>
              {item.overview}
            </p>
          </div>
        )}

        {/* Director / Creadores */}
        {(item.director || item.creators?.length) && (
          <DetailRow
            label={item.creators?.length ? "Creado por" : "Director"}
            value={item.creators?.join(", ") ?? item.director ?? ""}
            color={accentColor}
          />
        )}

        {/* Reparto */}
        {item.cast && item.cast.length > 0 && (
          <DetailRow label="Reparto" value={item.cast.join(", ")} color={accentColor} />
        )}

        {/* Networks */}
        {(item.networks?.length ?? 0) > 0 && (
          <DetailRow label="Plataforma" value={item.networks?.join(", ") ?? ""} color={accentColor} />
        )}

        {/* Videojuegos — estudio y plataformas (solo cuando la config los pide) */}
        {config.extraRows?.studio && item.studio && (
          <DetailRow label="Estudio" value={item.studio} color={accentColor} />
        )}
        {config.extraRows?.platforms && item.platforms && item.platforms.length > 0 && (
          <DetailRow label="Plataformas" value={item.platforms.join(", ")} color={accentColor} />
        )}

        {/* Slider de capturas estilo Steam — imagen grande + thumbs de imágenes y videos */}
        {gallery.length > 0 && (
          <div className={styles.section}>
            <p className={styles.sectionLabel}>
              CAPTURAS
            </p>
            {(() => {
              const safeIndex = Math.min(galleryIndex, gallery.length - 1);
              const active = gallery[safeIndex];
              return (
                <>
                  {active.type === "image" ? (
                    <img
                      src={active.src}
                      alt={`${item.title} captura`}
                      onClick={() => gallery.length > 1 && setGalleryIndex((safeIndex + 1) % gallery.length)}
                      className={cn(
                        styles.galleryImage,
                        gallery.length > 1 && styles.galleryImageClickable
                      )}
                    />
                  ) : (
                    <div className={styles.galleryVideo}>
                      <iframe
                        src={`https://www.youtube.com/embed/${active.key}?autoplay=0`}
                        title={active.name || "Video"}
                        allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                        allowFullScreen
                        className={styles.galleryIframe}
                      />
                    </div>
                  )}
                  {gallery.length > 1 && (
                    <div
                      ref={thumbsRef}
                      className={styles.thumbs}>
                      {gallery.map((g, i) => {
                        const isActive = i === safeIndex;
                        return (
                          <div
                            key={`${g.type}-${g.type === "video" ? g.key : g.src}`}
                            onClick={() => setGalleryIndex(i)}
                            title={g.type === "video" ? (g.name || "Video") : `${item.title} captura ${i + 1}`}
                            className={cn(styles.thumb, isActive && styles.thumbActive)}
                          >
                            <img
                              src={g.type === "image" ? g.src : `https://img.youtube.com/vi/${g.key}/hqdefault.jpg`}
                              alt={g.type === "image" ? `${item.title} captura ${i + 1}` : `Video ${i + 1}`}
                              className={styles.thumbImg}
                            />
                            {g.type === "video" && (
                              <span className={styles.thumbPlay}>▶</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        )}

        {/* Keywords — desplegable para no ocupar espacio si el usuario no quiere verlas */}
        {item.keywords && item.keywords.length > 0 && (
          <div className={styles.section}>
            <button
              onClick={() => setKeywordsOpen(o => !o)}
              className={styles.keywordsBtn}
            >
              <span className={cn(styles.chevron, keywordsOpen && styles.chevronOpen)}>▸</span>
              PALABRAS CLAVE ({item.keywords.length})
            </button>
            {keywordsOpen && (
              <div className={styles.keywordsList}>
                {item.keywords.map(k => (
                  <span key={k} className={styles.keyword}>{k}</span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Top 3 episodios — solo series */}
        {config.sections.episodes && (episodesLoading || topEpisodes.length > 0) && (
          <div className={styles.sectionLg}>
            <p className={cn(styles.sectionLabel, styles.sectionLabelWide)}>
              MEJORES EPISODIOS
            </p>
            {episodesLoading ? (
              <p className={styles.episodesLoading}>Cargando episodios...</p>
            ) : (
              <div className={styles.episodesList}>
                {topEpisodes.map((ep) => (
                  <div key={`${ep.season}-${ep.episode}`} className={styles.episode}>
                    <span className={styles.episodeBadge}>
                      S{ep.season}E{ep.episode}
                    </span>
                    <span className={styles.episodeName}>
                      {ep.name}
                    </span>
                    <span className={styles.episodeRating}>
                      ★ {ep.rating?.toFixed(1)}
                    </span>
                  </div>
                ))}
                {topEpisodes.length === 0 && (
                  <p className={styles.episodesEmpty}>Sin episodios con valoraciones aún.</p>
                )}
              </div>
            )}
          </div>
        )}

        {/* Links: IMDb, Rotten Tomatoes, SeriesGraph, Trailer — o Steam/Metacritic en videojuegos */}
        {showInfoSection && (
          <div className={styles.sectionLg}>
            <p className={cn(styles.sectionLabel, styles.sectionLabelWide)}>
              MÁS INFORMACIÓN
            </p>
            <div className={styles.linksRow}>
              {linksLoading && (
                <>
                  <span className={styles.placeholder}>···</span>
                  <span className={styles.placeholder}>···</span>
                  <span className={styles.placeholder}>···</span>
                </>
              )}
              {!linksLoading && config.sections.imdb && imdbId && (
                <a
                  href={`https://www.imdb.com/title/${imdbId}`}
                  target="_blank" rel="noopener noreferrer"
                  className={styles.infoLink}
                >
                  <span className={styles.infoIcon}>🎬</span> IMDb
                </a>
              )}
              {!linksLoading && config.sections.rottenTomatoes && (
                <a
                  href={`https://www.rottentomatoes.com/search?search=${encodeURIComponent(item.title)}`}
                  target="_blank" rel="noopener noreferrer"
                  className={styles.infoLink}
                >
                  🍅 Rotten Tomatoes
                </a>
              )}
              {!linksLoading && config.sections.seriesGraph && (
                <a
                  href={`https://seriesgraph.com/show/${item.id}`}
                  target="_blank" rel="noopener noreferrer"
                  className={styles.infoLink}
                >
                  📈 SeriesGraph
                </a>
              )}
              {!linksLoading && item.links?.steam && (
                <a
                  href={item.links.steam}
                  target="_blank" rel="noopener noreferrer"
                  className={styles.infoLink}
                >
                  🎮 Steam
                </a>
              )}
              {!linksLoading && item.links?.metacritic && (
                <a
                  href={item.links.metacritic}
                  target="_blank" rel="noopener noreferrer"
                  className={styles.infoLink}
                >
                  🟢 Metacritic
                </a>
              )}
              {!linksLoading && (trailer || item.trailer) && (
                <button
                  onClick={() => setTrailerOpen(v => !v)}
                  className={cn(
                    styles.infoLink,
                    styles.trailerBtn,
                    trailerOpen && styles.trailerBtnOpen
                  )}
                >
                  {trailerOpen ? "✕ Cerrar trailer" : "▶ Trailer"}
                </button>
              )}
            </div>

            {/* Trailer embebido */}
            {trailerOpen && (trailer || item.trailer) && (
              <div className={styles.trailerEmbed}>
                <iframe
                  src={`https://www.youtube.com/embed/${trailer ?? item.trailer}?autoplay=1`}
                  title="Trailer"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                  className={styles.trailerIframe}
                />
              </div>
            )}
          </div>
        )}

        {/* ¿Dónde ver? — disponibilidad de plataformas por país (TMDB / JustWatch) */}
        {config.sections.providers && (item.id >= 0 || linksLoading) && (
          <div className={styles.sectionLg}>
            <div className={styles.providersHeader}>
              <p className={cn(styles.sectionLabel, styles.sectionLabelFlush)}>
                ¿DÓNDE VER?
              </p>
              <span className={styles.countryPill}>
                {flagEmoji(country)} {country}
              </span>
            </div>

            {linksLoading && (
              <div className={styles.linksRow}>
                <span className={styles.placeholder}>···</span>
                <span className={styles.placeholder}>···</span>
                <span className={styles.placeholder}>···</span>
              </div>
            )}

            {!linksLoading && providersError && (
              <p className={styles.providerNote}>
                No se pudo cargar la disponibilidad en este momento
              </p>
            )}

            {!linksLoading && !providersError && !providers && (
              <p className={styles.providerNote}>
                Sin disponibilidad en {getCountryInfo(country).name}{" "}
                <a
                  href="https://www.justwatch.com/"
                  target="_blank" rel="noopener noreferrer"
                  className={styles.justWatchLink}
                >
                  Ver en JustWatch
                </a>
              </p>
            )}

            {!linksLoading && !providersError && providers && (() => {
              const hasAnyProvider = PROVIDER_GROUPS.some(({ key }) =>
                Array.isArray(providers[key]) && providers[key].length > 0
              );
              // Región existe en TMDB pero sin ninguna lista ni link útil → se trata como "sin disponibilidad"
              if (!hasAnyProvider && !providers.link) {
                return (
                  <p className={styles.providerNote}>
                    Sin disponibilidad en {getCountryInfo(country).name}{" "}
                    <a
                      href="https://www.justwatch.com/"
                      target="_blank" rel="noopener noreferrer"
                      className={styles.justWatchLink}
                    >
                      Ver en JustWatch
                    </a>
                  </p>
                );
              }
              return (
                <>
                  <div className={styles.providerGroups}>
                    {PROVIDER_GROUPS.map(({ key, label }) => {
                      const items = providers[key];
                      if (!items || items.length === 0) return null;
                      return (
                        <div key={key}>
                          <span className={styles.providerGroupLabel}>
                            {label}
                          </span>
                          <div className={styles.providerItems}>
                            {items.map((p, i) => (
                              <div key={`${p.name}-${i}`} className={styles.providerCard}>
                                <img
                                  src={p.logo}
                                  alt={p.name}
                                  title={p.name}
                                  className={styles.providerLogo}
                                />
                                <span className={styles.providerName}>
                                  {p.name}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {providers.link && (
                    <a
                      href={providers.link}
                      target="_blank" rel="noopener noreferrer"
                      className={cn(styles.infoLink, styles.infoLinkSpaced)}
                    >
                      → Ver opciones
                    </a>
                  )}
                </>
              );
            })()}

            <p className={styles.providerCredit}>
              Datos de disponibilidad © JustWatch
            </p>
          </div>
        )}

        </div>
        {/* Fin contenido scrollable */}
        <button onClick={onClose} className={styles.closeBtn}>✕</button>
        {/* Barra de acciones fija — siempre visible abajo del modal */}
        <div className={styles.actionBar}>
          <div className={styles.actionRow}>
            <ActionBtn
              onClick={onWishlist}
              active={isWishlisted}
              activeColor="#f7e3ba"
              label={isWishlisted ? "♥ En wishlist" : "♡ Guardar"}
              radius="30px"
            />
            <ActionBtn
              onClick={onWatched}
              active={isWatched}
              activeColor="#4caf8a"
              label={isWatched ? `✓ ${played.full}` : `○ Marcar ${played.shortLower}`}
              radius="8px"
            />
            <ActionBtn
              onClick={onBlock}
              active={isBlocked}
              activeColor="#e05a5a"
              label={isBlocked ? "↺ Desbloquear" : "⊘ Bloquear"}
              radius="2px"
            />
          </div>

          {/* ⭐ StarRating — solo si está en watched */}
          {isWatched && (
            <div className={styles.ratingBlock}>
              <div className={styles.ratingLabel}>
                Tu puntuación
              </div>
              <StarRating
                value={rating}
                onChange={onRate}
                size="md"
                accentColor="#f7e3ba"
              />
            </div>
          )}
        </div>
      </div>
    </div>

      {/* ── Modal de poster ampliado ── */}
      {posterOpen && item.poster && (
        <div
          onClick={() => setPosterOpen(false)}
          className={styles.posterOverlay}
          style={{ "--accent": accentColor } as React.CSSProperties}
        >
          <div
            onClick={e => e.stopPropagation()}
            className={styles.posterZoom}
          >
            <img
              src={item.poster}
              alt={item.title}
              title={`${item.title}`}
              className={styles.zoomedPoster}
            />
            <button
              onClick={() => setPosterOpen(false)}
              className={styles.zoomClose}
            >
              ✕ CERRAR
            </button>
          </div>
        </div>
      )}
  </>
  );
}

// Grupos de proveedores de "Dónde ver" → etiqueta en español.
// Solo se renderizan los grupos que traen items (slices vacíos se omiten).
const PROVIDER_GROUPS: { key: "flatrate" | "rent" | "buy" | "free" | "ads"; label: string }[] = [
  { key: "flatrate", label: "Streaming" },
  { key: "rent", label: "Alquiler" },
  { key: "buy", label: "Compra" },
  { key: "free", label: "Gratis" },
  { key: "ads", label: "Con publicidad" },
];

function MetaTag({ icon, label }: { icon: string; label: string }) {
  return (
    <span className={styles.metaTag}>
      <span className={styles.metaIcon}>{icon}</span> {label}
    </span>
  );
}

function formatMusicDuration(seconds?: number | null): string | null {
  if (!seconds) return null;
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function formatNumber(n: number): string {
  return n.toLocaleString("es-AR");
}

function DetailRow({ label, value }: { label: string; value: string; color: string }) {
  return (
    <div className={styles.detailRow}>
      <span className={styles.detailLabel}>
        {label.toUpperCase()}{" "}
      </span>
      <span className={styles.detailValue}>{value}</span>
    </div>
  );
}

function ActionBtn({ onClick, active, activeColor, label, radius = "8px" }: {
  onClick: () => void; active: boolean; activeColor: string; label: string; radius?: string;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(styles.actionBtn, active && styles.actionBtnActive)}
      style={{ "--btn-active": activeColor, "--btn-radius": radius } as React.CSSProperties}
    >
      {label}
    </button>
  );
}
