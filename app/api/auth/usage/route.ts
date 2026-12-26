// app/api/auth/usage/route.ts
// Límite diario de uso por plan (RF-17).
// Endpoint que verifica límites y registra uso.
// Lo llaman los routes de recomendacion ANTES de procesar.

import PocketBase from 'pocketbase';

const LIMITS: Record<string, number> = {
  free: 7,
  mid:  20,
  pro:  Infinity,
};

// Funciones disponibles por rol
const ROLE_FEATURES = {
  free: { plot: false, explanation: false },
  mid:  { plot: true,  explanation: true  },
  pro:  { plot: true,  explanation: true  },
};

export async function POST(request: Request) {
  try {
    const pb    = new PocketBase(process.env.NEXT_PUBLIC_POCKETBASE_URL ?? 'http://127.0.0.1:8090');
    const token = request.headers.get('Authorization')?.replace('Bearer ', '');
    if (!token) return Response.json({ error: 'No autorizado' }, { status: 401 });

    // Autenticar con el token del cliente
    pb.authStore.save(token, null);
    const user = await pb.collection('users').authRefresh();
    const record = user.record;

    const role       = (record.role as string) ?? 'free';
    const limit      = LIMITS[role] ?? LIMITS.free;
    const features   = ROLE_FEATURES[role as keyof typeof ROLE_FEATURES] ?? ROLE_FEATURES.free;

    // Resetear contador si es un día nuevo
    const lastReset = record.last_reset ? new Date(record.last_reset) : null;
    const today     = new Date();
    const isNewDay  = !lastReset ||
      lastReset.toDateString() !== today.toDateString();

    let count = isNewDay ? 0 : (record.daily_count ?? 0);

    // Verificar límite (Pro tiene Infinity)
    if (count >= limit) {
      return Response.json({
        allowed:   false,
        count,
        limit:     limit === Infinity ? null : limit,
        remaining: 0,
        role,
        features,
        error:     `Límite diario alcanzado (${limit} recomendaciones). Volvé mañana o cambiá de plan.`,
      }, { status: 429 });
    }

    // Incrementar contador
    count += 1;
    await pb.collection('users').update(record.id, {
      daily_count: count,
      last_reset:  isNewDay ? today.toISOString() : record.last_reset,
    });

    return Response.json({
      allowed:   true,
      count,
      limit:     limit === Infinity ? null : limit,
      remaining: limit === Infinity ? null : limit - count,
      role,
      features,
    });

  } catch (err) {
    console.error('Error en usage check:', err);
    return Response.json({ error: 'Error al verificar límites' }, { status: 500 });
  }
}
