// Vector embeddings con Ollama y caché en memoria (RF-6, RF-8).

interface CacheEntry {
  data: number[];
  expiresAt: number;
}

const CACHE_TTL_MS = 60 * 60 * 1000;
const embeddingsCache: Map<string, CacheEntry> = new Map();

// Helpers de Caché (Exportados por si los necesitas en otros lados)
export function cacheGetEmbedding(map: Map<string, CacheEntry>, key: string): number[] | null {
  const entry = map.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    map.delete(key);
    return null;
  }
  return entry.data;
}

export function cacheSetEmbedding(map: Map<string, CacheEntry>, key: string, data: number[]): void {
  map.set(key, { data, expiresAt: Date.now() + CACHE_TTL_MS });
}

// Obtiene el embedding de un texto usando Ollama (nomic-embed-text)
export const getEmbedding = async (text: string): Promise<number[] | null> => {
  if (!text) return null;

  const cached = cacheGetEmbedding(embeddingsCache, text);
  if (cached) return cached;

  try {
    const res = await fetch("http://localhost:11434/api/embeddings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "nomic-embed-text", prompt: text }),
    });

    if (!res.ok) throw new Error("Ollama error");

    const data = await res.json();
    const vector: number[] | undefined = data.embedding;

    if (vector) {
      cacheSetEmbedding(embeddingsCache, text, vector);
    }
    return vector || null;
  } catch (error) {
    console.error("Embedding Error:", error);
    return null;
  }
};

/* Calcula la similitud coseno entre dos vectores */
export const cosineSim = (a: number[], b: number[]): number => {
  if (!a || !b || a.length !== b.length) return 0;
  const dot = a.reduce((sum, v, i) => sum + v * b[i], 0);
  const magA = Math.sqrt(a.reduce((sum, v) => sum + v * v, 0));
  const magB = Math.sqrt(b.reduce((sum, v) => sum + v * v, 0));
  return magA && magB ? dot / (magA * magB) : 0;
};
