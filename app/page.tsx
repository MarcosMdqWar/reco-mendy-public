// app/page.tsx — Server Component
// Lee la cookie pb_token y pasa el usuario al cliente, eliminando el flash de carga

import { cookies } from "next/headers";
import PocketBase from "pocketbase";
import HomeClient from "./HomeClient";
import type { AppUser } from "@/lib/pocketbase";

export default async function HomePage() {
  const cookieStore = await cookies();
  const token = cookieStore.get("pb_token")?.value;

  let initialUser: AppUser | null = null;

  if (token) {
    try {
      const pb = new PocketBase(
        process.env.NEXT_PUBLIC_POCKETBASE_URL ?? "http://127.0.0.1:8090"
      );
      pb.authStore.save(token, null);
      const auth = await pb.collection("users").authRefresh();
      const record = auth.record;

      initialUser = {
        id: record.id,
        email: record.email,
        name: record.name || undefined,
        avatar: record.avatar || undefined,
        role: (record.role as AppUser["role"]) ?? "free",
        created: record.created,
      };
    } catch {
      // Token inválido, expirado, o PocketBase caído
      // El usuario se muestra como no logueado — inicia sesión de nuevo
      initialUser = null;
    }
  }

  return <HomeClient initialUser={initialUser} />;
}
