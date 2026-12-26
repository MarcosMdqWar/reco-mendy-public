
"use client";

import { useState } from 'react';
import { useRouter } from "next/navigation";
import React from 'react';
import { DiaTextReveal } from "@/components/ui/dia-text-reveal"
import Sparkle from 'react-sparkle';
import { getUser, getAvatarUrl, type AppUser } from "@/lib/pocketbase";
import { cn } from "@/lib/utils";
import styles from "./page.module.css";

const MAX_PROMPT_LENGTH = 500; // mismo límite que el backend
export default function SoftwarePage() {
  const [BtnHover, setBtnHover] = React.useState(false);
  const router = useRouter();
  const [prompt, setPrompt] = useState('');
  const [response, setResponse] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [user, setUser] = React.useState<AppUser | null>(null);
  const [model, setModel] = useState('phi3'); // 'phi3' | 'qwen'

  const userTier = user?.role?.toLowerCase() || 'free';

  const tierTheme = {
    pro: { main: "#ff4d85", glow: "#ff4d8555", text: "PRO" },
    mid: { main: "#60a5fa", glow: "#60a5fa55", text: "MID" },
    free: { main: "#6a7090", glow: "#6a709033", text: "FREE" },
  }[userTier] ?? { main: "#6a7090", glow: "#6a709033", text: "FREE" };

  const avatarUrl = user ? getAvatarUrl(user, '64x64') : null;

  React.useEffect(() => {
    setUser(getUser());
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmed = prompt.trim();
    if (!trimmed) {
      setError("Escriba algo antes de continuar.");
      return;
    }
    if (trimmed.length < 5) {
      setError("El mensaje es demasiado corto.");
      return;
    }

    setLoading(true);
    setResponse(""); // limpiar respuesta anterior

    try {
      const res = await fetch('/api/software/explicacion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: trimmed, model }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Error ${res.status}`);
      }

      // Leer stream token a token → efecto de escritura progresiva
      const reader = res.body?.getReader();
      if (!reader) throw new Error("No stream disponible");
      const decoder = new TextDecoder();
      let accumulated = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        accumulated += decoder.decode(value, { stream: true });
        setResponse(accumulated);
      }

    } catch (err) {
      console.error(err);
      setError(err instanceof Error ? err.message : "Error al obtener recomendación.");
    } finally {
      setLoading(false);
    }
  };

  // Renderizado simple de markdown: **negritas** → <strong>
  function renderMarkdown(text: string): string {
    return text.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  }

  const charsLeft = MAX_PROMPT_LENGTH - prompt.length;

  return (
    <div>
      <p className={styles.headerTitle}>
        Recomendador de {" "}
        <span className={styles.headerAccent}>Software</span>
      </p>

      {user && (
        <div
          className={styles.userPill}
          style={{ "--tier-main": tierTheme.main, "--tier-glow": tierTheme.glow } as React.CSSProperties}
        >
          <div className={styles.avatar}>
            {avatarUrl ? (
              <img src={avatarUrl} alt="avatar" className={styles.avatarImg} />
            ) : (
              <div className={styles.avatarFallback}>
                {(user.name || user.email).charAt(0).toUpperCase()}
              </div>
            )}
          </div>
          <span className={styles.userName}>
            {user.name || user.email}
          </span>
          <span className={styles.roleBadge}>
            {tierTheme.text}
          </span>
        </div>
      )}

      <form onSubmit={handleSubmit} className={styles.form}>
        <h1 className={styles.formTitle}>
          <span className={styles.formTitleLine}>
            Describa su</span>

          <div className={styles.titleRevealWrap}>
            <DiaTextReveal
              className='h1'
              colors={["#976bff", "#5aa8e0", "#ff62ff"]}
              textColor="#ffffff"
              delay={0}
              repeat
              duration={1.5}
              fixedWidth={true}
              repeatDelay={3}
              text={["proyecto", "idea", "necesidad", "proyecto", "petición", "asunto"]}
            />
          </div>
        </h1>

        <textarea
          id="prompt"
          className={cn('textarea', styles.promptInput)}
          value={prompt}
          onChange={(e) => {
            // Limitar longitud en el cliente
            if (e.target.value.length <= MAX_PROMPT_LENGTH) {
              setPrompt(e.target.value);
              setError(null);
            }
          }}
          placeholder="Escriba aquí..."
          rows={5}
          cols={40}
        />
        {/* Contador de caracteres */}
        <span className={cn(styles.charCount, charsLeft < 80 && styles.charCountLow)}>
          {charsLeft}
        </span>
        {/* Mensaje de error de validación */}
        {error && (
          <p className={styles.error}>
            {error}
          </p>
        )}
        {/* Selector de modelo (solo PRO) */}
        {userTier === 'pro' && (
          <div className={styles.modelRow}>
            <span className={styles.modelLabel}>
              Modelo:
            </span>
            <button
              type="button"
              onClick={() => setModel('phi3')}
              className={cn(styles.modelBtn, model === 'phi3' && styles.modelBtnPhiActive)}
            >
              Phi-3
            </button>
            <button
              type="button"
              onClick={() => setModel('qwen')}
              className={cn(styles.modelBtn, model === 'qwen' && styles.modelBtnQwenActive)}
            >
              Qwen 2.5
            </button>
          </div>
        )}

        <button
          onMouseEnter={() => setBtnHover(true)}
          onMouseLeave={() => setBtnHover(false)}
          className={cn('btn-ia', styles.submitBtn)}
          type="submit"
          disabled={loading}
        >
          {/* Componente Sparkle */}
          <Sparkle
            color={BtnHover ? "#976bff" : "#000000"}
            count={BtnHover ? 40 : 10}
            minSize={7}
            maxSize={12}
            fadeOutSpeed={30}
            flicker={false}
          />
          {/*Envolvemos el texto en un span para que no sea tapado por los brillos */}
          <span className={styles.submitLabel}>
            {loading ? 'Generando...' : 'Obtener Recomendación'}
          </span>
        </button>
      </form>

      {response && (
        <div>
          <p className={styles.responseTitle}>Recomendación:</p>
          <div className={styles.responseBody}>
            <span
              className={loading ? styles.streamCursor : undefined}
              dangerouslySetInnerHTML={{ __html: renderMarkdown(response) }}
            />
          </div>
        </div>
      )}

      <button className={cn("btn-nav", styles.navBtn)}
        onClick={() => router.push('/')}
      >

        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M19 12H5m7 7-7-7 7-7" />
        </svg>
        <span>INICIO</span>
      </button>


    </div>
  );
};