"use client";
// Componente cliente de la home — recibe initialUser desde el Server Component

import * as React from 'react';
import { useState, useEffect } from 'react';
import { useRouter } from "next/navigation";
import Image from 'next/image';
import { Clapperboard } from "@/components/animate-ui/icons/clapperboard";
import { AnimateIcon } from "@/components/animate-ui/icons/icon";
import { CircuitBoard } from "@/components/animate-ui/icons/circuit-board";
import { AudioLines } from "@/components/animate-ui/icons/audio-lines";
import { Blocks } from "@/components/animate-ui/icons/blocks";
import { GalleryHorizontalEnd } from "@/components/animate-ui/icons/gallery-vertical-end"
import { Route } from "@/components/animate-ui/icons/route";
import Tilt from 'react-parallax-tilt';
import useSound from 'use-sound';
import HelpModal from "@/components/HelpModal";
import RouteLoading from "@/components/RouteLoading";
import { logout, getAvatarUrl, type AppUser } from "@/lib/pocketbase";
import { canAccess, effectiveMinRole } from "@/lib/category-access";
import { cn } from "@/lib/utils";
import styles from "./HomeClient.module.css";

// Badge de plan por minRole (MID+ / PRO+)
const ROLE_BADGE: Record<string, { bg: string; color: string; border: string; text: string }> = {
  mid: { bg: "#60a5fa20", color: "#60a5fa", border: "#60a5fa40", text: "MID+" },
  pro: { bg: "#f7e3ba20", color: "#f7e3ba", border: "#f7e3ba40", text: "PRO+" },
};

const cards = [
  {
    id: 1,
    title: "PELÍCULAS",
    description: "Algoritmos de ponderación · LLM+Emb.",
    route: "/peliculas",
    color: "#e05a5a",
    minRole: null, // disponible para todos los usuarios logueados
    icon: (color: string) => (
      <AnimateIcon animate>
        <Clapperboard size={48} color={color} filter={'drop-shadow(0px 0px 2px currentColor)'} />
      </AnimateIcon>
    ),
    available: true,
  },
  {
    id: 2,
    title: "SOFTWARE",
    description: "Arquitectura RAG · LLM+Emb.",
    route: "/software",
    color: "#5aa8e0",
    minRole: 'mid', // exclusivo para mid y pro
    icon: (color: string) => (
      <AnimateIcon animate>
        <CircuitBoard size={48} color={color} filter={'drop-shadow(0px 0px 3px currentColor)'} />
      </AnimateIcon>
    ),
    available: true,
  },
  {
    id: 3,
    title: "MÚSICA",
    description: "Algoritmos de ponderación · LLM+Emb.",
    route: "/musica",
    color: "#8ecba0",
    minRole: null, // la cinta `phase` la vuelve PRO-only (ver lib/category-access)
    phase: "EN FASE DE PRUEBAS", // cinta sobre la card, visible para todos
    icon: (color: string) => (
      <AnimateIcon animate>
        <AudioLines size={48} color={color} filter={'drop-shadow(0px 0px 3px currentColor)'} />
      </AnimateIcon>
    ),
    available: true,
  },
  {
    id: 4,
    title: "SERIES",
    description: "Algoritmos de ponderación · LLM+Emb.",
    route: "/series",
    color: "#c8a0e0",
    minRole: null,
    icon: (color: string) => (
      <AnimateIcon animate>
        <GalleryHorizontalEnd size={48} color={color} filter={'drop-shadow(0px 0px 3px currentColor)'} />
      </AnimateIcon>
    ),
    available: true,
  },
  {
    id: 5,
    title: "VIDEOJUEGOS",
    description: "Algoritmos de ponderación · LLM+Emb.",
    route: "/videojuegos",
    color: "#e0b7a0",
    minRole: null,
    icon: (color: string) => (
      <AnimateIcon animate>
        <Blocks size={48} color={color} filter={'drop-shadow(0px 0px 3px currentColor)'} />
      </AnimateIcon>
    ),
    available: true,
  },
  {
    id: 6,
    title: "GYM",
    description: "Algoritmo Rule-Based",
    route: "/gym",
    color: "#d9e0a0",
    minRole: 'pro', // exclusivo para pro (futuro LLM)
    phase: "EN FASE DE PRUEBAS", // cinta sobre la card, visible para todos
    icon: (color: string) => (
      <AnimateIcon animate>
        <Route size={48} color={color} filter={'drop-shadow(0px 0px 3px currentColor)'} />
      </AnimateIcon>
    ),
    available: true,
  },
];

export default function HomeClient({ initialUser }: { initialUser: AppUser | null }) {
  const [lockedCardId, setLockedCardId] = useState<number | null>(null); // card que flashea por acceso denegado
  const [navigatingTo, setNavigatingTo] = useState<{
    label: string;
    color: string;
    variant: "media" | "software" | "generic";
  } | null>(null);
  const router = useRouter();
  const [user, setUser] = React.useState<AppUser | null>(initialUser);

  // Tier del usuario: free si no está logueado o no tiene rol definido
  const userTier = user?.role?.toLowerCase() || 'free';

  // Tema visual por tier — usado en el badge de rol
  const tierTheme = {
    pro: { main: "#ff4d85", glow: "#ff4d8555", text: "PRO" },
    mid: { main: "#60a5fa", glow: "#60a5fa55", text: "MID" },
    free: { main: "#6a7090", glow: "#6a709033", text: "FREE" },
  }[userTier] ?? { main: "#6a7090", glow: "#6a709033", text: "FREE" };

  // Avatar URL completa desde PocketBase (null si no tiene avatar)
  const avatarUrl = user ? getAvatarUrl(user, '64x64') : null;

  const [playClick] = useSound('/sounds/click.mp3', {
    playbackRate: 1.075, volume: 0.5,
  });
  const [playHover] = useSound('/sounds/hover.mp3', {
    playbackRate: 1.2, volume: 0.3, interrupt: true,
  });
  const [playCredits] = useSound('/sounds/credits.mp3', {
    interrupt: true, playbackRate: 0.85, volume: 0.3,
  });

  // ── Desbloqueo de AudioContext en Chrome ─────────────────────────
  // Chrome bloquea cualquier audio hasta que el usuario hace un gesto válido
  // (click, touchstart). Los hover (mouseenter) NO cuentan como gesto.
  // Este effect escucha el primer pointerdown y desbloquea el AudioContext
  // antes de que Howler intente reproducir algo.
  useEffect(() => {
    const unlock = () => {
      try {
        const AudioCtor = window as Window & {
          AudioContext?: typeof AudioContext;
          webkitAudioContext?: typeof AudioContext;
        };
        const AudioCtx = AudioCtor.AudioContext || AudioCtor.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        if (ctx.state === 'suspended') {
          ctx.resume().then(() => {
            // cerrar después de desbloquear para no perder recursos
            setTimeout(() => ctx.close(), 100);
          });
        } else {
          ctx.close();
        }
      } catch { /* AudioContext no disponible */ }
    };
    document.addEventListener('pointerdown', unlock, { once: true });
    document.addEventListener('touchstart', unlock, { once: true });
    return () => {
      document.removeEventListener('pointerdown', unlock);
      document.removeEventListener('touchstart', unlock);
    };
  }, []);

  // La home usa el scrollbar del navegador por defecto (sin thin).
  // Se agrega la clase al body solo mientras esta página está montada.
  useEffect(() => {
    document.body.classList.add("home-default-scrollbar");
    return () => document.body.classList.remove("home-default-scrollbar");
  }, []);

  // Seguridad: si la navegación falla, no dejamos el overlay pegado.
  useEffect(() => {
    if (!navigatingTo) return;
    const t = setTimeout(() => setNavigatingTo(null), 60000);
    return () => clearTimeout(t);
  }, [navigatingTo]);

  // Verifica si el usuario puede acceder a una card. Las categorías en fase
  // de pruebas (cinta `phase`) son PRO-only; el resto usa su minRole.
  const canAccessCard = (card: typeof cards[0]): boolean =>
    canAccess(effectiveMinRole(card), user?.role ?? null);

  // Click en una card — con gate de rol (software mid, gym/música pro)
  const handleCardClick = (card: typeof cards[0]) => {
    if (!card.available) return;

    if (!canAccessCard(card)) {
      // Flashear la card para indicar acceso denegado
      setLockedCardId(card.id);
      setTimeout(() => setLockedCardId(null), 1000);
      // Si no está logueado, redirigir al login
      if (!user) {
        setTimeout(() => router.push('/login'), 1000);
      }
      return;
    }

    playClick();
    const variant =
      card.route === "/software" ? "software" :
      card.route === "/gym" ? "generic" : "media";
    setNavigatingTo({ label: card.title, color: card.color, variant });
    router.push(card.route);
  };

  return (
    <div className={styles.root}>

      {/* ── Título / Logo ── */}
      <div>
        <Tilt
          perspective={200}
          glareEnable={false}
          glareMaxOpacity={0.10}
          glareColor="#ffffff"
          scale={1.0}
          tiltMaxAngleX={12}
          tiltMaxAngleY={12}
        >
          <Image
            className={cn('logo-img', styles.logo)}
            src="/Reco-mendy.png"
            alt="Logo"
            width={200}
            height={200}
            priority
          />
        </Tilt>
      </div>

      <p className={styles.subtitle}>
        Seleccione una{" "}
        <span className={styles.subtitleAccent}>categoría</span>
      </p>

      {/* ── Grid de tarjetas ── */}
      <div className={styles.grid}>
        {cards.map((card) => {
          const isLocked = lockedCardId === card.id;
          const accessible = canAccessCard(card);
          const minRole = effectiveMinRole(card);
          const badgeInfo = minRole
            ? (ROLE_BADGE[minRole] ?? { bg: "#60a5fa20", color: "#60a5fa", border: "#60a5fa40", text: "RESTRINGIDO" })
            : null;

          return (
            <div
              key={card.id}
              className={cn(
                styles.card,
                card.available ? styles.cardAvailable : styles.cardDisabled,
                isLocked && styles.cardLocked
              )}
              style={{ "--card-color": card.color } as React.CSSProperties}
              onClick={() => handleCardClick(card)}
              onMouseEnter={() => {
                if (card.available) playHover();
              }}
            >
              <div className={styles.cardIcon}>
                {typeof card.icon === 'function'
                  ? card.icon("currentColor")
                  : card.icon}
              </div>

              <span className={styles.cardTitle}>
                {card.title}
              </span>

              {(card.available || card.id === 6) && (
                <span className={styles.cardDesc}>
                  {card.description}
                </span>
              )}

              {/* Badge de plan para cards con minRole (MID+ / PRO+) */}
              {minRole && card.available && !accessible && badgeInfo && (
                <span
                  className={styles.cardBadge}
                  style={{
                    "--badge-bg": badgeInfo.bg,
                    "--badge-color": badgeInfo.color,
                    "--badge-border": badgeInfo.border,
                  } as React.CSSProperties}
                >
                  {badgeInfo.text}
                </span>
              )}

              {/* Cinta "EN CONSTRUCCIÓN" */}
              {!card.available && (
                <div className={cn(styles.ribbon, styles.ribbonConstruction)}>
                  EN CONSTRUCCIÓN
                </div>
              )}

              {/* Cinta de fase opcional (ej. GYM "EN FASE DE PRUEBAS") — visible para todos */}
              {card.phase && (
                <div className={cn(styles.ribbon, styles.ribbonPhase)}>
                  {card.phase}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* ── Botón auth ── */}
      <div className={styles.authBar}>
        {user ? (
          // ── Bloque usuario logueado: Avatar · Nombre · Badge rol · Botón salir ──
          <div
            className={styles.userPill}
            style={{
              "--tier-main": tierTheme.main,
              "--tier-glow": tierTheme.glow,
            } as React.CSSProperties}
          >
            {/* Botón configuración */}
            <button
              onClick={() => router.push("/settings")}
              className={styles.settingsBtn}
            >
              ⚙
            </button>

            {/* Avatar */}
            <div className={styles.avatar}>
              {avatarUrl ? (
                <img src={avatarUrl} alt="avatar" className={styles.avatarImg} />
              ) : (
                // Inicial del nombre como fallback
                <div className={styles.avatarFallback}>
                  {(user.name || user.email).charAt(0).toUpperCase()}
                </div>
              )}
            </div>

            {/* Nombre (o email si no tiene nombre) */}
            <span className={styles.userName}>
              {user.name || user.email}
            </span>

            {/* Badge de rol con color del tier */}
            <span className={styles.roleBadge}>
              {tierTheme.text}
            </span>

            {/* Botón salir */}
            <button
              onClick={() => { logout(); setUser(null); }}
              onMouseEnter={() => playHover()}
              className={styles.logoutBtn}
            >
              SALIR
            </button>
          </div>
        ) : (
          // ── Botón iniciar sesión ──
          <button
            onClick={() => router.push("/login")}
            onMouseEnter={() => playHover()}
            className={styles.loginBtn}
          >
            <span>INICIAR SESIÓN</span>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
              <polyline points="10 17 15 12 10 7" />
              <line x1="15" y1="12" x2="3" y2="12" />
            </svg>
          </button>
        )}
      </div>

      {/* ── Botón créditos ── */}
      <button className={cn('btn-nav', styles.creditsBtn)}
        onClick={() => {
          playCredits();
          router.push('/credits');
        }}
        onMouseEnter={() => playHover()}
      >
        <span>CREDITOS</span>
        {<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12h14m-7-7 7 7-7 7" />
        </svg>}
      </button>

      {/* ── Botón de ayuda ── */}
      <HelpModal accentColor="#f7e3ba" />

      {navigatingTo && (
        <RouteLoading
          label={navigatingTo.label}
          color={navigatingTo.color}
          variant={navigatingTo.variant}
        />
      )}
    </div>
  );
}
