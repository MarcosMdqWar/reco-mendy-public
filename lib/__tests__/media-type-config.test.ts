// lib/__tests__/media-type-config.test.ts
// Unit tests for the shared per-mediaType config consumed by MediaDetailModal
// and RecommendationsCarousel. These assert that the peliculas/series configs
// reproduce the legacy hardcoded modal behavior exactly, and only "videojuegos"
// diverges (no RT/SeriesGraph/episodes/providers, store links + studio/platforms
// rows, "Ya jugado" labels).

import { describe, it, expect } from "vitest";
import {
  MEDIA_TYPE_CONFIGS,
  getMediaTypeConfig,
  derivePlayedLabels,
  getCrossRecommendationLabel,
} from "@/components/mediaTypeConfig";

describe("MEDIA_TYPE_CONFIGS — audiovisual behavior", () => {
  it("peliculas config reproduces the legacy modal behavior", () => {
    const c = MEDIA_TYPE_CONFIGS.peliculas;
    expect(c.apiBase).toBe("/api/peliculas");
    expect(c.watchedLabel).toBe("Ya vista");
    // Exact legacy output: no episodes, no SeriesGraph, but providers + RT +
    // IMDb + trailer always on, no extra rows.
    expect(c.sections).toEqual({
      episodes: false,
      providers: true,
      seriesGraph: false,
      rottenTomatoes: true,
      imdb: true,
      trailer: true,
      musicMeta: false,
    });
    expect(c.extraRows).toBeUndefined();
  });

  it("series config enables the series-only sections", () => {
    const c = MEDIA_TYPE_CONFIGS.series;
    expect(c.apiBase).toBe("/api/series");
    expect(c.sections.episodes).toBe(true); // MEJORES EPISODIOS + episodios-top fetch
    expect(c.sections.seriesGraph).toBe(true);
    expect(c.sections.providers).toBe(true);
    expect(c.sections.rottenTomatoes).toBe(true);
    expect(c.sections.imdb).toBe(true);
    expect(c.sections.trailer).toBe(true);
    expect(c.extraRows).toBeUndefined();
  });

  it("videojuegos config disables RT/SeriesGraph/episodes/providers and adds game rows", () => {
    const c = MEDIA_TYPE_CONFIGS.videojuegos;
    expect(c.apiBase).toBe("/api/videojuegos");
    expect(c.watchedLabel).toBe("Ya jugado");
    // Game modal omits Rotten Tomatoes (AC), SeriesGraph, episodes and TMDb providers.
    expect(c.sections).toEqual({
      episodes: false,
      providers: false,
      seriesGraph: false,
      rottenTomatoes: false,
      imdb: false,
      trailer: false,
      musicMeta: false,
    });
    expect(c.extraRows).toEqual({ studio: true, platforms: true });
  });
});

describe("getMediaTypeConfig", () => {
  it("resolves each media type to its stable config object", () => {
    expect(getMediaTypeConfig("peliculas")).toBe(MEDIA_TYPE_CONFIGS.peliculas);
    expect(getMediaTypeConfig("series")).toBe(MEDIA_TYPE_CONFIGS.series);
    expect(getMediaTypeConfig("videojuegos")).toBe(MEDIA_TYPE_CONFIGS.videojuegos);
  });
});

describe("derivePlayedLabels", () => {
  it('default "Ya vista" reproduces the exact audiovisual labels', () => {
    // Carousel: "✓ Vista" / "✓ Ya vista" / "○ Ya vista"; modal: "✓ Ya vista" / "○ Marcar vista".
    expect(derivePlayedLabels("Ya vista")).toEqual({
      full: "Ya vista",
      shortTitle: "Vista",
      shortLower: "vista",
    });
  });

  it('"Ya jugado" derives the game labels', () => {
    // Carousel: "✓ Jugado" / "✓ Ya jugado" / "○ Ya jugado"; modal: "✓ Ya jugado" / "○ Marcar jugado".
    expect(derivePlayedLabels("Ya jugado")).toEqual({
      full: "Ya jugado",
      shortTitle: "Jugado",
      shortLower: "jugado",
    });
  });
});

describe("getCrossRecommendationLabel — cross button", () => {
  it("maps each source to the label of its target pool", () => {
    // peliculas → series; series → peliculas; videojuegos → merged pools.
    expect(getCrossRecommendationLabel("peliculas")).toBe("⇄ Serie similar");
    expect(getCrossRecommendationLabel("series")).toBe("⇄ Película similar");
    expect(getCrossRecommendationLabel("videojuegos")).toBe("⇄ Película o serie similar");
  });
});