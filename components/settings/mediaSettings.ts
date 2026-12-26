// components/settings/mediaSettings.ts
// Configuración de la sección de ajustes: pestañas de primer y segundo nivel,
// tipos de medio con su apiBase y etiquetas "vista/jugado" ("Ya vistas" | "Ya jugados").
// Módulo puro (sin hooks ni JSX) importable desde la página, las listas y los tests.

export type SettingsSection = "perfil" | "audiovisuales" | "juegos";
export type SettingsListTab = "wishlist" | "blocklist" | "watched";
export type SettingsMediaType = "peliculas" | "series" | "videojuegos";

export interface SettingsTabDef {
  key: SettingsListTab;
  label: string;
}

export interface SettingsMediaTypeDef {
  key: SettingsMediaType;
  label: string;   // filter chip label, e.g. "🎬 Películas"
  apiBase: string; // detail API base for this media type
}

export interface SettingsSectionDef {
  key: SettingsSection;
  label: string; // top-level tab label
  listTabs: SettingsTabDef[];
  mediaTypes: SettingsMediaTypeDef[];
  watchedLabel: string; // PLURAL root: "Ya vistas" | "Ya jugados"
  emptyCopy: Record<SettingsListTab, string>;
}

export const SETTINGS_SECTIONS: Record<SettingsSection, SettingsSectionDef> = {
  perfil: {
    key: "perfil",
    label: "Perfil",
    listTabs: [],
    mediaTypes: [],
    watchedLabel: "",
    emptyCopy: { wishlist: "", blocklist: "", watched: "" },
  },
  audiovisuales: {
    key: "audiovisuales",
    label: "Audiovisuales",
    listTabs: [
      { key: "wishlist", label: "Wishlist" },
      { key: "watched", label: "Vista" },
      { key: "blocklist", label: "Bloqueos" },
    ],
    mediaTypes: [
      { key: "peliculas", label: "🎬 Películas", apiBase: "/api/peliculas" },
      { key: "series", label: "📺 Series", apiBase: "/api/series" },
    ],
    watchedLabel: "Ya vistas",
    emptyCopy: {
      wishlist: "No tenés películas guardadas en wishlist todavía.",
      blocklist: "No tenés películas bloqueadas.",
      watched: "No tenés películas marcadas como ya vistas.",
    },
  },
  juegos: {
    key: "juegos",
    label: "Juegos",
    listTabs: [
      { key: "wishlist", label: "Wishlist" },
      { key: "watched", label: "Ya jugados" },
      { key: "blocklist", label: "Bloqueos" },
    ],
    mediaTypes: [
      { key: "videojuegos", label: "🎮 Juegos", apiBase: "/api/videojuegos" },
    ],
    watchedLabel: "Ya jugados",
    emptyCopy: {
      wishlist: "No tenés juegos guardados en wishlist todavía.",
      blocklist: "No tenés juegos bloqueados.",
      watched: "No tenés juegos marcados como ya jugados.",
    },
  },
};

// Top-level navigation: Perfil | Audiovisuales | Juegos (order matters).
export const SETTINGS_TOP_TABS: { key: SettingsSection; label: string }[] = (
  ["perfil", "audiovisuales", "juegos"] as SettingsSection[]
).map((k) => ({ key: k, label: SETTINGS_SECTIONS[k].label }));

export function getSettingsSection(section: SettingsSection): SettingsSectionDef {
  return SETTINGS_SECTIONS[section];
}

export function getListTabs(section: SettingsSection): SettingsTabDef[] {
  return SETTINGS_SECTIONS[section].listTabs;
}

// The media_type each section's lists operate on (wiring): audiovisuales
// follows the mediaFilter chips (peliculas|series); juegos always targets
// "videojuegos" — its single media type, so it has no filter chips.
export function resolveSettingsMediaType(
  section: SettingsSection,
  mediaFilter: SettingsMediaType
): SettingsMediaType {
  return section === "juegos" ? "videojuegos" : mediaFilter;
}

// Action labels derived from the PLURAL watched root used by the settings
// lists ("Ya vistas" | "Ya jugados"):
//   "Ya vistas"  → badge "YA VISTA",  markTitle "Marcar como ya vista",
//                  noView "No vista", noViewTitle "Marcar como no vista",
//                  countWord "vistas"
//   "Ya jugados" → badge "YA JUGADO", markTitle "Marcar como ya jugado",
//                  noView "No jugado", noViewTitle "Marcar como no jugado",
//                  countWord "jugados"
export function deriveWatchedLabels(watchedLabel: string): {
  badge: string;       // "YA VISTA" | "YA JUGADO"
  markTitle: string;   // "Marcar como ya vista" | "Marcar como ya jugado"
  noView: string;      // "No vista" | "No jugado"
  noViewTitle: string; // "Marcar como no vista" | "Marcar como no jugado"
  countWord: string;   // "vistas" | "jugados"
} {
  const short = watchedLabel.replace(/^Ya\s+/, ""); // "vistas" | "jugados"
  const singular = short.replace(/s$/, "");         // "vista" | "jugado"
  return {
    badge: `YA ${singular.toUpperCase()}`,
    markTitle: `Marcar como ya ${singular}`,
    noView: `No ${singular}`,
    noViewTitle: `Marcar como no ${singular}`,
    countWord: short,
  };
}