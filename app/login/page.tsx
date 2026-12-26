// app/login/page.tsx
"use client";

import React, { useState, useRef, useEffect, Suspense } from "react";
import Tilt from 'react-parallax-tilt';
import { useRouter, useSearchParams } from "next/navigation";
import Image from "next/image";
import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
import { login, register } from "@/lib/pocketbase";
import styles from "./page.module.css";

type Mode = "login" | "register";

function LoginContent() {
  const router = useRouter();
  const params = useSearchParams();
  const redirect = params.get("redirect") ?? "/";

  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const turnstileRef = useRef<TurnstileInstance | undefined>(undefined);
  
  // Resetear captcha cuando cambia el modo
  useEffect(() => {
    setCaptchaToken(null);
    setError(null);
    turnstileRef.current?.reset();
  }, [mode]);

  const verifyCaptcha = async (token: string): Promise<boolean> => {
    try {
      const res = await fetch("/api/auth/verify-captcha", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const contentType = res.headers.get("content-type") ?? "";
      if (!contentType.includes("application/json")) return false;
      const data = await res.json();
      return data.success === true;
    } catch { return false; }
  };

  const handleSubmit = async (e?: React.SyntheticEvent) => {
    e?.preventDefault();
    setError(null);
    setSuccess(null);

    // Validaciones
    if (!email.trim() || !password.trim()) { setError("Completá todos los campos."); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setError("Email inválido."); return; }
    if (password.length < 8) { setError("La contraseña debe tener al menos 8 caracteres."); return; }
    if (!captchaToken) { setError("Completá el captcha."); return; }

    setLoading(true);
    try {
      const captchaOk = await verifyCaptcha(captchaToken);
      if (!captchaOk) {
        setError("Captcha inválido. Intentá de nuevo.");
        turnstileRef.current?.reset();
        return;
      }

      if (mode === "login") {
        await login(email, password);
        setSuccess("¡Bienvenido!");
        setTimeout(() => router.push(redirect), 600);
      } else {
        await register(email, password);
        setSuccess("¡Cuenta creada! Iniciando sesión...");
        setTimeout(() => router.push(redirect), 800);
      }
    } catch (err) {
      // PocketBase lanza ClientResponseError: el detalle viene en response.message.
      const pbErr = err as { response?: { message?: string }; message?: string };
      const msg = pbErr?.response?.message ?? pbErr?.message ?? "Error al autenticar.";
      if (msg.toLowerCase().includes("invalid") || msg.toLowerCase().includes("credentials")) {
        setError("Email o contraseña incorrectos.");
      } else if (msg.toLowerCase().includes("exist")) {
        setError("El email ya está registrado. Iniciá sesión.");
      } else {
        setError(msg);
      }
      turnstileRef.current?.reset();
      setCaptchaToken(null);
    } finally {
      setLoading(false);
    }
  };

  // ── JSX ───────────────────────────────────────────────────────────
  return (
    <div className={styles.root}>

      {/* Botón volver */}
      <button className={`btn-nav ${styles.backBtn}`}
        onClick={() => router.push('/')}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M19 12H5m7 7-7-7 7-7" />
        </svg>
        <span>INICIO</span>
      </button>

      {/* ── Card principal ── */}
      <div className={styles.card}>
        <div className={styles.logoWrap}>
          <Tilt
            perspective={30}
            glareEnable={false}
            glareMaxOpacity={0.10}
            glareColor="#ffffff"
            scale={1}
            tiltMaxAngleX={10}
            tiltMaxAngleY={10}
          >
            <Image
              className={`logo-img ${styles.logo}`}
              src="/Reco-mendy.png"
              alt="Logo"
              width={100}
              height={100}
              priority
            />
          </Tilt></div>
        {/* Toggle login / registro */}
        <div className={styles.toggle}>
          {(["login", "register"] as Mode[]).map((m) => (
            <button key={m} onClick={() => setMode(m)}
              className={mode === m ? `${styles.toggleBtn} ${styles.toggleBtnActive}` : styles.toggleBtn}>
              {m === "login" ? "Iniciar sesión" : "Registrarse"}
            </button>
          ))}
        </div>

        {/* Campos */}
        <div className={styles.fields}>
          <div>
            <label className={styles.label}>
              Email
            </label>
            <input
              type="email" value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="tu@email.com" autoComplete="email"
              className={styles.input}
            />
          </div>

          <div>
            <label className={styles.label}>
              Contraseña
            </label>
            <input
              type="password" value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="mínimo 8 caracteres"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              className={styles.input}
              onKeyDown={e => { if (e.key === "Enter") handleSubmit(e); }}
            />
          </div>

          {/* Cloudflare Turnstile (RF-2, RNF-7). Con la test key de desarrollo el
              widget muestra "Solo para pruebas"; desaparece con las keys reales. */}
          <div className={styles.captchaWrap}>
            <Turnstile
              ref={turnstileRef}
              siteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "1x00000000000000000000AA"}
              onSuccess={token => setCaptchaToken(token)}
              onExpire={() => setCaptchaToken(null)}
              onError={() => { setCaptchaToken(null); setError("Error en el captcha."); }}
              options={{ theme: "dark", language: "es" }}
            />
          </div>

          {/* Error */}
          {error && (
            <p className={styles.errorMsg}>{error}</p>
          )}

          {/* Éxito */}
          {success && (
            <p className={styles.successMsg}>{success}</p>
          )}

          {/* Botón submit con hover */}
          <button
            onClick={handleSubmit}
            disabled={loading || !captchaToken}
            className={styles.submitBtn}
          >
            {loading ? "Procesando..." : mode === "login" ? "Entrar" : "Crear cuenta"}
          </button>

          {/* Divisor */}
          <div className={styles.divider}>
            <div className={styles.dividerLine} />
            <span className={styles.dividerPlus}>+</span>
            <div className={styles.dividerLine} />
          </div>

          {/* Botón suscripción — placeholder para implementar en el futuro */}
          <button
            // disabled
            className={styles.subBtn}
          >
            {/* Íconos de tier */}
            <span className={styles.tierIcons}>
              <span className={styles.tierFree}>FREE</span>
              <span className={styles.tierArrow}>➤</span>
              <span className={styles.tierMid}>MID</span>
              <span className={styles.tierPro}>PRO</span>
            </span>
            Suscribirme — Próximamente
          </button>
        </div>

        {/* Footer */}
        <p className={styles.footer}>
          Tus datos se guardan localmente en PocketBase.
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={
      <div className={styles.loading}>
        Cargando...
      </div>
    }>
      <LoginContent />
    </Suspense>
  );
}
