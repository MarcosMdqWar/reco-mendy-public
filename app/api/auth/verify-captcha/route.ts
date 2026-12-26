// app/api/auth/verify-captcha/route.ts
// Verificación de captcha en el servidor (RF-2, RNF-7).
// Verifica el token de Cloudflare Turnstile en el servidor.
// El cliente nunca ve el TURNSTILE_SECRET_KEY.

export async function POST(request: Request) {
  try {
    const { token } = await request.json();
    if (!token) {
      return Response.json({ success: false, error: 'Token faltante' }, { status: 400 });
    }

    const secret = process.env.TURNSTILE_SECRET_KEY;
    if (!secret) {
      console.error('TURNSTILE_SECRET_KEY no configurado');
      return Response.json({ success: false, error: 'Configuración de captcha incompleta' }, { status: 500 });
    }

    const formData = new FormData();
    formData.append('secret', secret);
    formData.append('response', token);
    // IP del cliente (opcional pero recomendado por Cloudflare)
    const ip = request.headers.get('CF-Connecting-IP') ??
               request.headers.get('X-Forwarded-For') ?? '';
    if (ip) formData.append('remoteip', ip);

    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: formData,
    });
    const data = await res.json();

    if (!data.success) {
      return Response.json({ success: false, error: 'Captcha inválido' }, { status: 422 });
    }

    return Response.json({ success: true });
  } catch (err) {
    console.error('Error verificando captcha:', err);
    return Response.json({ success: false, error: 'Error interno' }, { status: 500 });
  }
}
