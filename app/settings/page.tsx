// app/settings/page.tsx
"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { getUser, getAvatarUrl, getPb, isLoggedIn, type AppUser } from "@/lib/pocketbase";
import { COUNTRY_LIST, getCountry, getDefaultCountry, setCountry as saveCountry, flagEmoji } from "@/lib/countries";
import type { WishlistItem, BlocklistItem, WatchedItem } from "@/lib/use-lists";
import StarRating from "@/components/StarRating";
import ListSubtabBar from "@/components/settings/ListSubtabBar";
import WishlistList from "@/components/settings/WishlistList";
import BlocklistList from "@/components/settings/BlocklistList";
import WatchedList from "@/components/settings/WatchedList";
import {
  SETTINGS_SECTIONS, SETTINGS_TOP_TABS, getListTabs, resolveSettingsMediaType,
  type SettingsSection, type SettingsListTab, type SettingsMediaType,
} from "@/components/settings/mediaSettings";
import styles from "./page.module.css";

const TIER_THEME: Record<string, { main: string; glow: string; label: string }> = {
  free: { main: "#6a7090", glow: "#6a709033", label: "FREE" },
  mid: { main: "#60a5fa", glow: "#60a5fa33", label: "MID" },
  pro: { main: "#ff4d85", glow: "#ff4d8533", label: "PRO" },
};

function authHeaders() {
  return { Authorization: `Bearer ${getPb().authStore.token ?? ''}` };
}

async function fetchList(type: "wishlist" | "blocklist" | "watched", mediaType: string) {
  const res = await fetch(`/api/lists/${type}?media_type=${mediaType}`, { headers: authHeaders() });
  if (!res.ok) return [];
  return res.json();
}

async function deleteFromList(type: "wishlist" | "blocklist" | "watched", movieId: number, mediaType: string) {
  await fetch(`/api/lists/${type}?movie_id=${movieId}&media_type=${mediaType}`, {
    method: "DELETE", headers: authHeaders(),
  });
}

// ── Componente principal ──────────────────────────────────────────
export default function SettingsPage() {
  const router = useRouter();
  const [user, setUser] = useState<AppUser | null>(null);
  const [section, setSection] = useState<SettingsSection>("perfil");
  const [listTab, setListTab] = useState<SettingsListTab>("wishlist");

  // Perfil
  const [name, setName] = useState("");
  const [nameLoading, setNameLoading] = useState(false);
  const [nameMsg, setNameMsg] = useState<{ text: string; ok: boolean } | null>(null);

  // País para ver disponibilidad de plataformas ("Dónde ver")
  // Se arranca con el default para evitar mismatch SSR/hydration; el valor
  // guardado en localStorage se aplica después del mount.
  const [country, setCountry] = useState<string>(() => getDefaultCountry());
  const [countryMsg, setCountryMsg] = useState<{ text: string; ok: boolean } | null>(null);

  // Listas (Audiovisuales)
  const [mediaFilter, setMediaFilter] = useState<SettingsMediaType>("peliculas");
  const [wishlist, setWishlist] = useState<WishlistItem[]>([]);
  const [blocklist, setBlocklist] = useState<BlocklistItem[]>([]);
  const [watched, setWatched] = useState<WatchedItem[]>([]);
  const [listsLoading, setListsLoading] = useState(false);
  // ids (movie_id) marcados como "Ya Vista" desde la wishlist — reciben borde verde
  const [markedViewedIds, setMarkedViewedIds] = useState<Set<number>>(new Set());

  // Media type sobre el que operan las listas de la sección activa
  // audiovisuales sigue las chips (peliculas|series); juegos siempre
  // "videojuegos" (un solo tipo → sin chips de filtro).
  const activeMediaType = resolveSettingsMediaType(section, mediaFilter);

  // Mini detail modal — info de la Media desde la base
  const [detail, setDetail] = useState<{
    type: "wishlist" | "blocklist" | "watched";
    movie_id: number; movie_title: string; movie_poster: string;
    movie_year?: number | null; movie_overview?: string;
    genres?: string[]; media_type?: string; source_title?: string; reason?: string;
    rating?: number | null;
  } | null>(null);

  // Cargar usuario al montar
  useEffect(() => {
    if (!isLoggedIn()) { router.replace("/login?redirect=/settings"); return; }
    const u = getUser();
    setUser(u);
    setName(u?.name ?? "");
    setCountry(getCountry()); // aplicar el país guardado en localStorage
  }, [router]);

  // Cargar listas al entrar a la sección o cambiar el filtro: audiovisuales
  // con media_type=peliculas|series; juegos con media_type=videojuegos.
  useEffect(() => {
    if (section !== "audiovisuales" && section !== "juegos") return;
    const mt = resolveSettingsMediaType(section, mediaFilter);
    setListsLoading(true);
    Promise.all([
      fetchList("wishlist", mt),
      fetchList("blocklist", mt),
      fetchList("watched", mt),
    ]).then(([w, b, wt]) => {
      const wishItems = Array.isArray(w) ? w : [];
      const blockItems = Array.isArray(b) ? b : [];
      const watchItems = Array.isArray(wt) ? wt : [];
      setWishlist(wishItems);
      setBlocklist(blockItems);
      setWatched(watchItems);
      // Los ítems de la wishlist que ya están en "Ya vistas" arrancan en verde
      setMarkedViewedIds(prev => {
        const next = new Set(prev);
        for (const it of watchItems) next.add(it.movie_id);
        return next;
      });
    }).finally(() => setListsLoading(false));
  }, [section, mediaFilter]);

  const tierTheme = TIER_THEME[user?.role ?? "free"];
  const avatarUrl = user ? getAvatarUrl(user, "128x128") : null;

  // ── Guardar nombre ────────────────────────────────────────────────
  const saveName = async () => {
    if (!name.trim()) return;
    setNameLoading(true);
    setNameMsg(null);
    try {
      const res = await fetch("/api/auth/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (res.ok) {
        setNameMsg({ text: "Nombre actualizado ✓", ok: true });
        setUser(prev => prev ? { ...prev, name: data.name } : prev);
      } else {
        setNameMsg({ text: data.error ?? "Error al guardar", ok: false });
      }
    } catch {
      setNameMsg({ text: "Error de conexión", ok: false });
    } finally {
      setNameLoading(false);
      setTimeout(() => setNameMsg(null), 3000);
    }
  };

  // ── Quitar de lista ───────────────────────────────────────────────
  const removeWishlist = async (movieId: number) => {
    await deleteFromList("wishlist", movieId, activeMediaType);
    setWishlist(prev => prev.filter(i => i.movie_id !== movieId));
    setMarkedViewedIds(prev => { const n = new Set(prev); n.delete(movieId); return n; });
  };
  const removeBlocklist = async (movieId: number) => {
    await deleteFromList("blocklist", movieId, activeMediaType);
    setBlocklist(prev => prev.filter(i => i.movie_id !== movieId));
  };
  const removeWatched = async (movieId: number) => {
    await deleteFromList("watched", movieId, activeMediaType);
    setWatched(prev => prev.filter(i => i.movie_id !== movieId));
  };

  // ── Marcar como ya vista/jugado desde la wishlist ─────────────────
  const markWatchedFromWishlist = async (item: WishlistItem) => {
    await fetch('/api/lists/watched', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getPb().authStore.token}` },
      body: JSON.stringify({
        movie_id: item.movie_id,
        movie_title: item.movie_title,
        movie_poster: item.movie_poster,
        movie_year: item.movie_year,
        media_type: activeMediaType,
        movie_overview: item.movie_overview ?? '',
        genres: item.genres,
      }),
    });
    // Agregar al estado local de watched
    setWatched(prev => [...prev, {
      ...item,
      id: Date.now().toString(),
      rating: null,
      rated_at: null,
    }]);
    // Marcar el ítem con borde verde (queda en wishlist hasta que apriete ✘)
    setMarkedViewedIds(prev => new Set(prev).add(item.movie_id));
  };

  // ── Puntuar / quitar puntuación ───────────────────────────────────
  const rateWatched = async (movieId: number, rating: number | null) => {
    const res = await fetch("/api/lists/watched/rating", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify({ movie_id: movieId, media_type: activeMediaType, rating }),
    });
    if (res.ok) {
      setWatched(prev => prev.map(w =>
        w.movie_id === movieId
          ? { ...w, rating, rated_at: rating != null ? new Date().toISOString() : null }
          : w
      ));
    }
  };

  // ── JSX ───────────────────────────────────────────────────────────
  if (!user) return (
    <div className={styles.loadingWrap}>
      <p className={styles.loadingText}>Cargando...</p>
    </div>
  );

  return (
    <div
      className={styles.root}
      style={{
        "--tier-main": tierTheme.main,
        "--tier-glow": tierTheme.glow,
      } as React.CSSProperties}
    >

      {/* Botón volver */}
      <button className={`btn-nav ${styles.backBtn}`}
        onClick={() => router.push("/")}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M19 12H5m7 7-7-7 7-7" />
        </svg>
        INICIO
      </button>

      {/* Contenedor principal */}
      <div className={styles.container}>

        {/* Header: avatar + nombre + tier */}
        <div className={styles.profileCard}>
          {/* Avatar */}
          <div className={styles.avatar}>
            {avatarUrl ? (
              <img src={avatarUrl} alt="avatar" className={styles.avatarImg} />
            ) : (
              <span className={styles.avatarInitial}>
                {(user.name || user.email).charAt(0).toUpperCase()}
              </span>
            )}
          </div>

          <div className={styles.identity}>
            <p className={styles.userName}>
              {user.name || "Sin nombre"}
            </p>
            <p className={styles.userEmail}>{user.email}</p>
          </div>

          {/* Badge tier */}
          <div className={styles.tierBox}>
            <span className={styles.tierBadge}>
              {tierTheme.label}
            </span>
            {/* Placeholder suscripción */}
            <p className={styles.tierExpiry}>
              Vencimiento: próximamente
            </p>
          </div>
        </div>

        {/* Tabs de sección: Perfil | Audiovisuales | Juegos */}
        <ListSubtabBar tabs={SETTINGS_TOP_TABS} active={section} onChange={setSection} />

        {/* ── Tab: Perfil ── */}
        {section === "perfil" && (
          <div className={styles.panel}>
            <p className={styles.sectionTitle}>
              Datos personales
            </p>

            {/* Nombre */}
            <label className={styles.label}>
              Nombre visible
            </label>
            <div className={styles.nameRow}>
              <input
                value={name}
                onChange={e => setName(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") saveName(); }}
                maxLength={60}
                placeholder="Tu nombre..."
                className={styles.input}
              />
              <button
                onClick={saveName}
                disabled={nameLoading || !name.trim() || name.trim() === user.name}
                className={styles.saveBtn}
                style={{ "--save-cursor": nameLoading ? "wait" : "pointer" } as React.CSSProperties}
              >
                {nameLoading ? "..." : "Guardar"}
              </button>
            </div>
            {nameMsg && (
              <p
                className={styles.formMsg}
                style={{ "--msg-color": nameMsg.ok ? "#4caf8a" : "#e05a5a" } as React.CSSProperties}
              >
                {nameMsg.text}
              </p>
            )}

            {/* Separador */}
            <div className={styles.separator} />

            {/* País para ver disponibles — define el país de "Dónde ver" (localStorage) */}
            <label className={styles.label}>
              País para ver disponibles
            </label>
            <div className={styles.selectWrap}>
              <select
                className={`country-select ${styles.select}`}
                value={country}
                onChange={e => {
                  const code = e.target.value;
                  saveCountry(code);
                  setCountry(code);
                  setCountryMsg({ text: "País actualizado ✓", ok: true });
                  setTimeout(() => setCountryMsg(null), 2500);
                }}
              >
                {COUNTRY_LIST.map(c => (
                  <option key={c.code} value={c.code}>{flagEmoji(c.code)} {c.name}</option>
                ))}
              </select>
              <span className={styles.selectArrow}>
                ▾
              </span>
            </div>
            {countryMsg && (
              <p
                className={styles.formMsg}
                style={{ "--msg-color": countryMsg.ok ? "#4caf8a" : "#e05a5a" } as React.CSSProperties}
              >
                {countryMsg.text}
              </p>
            )}

            {/* Separador */}
            <div className={styles.separator} />

            {/* Suscripción — placeholder */}
            <p className={styles.sectionTitleSub}>
              Suscripción
            </p>
            <div className={styles.subPanel}>
              <div>
                <span className={styles.subBadge}>
                  {tierTheme.label}
                </span>
                <p className={styles.subPlanText}>
                  {user.role === "free"
                    ? "Plan gratuito · 7 recomendaciones/día"
                    : user.role === "mid"
                      ? "Plan Mid · 20 recomendaciones/día"
                      : "Plan Pro · Ilimitado · LLM + Embeddings"}
                </p>
              </div>
              <button disabled className={styles.changePlanBtn}>
                Cambiar plan (próx.)
              </button>
            </div>

            {/* Email (solo lectura) */}
            <div className={styles.emailGroup}>
              <label className={styles.label}>
                Email (no editable)
              </label>
              <p className={styles.readonlyEmail}>
                {user.email}
              </p>
            </div>
          </div>
        )}

        {/* ── Sección: Audiovisuales ── */}
        {section === "audiovisuales" && (
          <div className={styles.panel}>

            {/* Subtabs Wishlist | Vista | Bloqueos */}
            <ListSubtabBar tabs={getListTabs("audiovisuales")} active={listTab} onChange={setListTab} />

            {/* Filtro películas / series */}
            <div className={styles.filterRow}>
              {SETTINGS_SECTIONS.audiovisuales.mediaTypes.map(m => (
                <button key={m.key} onClick={() => setMediaFilter(m.key)}
                  className={mediaFilter === m.key ? `${styles.chip} ${styles.chipActive}` : styles.chip}>
                  {m.label}
                </button>
              ))}
              <span className={styles.chipCount}>
                {listTab === "wishlist" ? wishlist.length
                  : listTab === "watched" ? watched.length
                    : blocklist.length} {listTab === "wishlist" ? "guardadas"
                      : listTab === "watched" ? "vistas"
                        : "bloqueadas"}
              </span>
            </div>

            {listsLoading && (
              <p className={styles.listLoading}>
                Cargando...
              </p>
            )}

            {/* Items wishlist */}
            {!listsLoading && listTab === "wishlist" && (
              <WishlistList
                items={wishlist}
                markedViewedIds={markedViewedIds}
                watchedLabel={SETTINGS_SECTIONS.audiovisuales.watchedLabel}
                emptyText={SETTINGS_SECTIONS.audiovisuales.emptyCopy.wishlist}
                onRemove={removeWishlist}
                onMarkWatched={markWatchedFromWishlist}
                onOpenDetail={(item) => setDetail({
                  type: "wishlist", movie_id: item.movie_id, movie_title: item.movie_title,
                  movie_poster: item.movie_poster, movie_year: item.movie_year,
                  movie_overview: item.movie_overview, genres: item.genres,
                  media_type: item.media_type, source_title: item.source_title, reason: item.reason,
                })}
              />
            )}

            {/* Items blocklist */}
            {!listsLoading && listTab === "blocklist" && (
              <BlocklistList
                items={blocklist}
                emptyText={SETTINGS_SECTIONS.audiovisuales.emptyCopy.blocklist}
                onRemove={removeBlocklist}
                onOpenDetail={(item) => setDetail({
                  type: "blocklist", movie_id: item.movie_id, movie_title: item.movie_title,
                  movie_poster: item.movie_poster, movie_overview: item.movie_overview,
                  genres: item.genres, media_type: item.media_type,
                })}
              />
            )}

            {/* Items watched */}
            {!listsLoading && listTab === "watched" && (
              <WatchedList
                items={watched}
                mediaType={mediaFilter}
                watchedLabel={SETTINGS_SECTIONS.audiovisuales.watchedLabel}
                emptyText={SETTINGS_SECTIONS.audiovisuales.emptyCopy.watched}
                onRemove={removeWatched}
                onRate={rateWatched}
                onOpenDetail={(item) => setDetail({
                  type: "watched", movie_id: item.movie_id, movie_title: item.movie_title,
                  movie_poster: item.movie_poster, movie_year: item.movie_year,
                  movie_overview: item.movie_overview, genres: item.genres,
                  media_type: item.media_type, rating: item.rating,
                })}
              />
            )}
          </div>
        )}

        {/* ── Sección: Juegos — listas reales con media_type=videojuegos ── */}
        {section === "juegos" && (
          <div className={styles.panel}>

            {/* Subtabs Wishlist | Ya jugados | Bloqueos */}
            <ListSubtabBar tabs={getListTabs("juegos")} active={listTab} onChange={setListTab} />

            {listsLoading && (
              <p className={styles.listLoading}>
                Cargando...
              </p>
            )}

            {/* Items wishlist */}
            {!listsLoading && listTab === "wishlist" && (
              <WishlistList
                items={wishlist}
                markedViewedIds={markedViewedIds}
                watchedLabel={SETTINGS_SECTIONS.juegos.watchedLabel}
                emptyText={SETTINGS_SECTIONS.juegos.emptyCopy.wishlist}
                onRemove={removeWishlist}
                onMarkWatched={markWatchedFromWishlist}
                onOpenDetail={(item) => setDetail({
                  type: "wishlist", movie_id: item.movie_id, movie_title: item.movie_title,
                  movie_poster: item.movie_poster, movie_year: item.movie_year,
                  movie_overview: item.movie_overview, genres: item.genres,
                  media_type: item.media_type, source_title: item.source_title, reason: item.reason,
                })}
              />
            )}

            {/* Items blocklist */}
            {!listsLoading && listTab === "blocklist" && (
              <BlocklistList
                items={blocklist}
                emptyText={SETTINGS_SECTIONS.juegos.emptyCopy.blocklist}
                onRemove={removeBlocklist}
                onOpenDetail={(item) => setDetail({
                  type: "blocklist", movie_id: item.movie_id, movie_title: item.movie_title,
                  movie_poster: item.movie_poster, movie_overview: item.movie_overview,
                  genres: item.genres, media_type: item.media_type,
                })}
              />
            )}

            {/* Items watched — "Ya jugados" */}
            {!listsLoading && listTab === "watched" && (
              <WatchedList
                items={watched}
                mediaType="videojuegos"
                watchedLabel={SETTINGS_SECTIONS.juegos.watchedLabel}
                emptyText={SETTINGS_SECTIONS.juegos.emptyCopy.watched}
                onRemove={removeWatched}
                onRate={rateWatched}
                onOpenDetail={(item) => setDetail({
                  type: "watched", movie_id: item.movie_id, movie_title: item.movie_title,
                  movie_poster: item.movie_poster, movie_year: item.movie_year,
                  movie_overview: item.movie_overview, genres: item.genres,
                  media_type: item.media_type, rating: item.rating,
                })}
              />
            )}
          </div>
        )}

        {/* ── Mini detail modal: info de la Media guardada en la base ── */}
        {detail && (
          <div
            onClick={() => setDetail(null)}
            className={styles.modalOverlay}
          >
            <div
              onClick={e => e.stopPropagation()}
              className={styles.modal}
            >
              <div className={styles.modalHeader}>
                {detail.movie_poster && (
                  <img src={detail.movie_poster} alt={detail.movie_title}
                    className={styles.modalPoster} />
                )}
                <div className={styles.modalBody}>
                  <p className={styles.modalTitle}>
                    {detail.movie_title}
                    {detail.movie_year && (
                      <span className={styles.modalYear}>
                        ({detail.movie_year})
                      </span>
                    )}
                  </p>
                  <p className={styles.modalMeta}>
                    {detail.type === "wishlist" ? "♥ Wishlist"
                      : detail.type === "watched"
                        ? (detail.media_type === "videojuegos" ? "✔ Ya jugado" : "✔ Ya vista")
                        : "⊘ Bloqueada"}
                    {detail.media_type ? ` · ${detail.media_type === "peliculas" ? "Película" : detail.media_type === "videojuegos" ? "Videojuego" : "Serie"}` : ""}
                  </p>
                  {detail.type === "wishlist" && detail.source_title && (
                    <p className={styles.modalSource}>
                      Por qué viste <span className={styles.modalSourceTitle}>{detail.source_title}</span>
                    </p>
                  )}
                  {detail.type === "wishlist" && detail.reason && (
                    <p className={styles.modalReason}>
                      {detail.reason}
                    </p>
                  )}
                  {detail.type === "watched" && detail.rating != null && (
                    <div className={styles.modalRating}>
                      <StarRating value={detail.rating} readOnly size="sm" accentColor="#f7e3ba" />
                    </div>
                  )}
                </div>
              </div>

              {Array.isArray(detail.genres) && detail.genres.length > 0 && (
                <div className={styles.genreRow}>
                  {detail.genres.map(g => (
                    <span key={g} className={styles.genreChip}>
                      {g}
                    </span>
                  ))}
                </div>
              )}

              {detail.movie_overview ? (
                <p className={styles.modalOverview}>
                  {detail.movie_overview}
                </p>
              ) : (
                <p className={styles.modalNoOverview}>
                  Busque esta película nuevamente para leer la sinopsis.
                </p>
              )}

              <button
                onClick={() => setDetail(null)}
                className={styles.closeBtn}
              >
                Cerrar
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
