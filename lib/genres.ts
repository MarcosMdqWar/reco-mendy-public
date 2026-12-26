// lib/genres.ts
// Lists of matchable genres shared between the GenreSelector UI and server routes.
// They live in a plain module (no "use client") so both server routes and client
// components can import them safely.

export const MOVIE_GENRES = [
  { id: 28,    name: "Acción"         },
  { id: 12,    name: "Aventura"       },
  { id: 16,    name: "Animación"      },
  { id: 35,    name: "Comedia"        },
  { id: 10749, name: "Romance"        },
  { id: 10751, name: "Familia"        },
  { id: 99,    name: "Documental"     },
  { id: 18,    name: "Drama"          },
  { id: 14,    name: "Fantasía"       },
  { id: 36,    name: "Historia"       },
  { id: 27,    name: "Terror"         },
  { id: 10402, name: "Música"         },
  { id: 9648,  name: "Misterio"       },
  { id: 878,   name: "Ciencia ficción"},
  { id: 53,    name: "Thriller"       },
  { id: 37,    name: "Western"        },
];

export const SERIES_GENRES = [
  { id: 10759, name: "Acción"         },
  { id: 16,    name: "Animación"      },
  { id: 35,    name: "Comedia"        },
  { id: 10749, name: "Romance"        },
  { id: 10751, name: "Familia"        },
  { id: 99,    name: "Documental"     },
  { id: 18,    name: "Drama"          },
  { id: 36,    name: "Historia"       },
  { id: 10765, name: "Sci-Fi & Fantasy"},
  { id: 27,    name: "Terror"         },
  { id: 9648,  name: "Misterio"       },
  { id: 10768, name: "Bélica"         },
  { id: 37,    name: "Western"        },
];

// Video game genres use IGDB genre IDs (not TMDb). Same shape as the lists
// above so GenreSelector and server routes can iterate them uniformly.
export const GAME_GENRES = [
  { id: 4,  name: "Lucha"                    },
  { id: 5,  name: "Shooter"                  },
  { id: 7,  name: "Música"                   },
  { id: 8,  name: "Plataformas"              },
  { id: 9,  name: "Puzle"                    },
  { id: 10, name: "Carreras"                 },
  { id: 11, name: "Estrategia en tiempo real"},
  { id: 12, name: "Rol"                      },
  { id: 13, name: "Simulación"               },
  { id: 14, name: "Deportes"                 },
  { id: 15, name: "Estrategia"               },
  { id: 16, name: "Cartas"                   },
  { id: 24, name: "Táctico"                  },
  { id: 26, name: "Trivia"                   },
  { id: 31, name: "Aventura"                 },
  { id: 32, name: "Arcade"                   },
  { id: 33, name: "Indie"                    },
  { id: 35, name: "Mundo abierto"            },
];

// Radar normalization: gameToItem stores IGDB genre names (English) when the
// nested `name` is present. The radar buckets by GAME_GENRES Spanish labels,
// so map the IGDB names we expect back to the canonical Spanish label.
export const GAME_GENRE_IGDB_TO_LABEL: Record<string, string> = {
  "Fighting": "Lucha",
  "Shooter": "Shooter",
  "Music": "Música",
  "Platform": "Plataformas",
  "Puzzle": "Puzle",
  "Racing": "Carreras",
  "Real Time Strategy (RTS)": "Estrategia en tiempo real",
  "Role-playing (RPG)": "Rol",
  "Simulator": "Simulación",
  "Sport": "Deportes",
  "Strategy": "Estrategia",
  "Turn-based strategy (TBS)": "Cartas",
  "Tactical": "Táctico",
  "Quiz/Trivia": "Trivia",
  "Adventure": "Aventura",
  "Arcade": "Arcade",
  "Indie": "Indie",
  "Open world": "Mundo abierto",
};

// Video game moods → IGDB genre IDs. Mirror of the MOODS map in
// GenreSelector.tsx so server routes (por-genero) and the UI agree.
export const GAME_MOODS: Record<string, { genres: number[]; emoji: string; label: string; desc: string }> = {
  aventurero: {
    emoji: "🗺️", label: "Aventurero",
    desc: "Aventura · Mundo abierto · Rol",
    genres: [31, 35, 12],
  },
  estratega: {
    emoji: "♟️", label: "Estratega",
    desc: "Estrategia · Táctico · RTS",
    genres: [15, 24, 11],
  },
  competitivo: {
    emoji: "🏆", label: "Competitivo",
    desc: "Shooter · Lucha · Deportes",
    genres: [5, 4, 14],
  },
  frenetico: {
    emoji: "😤", label: "Frenético",
    desc: "Shooter · Carreras · Arcade",
    genres: [5, 10, 32],
  },
  relajado: {
    emoji: "☕", label: "Relajado",
    desc: "Puzle · Simulación · Indie",
    genres: [9, 13, 33],
  },
  retro: {
    emoji: "👾", label: "Retro",
    desc: "Arcade · Plataformas · Música",
    genres: [32, 8, 7],
  },
};