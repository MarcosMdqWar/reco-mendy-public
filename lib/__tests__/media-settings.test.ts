// lib/__tests__/media-settings.test.ts
// Unit tests for the settings media-type config consumed by
// app/settings/page.tsx and the extracted components/settings/* lists.
// These assert the two-level tab structure (Perfil | Audiovisuales | Juegos,
// per-section subtabs) and the watched-label derivation ("Ya vistas" |
// "Ya jugados" → action labels).

import { describe, it, expect } from "vitest";
import {
  SETTINGS_TOP_TABS,
  SETTINGS_SECTIONS,
  getSettingsSection,
  getListTabs,
  deriveWatchedLabels,
  resolveSettingsMediaType,
} from "@/components/settings/mediaSettings";

describe("SETTINGS_TOP_TABS — two-level navigation", () => {
  it("exposes Perfil | Audiovisuales | Juegos in order", () => {
    expect(SETTINGS_TOP_TABS.map(t => t.key)).toEqual(["perfil", "audiovisuales", "juegos"]);
    expect(SETTINGS_TOP_TABS.map(t => t.label)).toEqual(["Perfil", "Audiovisuales", "Juegos"]);
  });
});

describe("SETTINGS_SECTIONS — per-section tabs and labels", () => {
  it("audiovisuales keeps Wishlist | Vista | Bloqueos subtabs + peliculas|series filters", () => {
    const s = SETTINGS_SECTIONS.audiovisuales;
    expect(getListTabs("audiovisuales").map(t => t.label)).toEqual(["Wishlist", "Vista", "Bloqueos"]);
    expect(s.mediaTypes.map(m => m.key)).toEqual(["peliculas", "series"]);
    expect(s.mediaTypes.map(m => m.apiBase)).toEqual(["/api/peliculas", "/api/series"]);
    expect(s.watchedLabel).toBe("Ya vistas");
  });

  it("juegos uses Wishlist | Ya jugados | Bloqueos + videojuegos apiBase", () => {
    const s = SETTINGS_SECTIONS.juegos;
    expect(getListTabs("juegos").map(t => t.label)).toEqual(["Wishlist", "Ya jugados", "Bloqueos"]);
    expect(s.mediaTypes).toEqual([{ key: "videojuegos", label: "🎮 Juegos", apiBase: "/api/videojuegos" }]);
    expect(s.watchedLabel).toBe("Ya jugados");
    expect(s.emptyCopy.watched).toBe("No tenés juegos marcados como ya jugados.");
  });

  it("perfil has no subtabs and no media types", () => {
    const s = SETTINGS_SECTIONS.perfil;
    expect(s.listTabs).toEqual([]);
    expect(s.mediaTypes).toEqual([]);
  });
});

describe("getSettingsSection", () => {
  it("resolves each section to its stable definition", () => {
    expect(getSettingsSection("perfil")).toBe(SETTINGS_SECTIONS.perfil);
    expect(getSettingsSection("audiovisuales")).toBe(SETTINGS_SECTIONS.audiovisuales);
    expect(getSettingsSection("juegos")).toBe(SETTINGS_SECTIONS.juegos);
  });
});

describe("deriveWatchedLabels — plural root → action labels", () => {
  it('"Ya vistas" derives the audiovisual labels', () => {
    expect(deriveWatchedLabels("Ya vistas")).toEqual({
      badge: "YA VISTA",
      markTitle: "Marcar como ya vista",
      noView: "No vista",
      noViewTitle: "Marcar como no vista",
      countWord: "vistas",
    });
  });

  it('"Ya jugados" derives the game labels', () => {
    expect(deriveWatchedLabels("Ya jugados")).toEqual({
      badge: "YA JUGADO",
      markTitle: "Marcar como ya jugado",
      noView: "No jugado",
      noViewTitle: "Marcar como no jugado",
      countWord: "jugados",
    });
  });
});

describe("resolveSettingsMediaType — section → media_type wiring", () => {
  it("audiovisuales follows the mediaFilter chips", () => {
    expect(resolveSettingsMediaType("audiovisuales", "peliculas")).toBe("peliculas");
    expect(resolveSettingsMediaType("audiovisuales", "series")).toBe("series");
  });

  it("juegos always resolves to videojuegos (single media type, no chips)", () => {
    expect(resolveSettingsMediaType("juegos", "peliculas")).toBe("videojuegos");
    expect(resolveSettingsMediaType("juegos", "series")).toBe("videojuegos");
  });

  it("perfil resolves the mediaFilter unchanged (no lists)", () => {
    expect(resolveSettingsMediaType("perfil", "peliculas")).toBe("peliculas");
  });
});