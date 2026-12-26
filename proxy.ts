// Protege rutas de API que requieren autenticación (RNF-7).
// Next.js 16+ convención: proxy.ts en lugar de middleware.ts.
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// Únicas rutas de API que SÍ requieren token
const PROTECTED_API = ['/api/auth/usage'];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (PROTECTED_API.some(p => pathname.startsWith(p))) {
    const token = request.cookies.get('pb_token')?.value;
    if (!token) {
      return Response.json({ error: 'No autorizado' }, { status: 401 });
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};