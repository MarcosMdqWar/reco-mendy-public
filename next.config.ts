import type { NextConfig } from "next";
import os from "node:os";

const baseUrl = process.env.NEXT_PUBLIC_BASE_URL ?? "";
// Extrae el host (sin protocolo ni puerto) para allowedDevOrigins.
// Ej: http://192.0.2.10:3000 -> "192.0.2.10"
// Ej: https://example.loca.lt -> "example.loca.lt"
const devOrigin = baseUrl.replace(/^https?:\/\//, "").split(":")[0];

const allowedDevOrigins: string[] = [];
if (devOrigin) allowedDevOrigins.push(devOrigin);
// Permite cualquier túnel de localtunnel (*.loca.lt) sin hardcodear la URL
// generada (cambia en cada arranque). Next acepta wildcard de un solo nivel
// aquí; la opción está tipada string[] y NO admite RegExp.
allowedDevOrigins.push("*.loca.lt");
allowedDevOrigins.push("*.ngrok-free.dev");
allowedDevOrigins.push("*.ngrok-free.app");
// IPs locales de la máquina en este momento: el acceso por LAN sigue
// funcionando aunque la IP cambie (cambia según la red) sin tocar .env.local.
for (const iface of Object.values(os.networkInterfaces()).flat()) {
  if (iface && iface.family === "IPv4" && !iface.internal) {
    allowedDevOrigins.push(iface.address);
  }
}

// URL interna de PocketBase para el proxy del mismo origen (/pb/*).
// El navegador nunca habla directo con PocketBase: así funciona igual en
// localhost, en la LAN y detrás de un túnel (ngrok/localhost), sin mixed
// content ni depender de una IP privada.
const pbUrl =
  process.env.PB_URL ??
  process.env.NEXT_PUBLIC_POCKETBASE_URL ??
  "http://127.0.0.1:8090";

const nextConfig: NextConfig = {
  // better-sqlite3 es un módulo nativo (.node) que solo corre en Node —
  // nunca bundlearlo. sqlite-vec se resuelve por filesystem (lib/vector-store.ts),
  // no como request de módulo, así que no necesita estar en esta lista.
  serverExternalPackages: ["better-sqlite3"],
  allowedDevOrigins,
  async rewrites() {
    return [
      { source: "/pb/:path*", destination: `${pbUrl}/:path*` },
    ];
  },
};

export default nextConfig;
