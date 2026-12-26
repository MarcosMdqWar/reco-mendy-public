// lib/useUsage.ts
// Límite diario de uso por plan (RF-17).
// Hook cliente para verificar límites antes de pedir recomendaciones.
// Devuelve checkUsage() que el page.tsx llama antes de getRecommendations().

import { getPb } from '@/lib/pocketbase';

export interface UsageResult {
  allowed:   boolean;
  count:     number;
  limit:     number | null;  // null = ilimitado (Pro)
  remaining: number | null;
  role:      string;
  features:  { plot: boolean; explanation: boolean };
  error?:    string;
}

export async function checkUsage(): Promise<UsageResult> {
  const pb    = getPb();
  const token = pb.authStore.token;

  if (!token) {
    return {
      allowed:  false,
      count:    0,
      limit:    0,
      remaining: 0,
      role:     'free',
      features: { plot: false, explanation: false },
      error:    'No estás autenticado.',
    };
  }

  try {
    const res  = await fetch('/api/auth/usage', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    return data as UsageResult;
  } catch {
    return {
      allowed:  false,
      count:    0,
      limit:    0,
      remaining: 0,
      role:     'free',
      features: { plot: false, explanation: false },
      error:    'Error al verificar límites.',
    };
  }
}

// Badge visual del plan
export function roleBadge(role: string): { label: string; color: string } {
  const map: Record<string, { label: string; color: string }> = {
    free: { label: 'Free',         color: '#4a5068' },
    mid:  { label: 'Mid',          color: '#5aa8e0' },
    pro:  { label: 'Pro',          color: '#f7e3ba' },
  };
  return map[role] ?? map.free;
}
