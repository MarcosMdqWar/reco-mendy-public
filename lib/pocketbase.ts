// lib/pocketbase.ts
// Autenticación y acceso a datos (RF-1, RF-2, RF-15).
// Singleton de PocketBase — una sola instancia en toda la app.
// En el servidor (middleware/proxy, API routes) se crea una instancia nueva por request.
// En el cliente la instancia persiste en módulo y guarda el auth en localStorage.

import PocketBase from 'pocketbase';

// ── Tipos ────────────────────────────────────────────────────────
export type UserRole = 'free' | 'mid' | 'pro';

export interface AppUser {
  id: string;
  email: string;
  name?: string;    // campo "name" de la colección users de PocketBase
  avatar?: string;  // nombre del archivo de avatar (no la URL completa)
  role: UserRole;
  created: string;
}

// ── Base URL de PocketBase ───────────────────────────────────────
// En el navegador se usa el MISMO ORIGEN bajo /pb: Next hace proxy hacia
// PocketBase (ver rewrites en next.config.ts). Así funciona igual en
// localhost, en la LAN y detrás de un túnel, sin mixed content ni depender
// de una IP privada. En el servidor se usa la URL interna directa.
const PB_INTERNAL_URL =
  process.env.PB_URL ??
  process.env.NEXT_PUBLIC_POCKETBASE_URL ??
  'http://127.0.0.1:8090';

const PB_PROXY_PATH = '/pb';

export function getPbBaseUrl(): string {
  if (typeof window !== 'undefined') {
    return `${window.location.origin}${PB_PROXY_PATH}`;
  }
  return PB_INTERNAL_URL;
}

// ── Singleton client-side ────────────────────────────────────────
let _pb: PocketBase | null = null;

export function getPb(): PocketBase {
  if (typeof window === 'undefined') {
    // Server-side: instancia fresca sin localStorage (stateless)
    return new PocketBase(getPbBaseUrl());
  }
  if (!_pb) {
    _pb = new PocketBase(getPbBaseUrl());
  }
  return _pb;
}

// ── URL del avatar ────────────────────────────────────────────────
// PocketBase sirve archivos en /api/files/{collectionName}/{recordId}/{filename}
// Se devuelve una ruta relativa al mismo origen (/pb/...) a propósito: el
// navegador la resuelve contra el host actual y Next la reescribe a PocketBase.
// Nunca usar getPbBaseUrl() acá: en SSR da 127.0.0.1:8090 y en el cliente da
// origin+/pb, y el <img> cambia de src entre server y cliente (hydration
// mismatch).
export function getAvatarUrl(user: AppUser, thumb = '64x64'): string | null {
  if (!user.avatar) return null;
  return `${PB_PROXY_PATH}/api/files/users/${user.id}/${user.avatar}?thumb=${thumb}`;
}

// ── Helpers de auth ──────────────────────────────────────────────
export function isLoggedIn(): boolean {
  try { return getPb().authStore.isValid; }
  catch { return false; }
}

export function getUser(): AppUser | null {
  try {
    const pb = getPb();
    if (!pb.authStore.isValid || !pb.authStore.model) return null;
    const m = pb.authStore.model;
    return {
      id:      m.id,
      email:   m.email,
      name:    m.name    || undefined,
      avatar:  m.avatar  || undefined,
      role:    (m.role   as UserRole) ?? 'free',
      created: m.created,
    };
  } catch { return null; }
}

export function getUserRole(): UserRole {
  return getUser()?.role ?? 'free';
}

// Guarda el token en cookie para que el middleware pueda leerlo
export function syncAuthCookie(token: string | null) {
  if (typeof document === 'undefined') return;
  if (token) {
    document.cookie = `pb_token=${token}; path=/; max-age=${60 * 60 * 24 * 7}; SameSite=Lax`;
  } else {
    document.cookie = 'pb_token=; path=/; max-age=0';
  }
}

// ── Login / Register ─────────────────────────────────────────────
export async function login(email: string, password: string): Promise<AppUser> {
  const pb   = getPb();
  const auth = await pb.collection('users').authWithPassword(email, password);
  syncAuthCookie(pb.authStore.token);
  return {
    id:      auth.record.id,
    email:   auth.record.email,
    name:    auth.record.name    || undefined,
    avatar:  auth.record.avatar  || undefined,
    role:    (auth.record.role   as UserRole) ?? 'free',
    created: auth.record.created,
  };
}

export async function register(email: string, password: string, name?: string): Promise<AppUser> {
  const pb = getPb();
  await pb.collection('users').create({
    email,
    password,
    passwordConfirm: password,
    name:            name ?? '',
    role:            'free',  // rol por defecto al registrarse
    emailVisibility: true,
  });
  return login(email, password);
}

export function logout() {
  getPb().authStore.clear();
  syncAuthCookie(null);
}

// ── Software Catalog Types ────────────────────────────────────────

export interface SoftwareEntry {
  id: string;
  name: string;
  description: string;
  category: string;
  platforms: string[];       // ["windows", "mac", "linux", "web"]
  license: string;           // "free" | "freemium" | "paid" | "oss"
  source_url: string;
  image_url?: string;
  github_url?: string;
  github_stars?: number;
  github_topics?: string[];
  github_last_commit?: string;
  created: string;
  updated: string;
}

// ── Software Collection Accessors ─────────────────────────────────

export async function listSoftwareEntries(
  page = 1,
  perPage = 50,
): Promise<{ items: SoftwareEntry[]; total: number }> {
  const pb = getPb();
  const result = await pb.collection('software').getList(page, perPage, {
    sort: '-created',
  });
  return {
    items: result.items as unknown as SoftwareEntry[],
    total: result.totalItems,
  };
}

export async function getSoftwareEntry(
  id: string,
): Promise<SoftwareEntry | null> {
  try {
    const pb = getPb();
    return (await pb.collection('software').getOne(id)) as unknown as SoftwareEntry;
  } catch {
    return null;
  }
}

export async function upsertSoftwareEntry(
  data: Partial<SoftwareEntry> & { id?: string },
): Promise<SoftwareEntry> {
  const pb = getPb();
  if (data.id) {
    return (await pb.collection('software').update(data.id, data)) as unknown as SoftwareEntry;
  }
  return (await pb.collection('software').create(data)) as unknown as SoftwareEntry;
}

export async function deleteSoftwareEntry(id: string): Promise<boolean> {
  try {
    const pb = getPb();
    await pb.collection('software').delete(id);
    return true;
  } catch {
    return false;
  }
}