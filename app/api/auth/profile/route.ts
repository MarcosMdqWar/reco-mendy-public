// app/api/auth/profile/route.ts
// Perfil del usuario (RF-15).
// PATCH: actualizar nombre del usuario autenticado en PocketBase.

import PocketBase from 'pocketbase';
import { NextRequest } from 'next/server';

const PB_URL = process.env.NEXT_PUBLIC_POCKETBASE_URL ?? 'http://127.0.0.1:8090';

export async function PATCH(request: NextRequest) {
  const token = request.headers.get('Authorization')?.replace('Bearer ', '');
  if (!token) return Response.json({ error: 'No autorizado' }, { status: 401 });

  const pb = new PocketBase(PB_URL);
  pb.authStore.save(token, null);

  try {
    const auth = await pb.collection('users').authRefresh();
    const { name } = await request.json();

    if (!name || typeof name !== 'string' || !name.trim()) {
      return Response.json({ error: 'Nombre inválido' }, { status: 400 });
    }
    if (name.trim().length > 60) {
      return Response.json({ error: 'El nombre no puede superar 60 caracteres' }, { status: 400 });
    }

    const updated = await pb.collection('users').update(auth.record.id, {
      name: name.trim(),
    });

    return Response.json({ id: updated.id, name: updated.name });
  } catch (e) {
    console.error('Error actualizando perfil:', e);
    return Response.json({ error: 'Error al actualizar' }, { status: 500 });
  }
}
