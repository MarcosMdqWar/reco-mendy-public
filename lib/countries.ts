// lib/countries.ts
// Preferencia de país para la disponibilidad de plataformas ("Dónde ver").
// Se guarda SOLO en localStorage (client-side). PocketBase no participa.

export type Country = { code: string; name: string };

// AR primero, después alfabético por nombre en español.
export const COUNTRY_LIST: Country[] = [
  { code: "AR", name: "Argentina" },
  { code: "DE", name: "Alemania" },
  { code: "AU", name: "Australia" },
  { code: "AT", name: "Austria" },
  { code: "BE", name: "Bélgica" },
  { code: "BO", name: "Bolivia" },
  { code: "BR", name: "Brasil" },
  { code: "CA", name: "Canadá" },
  { code: "CL", name: "Chile" },
  { code: "CO", name: "Colombia" },
  { code: "KR", name: "Corea del Sur" },
  { code: "CR", name: "Costa Rica" },
  { code: "CU", name: "Cuba" },
  { code: "DK", name: "Dinamarca" },
  { code: "EC", name: "Ecuador" },
  { code: "SV", name: "El Salvador" },
  { code: "ES", name: "España" },
  { code: "US", name: "Estados Unidos" },
  { code: "FI", name: "Finlandia" },
  { code: "FR", name: "Francia" },
  { code: "GR", name: "Grecia" },
  { code: "GT", name: "Guatemala" },
  { code: "HN", name: "Honduras" },
  { code: "IN", name: "India" },
  { code: "IE", name: "Irlanda" },
  { code: "IT", name: "Italia" },
  { code: "JP", name: "Japón" },
  { code: "MX", name: "México" },
  { code: "NI", name: "Nicaragua" },
  { code: "NO", name: "Noruega" },
  { code: "NZ", name: "Nueva Zelanda" },
  { code: "NL", name: "Países Bajos" },
  { code: "PA", name: "Panamá" },
  { code: "PY", name: "Paraguay" },
  { code: "PE", name: "Perú" },
  { code: "PL", name: "Polonia" },
  { code: "PT", name: "Portugal" },
  { code: "PR", name: "Puerto Rico" },
  { code: "GB", name: "Reino Unido" },
  { code: "DO", name: "República Dominicana" },
  { code: "ZA", name: "Sudáfrica" },
  { code: "SE", name: "Suecia" },
  { code: "CH", name: "Suiza" },
  { code: "TR", name: "Turquía" },
  { code: "UY", name: "Uruguay" },
  { code: "VE", name: "Venezuela" },
];

const STORAGE_KEY = "reco-mendy-country";

export function getDefaultCountry(): string {
  return "AR";
}

export function getCountry(): string {
  try {
    if (typeof window === "undefined") return getDefaultCountry();
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (!stored) return getDefaultCountry();
    const code = stored.trim().toUpperCase();
    return COUNTRY_LIST.some(c => c.code === code) ? code : getDefaultCountry();
  } catch {
    return getDefaultCountry();
  }
}

export function setCountry(code: string): void {
  const normalized = code.trim().toUpperCase();
  if (!COUNTRY_LIST.some(c => c.code === normalized)) return;
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_KEY, normalized);
    }
  } catch {
    // localStorage puede estar bloqueado (modo privado) — ignorar
  }
}

export function getCountryInfo(code: string): { code: string; name: string } {
  const found = COUNTRY_LIST.find(c => c.code === code.toUpperCase());
  return found ? { code: found.code, name: found.name } : { code, name: code };
}

export function flagEmoji(code: string): string {
  try {
    const upper = code.trim().toUpperCase();
    if (upper.length !== 2) return "";
    let out = "";
    for (const c of upper) {
      out += String.fromCodePoint(0x1f1e6 + (c.charCodeAt(0) - 65));
    }
    return out;
  } catch {
    return "";
  }
}