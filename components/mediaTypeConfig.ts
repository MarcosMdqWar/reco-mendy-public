// components/mediaTypeConfig.ts
// Configuración por tipo de medio para el modal de detalle y las etiquetas
// de "vista/jugado". Módulo puro (sin hooks ni JSX) para poder importarlo
// desde componentes cliente y tests.

export type MediaType = "peliculas" | "series" | "videojuegos" | "musica";

export interface MediaTypeSections {
  episodes: boolean;       // "MEJORES EPISODIOS" + episodios-top fetch (series only)
  providers: boolean;      // "¿DÓNDE VER?" TMDb watch providers
  seriesGraph: boolean;    // SeriesGraph link (series only)
  rottenTomatoes: boolean; // Rotten Tomatoes link (universal for audiovisual)
  imdb: boolean;           // IMDb link (from detalles fetch)
  trailer: boolean;        // Trailer button + embed (from detalles fetch)
  musicMeta: boolean;      // música: metadata Deezer (BPM, duración, pistas, preview)
}

export interface MediaTypeConfig {
  apiBase: string;
  watchedLabel: string; // root label, e.g. "Ya vista" | "Ya jugado"
  sections: MediaTypeSections;
  extraRows?: { studio: boolean; platforms: boolean }; // videojuegos rows
}

export const MEDIA_TYPE_CONFIGS: Record<MediaType, MediaTypeConfig> = {
  peliculas: {
    apiBase: "/api/peliculas",
    watchedLabel: "Ya vista",
    sections: {
      episodes: false,
      providers: true,
      seriesGraph: false,
      rottenTomatoes: true,
      imdb: true,
      trailer: true,
      musicMeta: false,
    },
  },
  series: {
    apiBase: "/api/series",
    watchedLabel: "Ya vista",
    sections: {
      episodes: true,
      providers: true,
      seriesGraph: true,
      rottenTomatoes: true,
      imdb: true,
      trailer: true,
      musicMeta: false,
    },
  },
  videojuegos: {
    apiBase: "/api/videojuegos",
    watchedLabel: "Ya jugado",
    sections: {
      episodes: false,
      providers: false,
      seriesGraph: false,
      rottenTomatoes: false,
      imdb: false,
      trailer: false,
      musicMeta: false,
    },
    extraRows: { studio: true, platforms: true },
  },
  musica: {
    apiBase: "/api/musica",
    watchedLabel: "Ya escuchada",
    sections: {
      episodes: false,
      providers: false,
      seriesGraph: false,
      rottenTomatoes: false,
      imdb: false,
      trailer: false,
      musicMeta: true,
    },
    extraRows: { studio: true, platforms: false }, // artista y álbum como filas extra
  },
};

export function getMediaTypeConfig(mediaType: MediaType): MediaTypeConfig {
  return MEDIA_TYPE_CONFIGS[mediaType];
}

// Cross-recommendation button label. The cross route supports
// from=peliculas|series|videojuegos; videojuegos targets BOTH the peliculas
// and series pools (merged), so its label names both target types.
export function getCrossRecommendationLabel(from: MediaType): string {
  switch (from) {
    case "peliculas":   return "⇄ Serie similar";
    case "series":      return "⇄ Película similar";
    case "videojuegos": return "⇄ Película o serie similar";
    case "musica":      return "⇄ Artista similar";
  }
}

// Watched/played action labels derived from a label root:
//   "Ya vista"  → full "Ya vista",  shortTitle "Vista",  shortLower "vista"
//   "Ya jugado" → full "Ya jugado", shortTitle "Jugado", shortLower "jugado"
// The default ("Ya vista") reproduces the exact pre-config audiovisual labels.
export function derivePlayedLabels(playedLabel: string): {
  full: string;
  shortTitle: string;
  shortLower: string;
} {
  const short = playedLabel.replace(/^Ya\s+/, "");
  return {
    full: playedLabel,
    shortTitle: short.charAt(0).toUpperCase() + short.slice(1),
    shortLower: short,
  };
}