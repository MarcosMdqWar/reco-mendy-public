// lib/use-lists.ts
// Listas del usuario: wishlist, blocklist y watched (RF-13, RF-14).
// Hook que maneja wishlist, blocklist y watched en el cliente.
// Carga las listas al montar, expone funciones para agregar/quitar,
// y devuelve Sets de IDs para chequeos O(1) en el render.

import { useState, useEffect, useCallback, useMemo } from 'react';
import { getPb, isLoggedIn } from '@/lib/pocketbase';

export interface WishlistItem {
  id: string;
  movie_id: number;
  movie_title: string;
  movie_poster: string;
  movie_year: number | null;
  movie_overview: string;
  source_id: number | null;
  source_title: string;
  profile: string;
  reason: string;
  media_type: string;
  created: string;
  genres?: string[];
}

export interface BlocklistItem {
  id: string;
  movie_id: number;
  movie_title: string;
  movie_poster: string;
  movie_overview?: string;
  media_type: string;
  created: string;
  genres?: string[];
}

export interface WatchedItem {
  id: string;
  movie_id: number;
  movie_title: string;
  movie_poster: string;
  movie_year: number | null;
  movie_overview: string;
  media_type: string;
  rating: number | null;      // 0-10, null = sin puntuar
  rated_at: string | null;    // ISO date de cuando se puntuó
  created: string;
  genres?: string[];
}

export interface WishlistInput {
  movie_id: number; movie_title: string; movie_poster?: string;
  movie_year?: number; movie_overview?: string;
  source_id?: number; source_title?: string;
  profile?: string; reason?: string; genres?: string[];
}

export interface WatchedInput {
  movie_id: number; movie_title: string; movie_poster?: string; movie_year?: number;
  movie_overview?: string; genres?: string[];
}

export interface BlocklistInput {
  movie_id: number; movie_title: string; movie_poster?: string;
  genres?: string[];
}

function getToken(): string { return getPb().authStore.token ?? ''; }
function authHeaders() { return { Authorization: `Bearer ${getToken()}` }; }

export function useLists(mediaType: string, options: { enabled?: boolean } = {}) {
  const enabled = options.enabled !== false;
  const [wishlist,  setWishlist]  = useState<WishlistItem[]>([]);
  const [blocklist, setBlocklist] = useState<BlocklistItem[]>([]);
  const [watched,   setWatched]   = useState<WatchedItem[]>([]);
  const [loading,   setLoading]   = useState(false);

  // Sets de IDs para chequeos O(1) en el render.
  // Memoizados: si se reconstruyen en cada render, los useCallback que los
  // usan como dependencia (toggleWishlist/toggleWatched/toggleBlocklist)
  // cambian de identidad siempre y rompen la memoización de los consumidores.
  const wishlistIds = useMemo(
    () => new Set(wishlist.map(i => i.movie_id)),
    [wishlist]
  );
  const blocklistIds = useMemo(
    () => new Set(blocklist.map(i => i.movie_id)),
    [blocklist]
  );
  const watchedIds = useMemo(
    () => new Set(watched.map(i => i.movie_id)),
    [watched]
  );

  // Map movie_id → rating para mostrar estrellas
  const ratings = useMemo(() => {
    const map = new Map<number, number>();
    for (const w of watched) {
      if (w.rating != null) map.set(w.movie_id, w.rating);
    }
    return map;
  }, [watched]);

  // IDs a excluir de recomendaciones = blocklist + watched
  const excludedFromRecoIds = useMemo(
    () => new Set([...blocklistIds, ...watchedIds]),
    [blocklistIds, watchedIds]
  );

  useEffect(() => {
    if (!enabled) return;
    if (!isLoggedIn()) return;
    setLoading(true);
    Promise.all([
      fetch(`/api/lists/wishlist?media_type=${mediaType}`,  { headers: authHeaders() }).then(r => r.json()),
      fetch(`/api/lists/blocklist?media_type=${mediaType}`, { headers: authHeaders() }).then(r => r.json()),
      fetch(`/api/lists/watched?media_type=${mediaType}`,   { headers: authHeaders() }).then(r => r.json()),
    ]).then(([w, b, wt]) => {
      setWishlist(Array.isArray(w)  ? w  : []);
      setBlocklist(Array.isArray(b) ? b  : []);
      setWatched(Array.isArray(wt)  ? wt : []);
    }).catch(console.error)
      .finally(() => setLoading(false));
  }, [mediaType, enabled]);

  // ── Wishlist ──────────────────────────────────────────────────────
  const addToWishlist = useCallback(async (item: WishlistInput) => {
    if (!isLoggedIn()) return false;
    const res  = await fetch('/api/lists/wishlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ ...item, media_type: mediaType }),
    });
    const data = await res.json();
    if (data.alreadyExists) return 'exists';
    if (res.ok) { setWishlist(prev => [data, ...prev]); return true; }
    return false;
  }, [mediaType]);

  const removeFromWishlist = useCallback(async (movieId: number) => {
    if (!isLoggedIn()) return false;
    const res = await fetch(
      `/api/lists/wishlist?movie_id=${movieId}&media_type=${mediaType}`,
      { method: 'DELETE', headers: authHeaders() }
    );
    if (res.ok) { setWishlist(prev => prev.filter(i => i.movie_id !== movieId)); return true; }
    return false;
  }, [mediaType]);

  const toggleWishlist = useCallback(async (
    movie: Parameters<typeof addToWishlist>[0],
    currentMovie: { id?: number; title: string }
  ) => {
    if (wishlistIds.has(movie.movie_id)) return removeFromWishlist(movie.movie_id);
    return addToWishlist({ ...movie, source_id: currentMovie.id, source_title: currentMovie.title });
  }, [wishlistIds, addToWishlist, removeFromWishlist]);

  // ── Watched ───────────────────────────────────────────────────────
  const addToWatched = useCallback(async (item: WatchedInput) => {
    if (!isLoggedIn()) return false;
    const res  = await fetch('/api/lists/watched', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ ...item, media_type: mediaType }),
    });
    const data = await res.json();
    if (data.alreadyExists) return 'exists';
    if (res.ok) {
      // El nuevo registro puede venir sin rating todavía
      setWatched(prev => [{ ...data, rating: null, rated_at: null }, ...prev]);
      return true;
    }
    return false;
  }, [mediaType]);

  const removeFromWatched = useCallback(async (movieId: number) => {
    if (!isLoggedIn()) return false;
    const res = await fetch(
      `/api/lists/watched?movie_id=${movieId}&media_type=${mediaType}`,
      { method: 'DELETE', headers: authHeaders() }
    );
    if (res.ok) { setWatched(prev => prev.filter(i => i.movie_id !== movieId)); return true; }
    return false;
  }, [mediaType]);

  const toggleWatched = useCallback(async (item: Parameters<typeof addToWatched>[0]) => {
    if (watchedIds.has(item.movie_id)) return removeFromWatched(item.movie_id);
    return addToWatched(item);
  }, [watchedIds, addToWatched, removeFromWatched]);

  // ── Rating ─────────────────────────────────────────────────────────
  const rateMovie = useCallback(async (movieId: number, rating: number) => {
    if (!isLoggedIn()) return;
    // rating = 0..10 integer, o null para borrar
    const res = await fetch('/api/lists/watched/rating', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ movie_id: movieId, media_type: mediaType, rating }),
    });
    if (res.ok) {
      setWatched(prev => prev.map(w =>
        w.movie_id === movieId
          ? {
              ...w,
              rating: rating ?? null,
              rated_at: rating != null ? new Date().toISOString() : null,
            }
          : w
      ));
    }
  }, [mediaType]);

  // ── Blocklist ─────────────────────────────────────────────────────
  const addToBlocklist = useCallback(async (item: BlocklistInput) => {
    if (!isLoggedIn()) return false;
    const res  = await fetch('/api/lists/blocklist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ ...item, media_type: mediaType }),
    });
    const data = await res.json();
    if (data.alreadyExists) return 'exists';
    if (res.ok) { setBlocklist(prev => [data, ...prev]); return true; }
    return false;
  }, [mediaType]);

  const removeFromBlocklist = useCallback(async (movieId: number) => {
    if (!isLoggedIn()) return false;
    const res = await fetch(
      `/api/lists/blocklist?movie_id=${movieId}&media_type=${mediaType}`,
      { method: 'DELETE', headers: authHeaders() }
    );
    if (res.ok) { setBlocklist(prev => prev.filter(i => i.movie_id !== movieId)); return true; }
    return false;
  }, [mediaType]);

  const toggleBlocklist = useCallback(async (item: Parameters<typeof addToBlocklist>[0]) => {
    if (blocklistIds.has(item.movie_id)) return removeFromBlocklist(item.movie_id);
    return addToBlocklist(item);
  }, [blocklistIds, addToBlocklist, removeFromBlocklist]);

  return {
    wishlist, blocklist, watched,
    wishlistIds, blocklistIds, watchedIds,
    ratings,                        // Map<movie_id, rating>
    excludedFromRecoIds,            // blocklist + watched → ambos excluidos de recomendaciones
    loading,
    toggleWishlist,  removeFromWishlist,
    toggleWatched,   removeFromWatched,
    toggleBlocklist, removeFromBlocklist,
    rateMovie,
  };
}
