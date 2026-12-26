// lib/random-series.ts
// Catálogo de series por ID de TMDb (verificados). Favoritos primero.
// `getRandomSeriesId` rota en ciclos mezclados para que todas aparezcan antes de repetir.

export const randomSeriesIds: number[] = [
  // Favoritos
  60625, // Rick y Morty
  7217, // Casados con Hijos (Argentina)
  126506, // Smiling Friends
  1398, // Los Soprano
  31132, // Un Show Más
  7842, // Tom y Jerry (clásico)
  1920, // Twin Peaks
  890, // Neon Genesis Evangelion
  71446, // La Casa de Papel
  2004, // Malcolm el de en Medio

  // Drama
  1396, // Breaking Bad
  1399, // Game of Thrones
  66732, // Stranger Things
  1402, // The Walking Dead
  57243, // Doctor Who
  37680, // Suits
  60574, // Peaky Blinders
  42009, // Black Mirror
  93405, // Squid Game
  100088, // The Last of Us
  82856, // The Mandalorian
  73586, // Yellowstone
  119051, // Wednesday
  136315, // The Bear
  1911, // Dexter

  // Thriller / Crimen
  19885, // Sherlock
  46533, // The Americans
  62286, // Fear the Walking Dead
  60059, // Better Call Saul
  62560, // Mr. Robot
  67744, // Mindhunter
  69740, // Ozark
  46648, // True Detective
  2288, // Prison Break
  1431, // CSI
  1438, // The Wire
  1104, // Mad Men
  76331, // Succession
  87108, // Chernobyl
  76479, // The Boys
  60622, // Fargo

  // Comedia
  1418, // The Big Bang Theory
  2316, // The Office (US)
  4557, // Friends
  48891, // Brooklyn Nine-Nine
  1421, // Modern Family
  70573, // GLOW
  66573, // The Good Place
  67070, // Fleabag
  61222, // BoJack Horseman
  1400, // Seinfeld
  4589, // Arrested Development
  2710, // It's Always Sunny in Philadelphia
  4546, // Curb Your Enthusiasm
  8592, // Parks and Recreation
  18347, // Community
  4556, // Scrubs
  1100, // How I Met Your Mother
  456, // The Simpsons
  615, // Futurama
  2190, // South Park
  1434, // Family Guy

  // Sci-Fi / Fantasía / Anime
  95396, // Severance
  94605, // Arcane
  1412, // Arrow
  4607, // LOST
  70523, // Dark
  196322, // Dark Matter
  246, // Avatar: La leyenda de Aang
  1429, // Attack on Titan
  31911, // Fullmetal Alchemist: Brotherhood
  30991, // Cowboy Bebop
  13916, // Death Note
  63926, // One Punch Man
  88803, // Vinland Saga
  85937, // Demon Slayer
  15260, // Adventure Time
  40075, // Gravity Falls
  94997, // House of the Dragon
  65494, // The Crown
  69478, // The Handmaid's Tale
  54344, // The Leftovers
  1414, // The Shield
  1274, // Six Feet Under
  1406, // Deadwood
  4087, // The X-Files

  // Documental / Limitada
  210232, // The Watcher
  95665, // Inventing Anna
  77601, // Wild Wild Country
  64439, // Making a Murderer
  4613, // Band of Brothers
  58474, // Cosmos
];

const shuffle = (items: number[]): number[] => {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

const uniqueIds = [...new Set(randomSeriesIds)];
let order: number[] = [];
let cursor = 0;

export function getRandomSeriesId(): number {
  if (uniqueIds.length === 0) return 0;
  if (cursor === 0 || order.length === 0) {
    order = shuffle(uniqueIds);
  }
  const id = order[cursor];
  cursor = (cursor + 1) % order.length;
  return id;
}
