// lib/api-auth.js
// Shared server-side auth helpers for API routes that gate on a PocketBase session.
// Reads the token from the NextRequest cookie or the Authorization header, validates
// it with authRefresh, and exposes the user's role so routes can enforce plan access.
import PocketBase from 'pocketbase';

const PB_URL = process.env.NEXT_PUBLIC_POCKETBASE_URL ?? 'http://127.0.0.1:8090';

// Reads the PocketBase token from the request cookie or the Authorization header.
export function readToken(request) {
  const cookieToken = request.cookies?.get?.('pb_token')?.value;
  if (cookieToken) return cookieToken;

  const authHeader = request.headers.get('authorization') ?? '';
  if (authHeader.startsWith('Bearer ')) return authHeader.slice(7);

  // Fallback for a plain Request without a cookies accessor.
  const cookieHeader = request.headers.get('cookie') ?? '';
  const match = cookieHeader.match(/(?:^|;\s*)pb_token=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

// Returns { id, role } for a valid session, or null when missing/invalid.
export async function getAuthUser(request) {
  const token = readToken(request);
  if (!token) return null;
  try {
    const pb = new PocketBase(PB_URL);
    pb.authStore.save(token, null);
    const { record } = await pb.collection('users').authRefresh();
    return { id: record.id, role: record.role ?? 'free' };
  } catch {
    return null;
  }
}

// The LLM explanation feature is available from the Mid plan upwards.
export function hasExplanation(role) {
  return role === 'mid' || role === 'pro';
}

// The semantic "plot" slot (embeddings) is available from the Mid plan upwards.
export function hasPlot(role) {
  return role === 'mid' || role === 'pro';
}
