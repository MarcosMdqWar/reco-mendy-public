// components/HelpModal.tsx
// Botón circular de ayuda ("?") + modal con slide de imágenes y texto de ayuda.
// Slide manual con indicadores (dots) — sin carousel 3D.
// Placeholders: 5 slides con imagen vacía para reemplazar cuando se definan.

"use client";
import React, { useEffect, useState } from "react";
import useSound from "use-sound";
import ArchitectureBeam from "./ArchitectureBeam";
import styles from "./HelpModal.module.css";

// ── Planes de suscripción: cuadro comparativo tipo pricing ────────────────
// Datos alineados con los límites reales (app/api/auth/usage/route.ts) y el
// acceso por categoría (ROLE_ACCESS en HomeClient.tsx). Los precios son
// genéricos/referenciales hasta definir el costo real de los tokens.
const PRICING_PLANS: {
  name: string;
  price: string;
  period: string;
  accent: string;
  featured?: boolean;
  features: string[];
}[] = [
  {
    name: "FREE",
    price: "$0",
    period: "/mes",
    accent: "#ededed",
    features: [
      "Acceso a recomendadores básicos (multimedia)",
      "Máximo 7 recomendaciones por día",
      "Listas personalizadas de productos",
    ],
  },
  {
    name: "MID",
    price: "$4.99",
    period: "/mes",
    accent: "#60a5fa",
    featured: true,
    features: [
      "Todo lo del plan Free",
      "20 recomendaciones por día",
      "Sin anuncios",
      "Acceso a categoría Software",
      "Recomendaciones avanzadas por Sinopsis",
      "Explicación con IA para los resultados",
    ],
  },
  {
    name: "PRO",
    price: "$9.99",
    period: "/mes",
    accent: "#ff4d85",
    features: [
      "Todo lo del plan Mid",
      "Recomendaciones ilimitadas",
      "Acceso a Categoría Gym y otras en fase de prueba anticipada",
      "Recomendación Cruzada entre categorías multimedia",
    ],
  },
];

// ── Slides de ayuda: acá van las imágenes y textos definitivos ────────────
// image: ruta del asset (ej: "/help/01.png") o null para placeholder.
// text:  texto de ayuda que se muestra debajo de la imagen.
// pricing: si es true, la slide muestra el cuadro comparativo de planes.
// beam: si es true, la slide muestra el diagrama de arquitectura animado.
const HELP_SLIDES: {
  image: string | null;
  text: string;
  subtext: string;
  pricing?: boolean;
  beam?: boolean;
}[] = [
  {
    image: "/screenshots/categorias_v0.8.5.png",
    text: "Elija una categoría de la cual quiere recibir una recomendación.",
    subtext: "Recuerde que debe pertenecer a un nivel de suscripción especifico para ingresar a cada uno.",
  },
  {
    image: "/screenshots/listas_ej.png",
    text: "Gestione sus listas. Bloqueé, Guarde o Puntúe productos recomemendados",
    subtext: "Organice sus listas y vea sus estadísticas para cada categoría.",
  },
  {
    image: null,
    pricing: true,
    text: "Compará los planes y elegí el que mejor se adapte a vos.",
    subtext: "Los precios son referenciales y pueden variar.",
  },
  {
    image: "/Reco-mendyv3.png",
    text: "¿Que otro recomendador desearía?",
    subtext: "Libros, Recetas de cocina, Partidos de deportes, Canales de YouTube...",
  },
  {
    image: null,
    beam: true,
    text: "Arquitectura actual:",
    subtext: "Next.js (React en el cliente, Node en el servidor) con PocketBase, Ollama, Turnstile y las APIs externas de metadatos.",
  },
];

interface HelpModalProps {
  accentColor?: string;
}

export default function HelpModal({ accentColor = "#f7e3ba" }: HelpModalProps) {
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);

  const [playClick] = useSound('/sounds/click.mp3', {
    playbackRate: 1.075, volume: 0.5,
  });
  const [playHover] = useSound('/sounds/hover.mp3', {
    playbackRate: 1.2, volume: 0.3, interrupt: true,
  });

  const prev = () => {
    playClick();
    setIndex(i => (i - 1 + HELP_SLIDES.length) % HELP_SLIDES.length);
  };
  const next = () => {
    playClick();
    setIndex(i => (i + 1) % HELP_SLIDES.length);
  };

  // Cerrar con Escape
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open]);

  const current = HELP_SLIDES[index];

  return (
    <>
      {/* ── Botón circular "?" ── */}
      <button
        onClick={() => {
          playClick();
          setOpen(true);
          setIndex(0);
        }}
        onMouseEnter={() => playHover()}
        className={styles.trigger}
        style={{ "--help-accent": accentColor } as React.CSSProperties}
        title="Ayuda"
      >
        ?
      </button>

      {/* ── Modal overlay ── */}
      {open && (
        <div
          onClick={() => setOpen(false)}
          className={styles.overlay}
          style={{ "--help-accent": accentColor } as React.CSSProperties}
        >
          <div
            onClick={e => e.stopPropagation()}
            className={styles.panel}
          >
            {/* Header: título + cerrar */}
            <div className={styles.header}>
              <h2 className={styles.title}>
                AYUDA
              </h2>
              <button
                onClick={() => setOpen(false)}
                className={styles.closeBtn}
              >
                ✕
              </button>
            </div>

            {/* ── Slide: imagen con flechas laterales ── */}
            <div className={styles.slideRow}>
              {/* ← */}
              <button
                onClick={prev}
                onMouseEnter={() => playHover()}
                className={styles.arrowBtn}
              >
                ◀
              </button>

              {/* Imagen / cuadro de planes / diagrama de arquitectura */}
              {current.pricing ? (
                <div className={styles.pricingBox}>
                  <div className={styles.pricingGrid}>
                    {PRICING_PLANS.map((plan) => (
                      <div
                        key={plan.name}
                        className={
                          plan.featured
                            ? `${styles.pricingCard} ${styles.pricingCardFeatured}`
                            : styles.pricingCard
                        }
                        style={{ "--plan-accent": plan.accent } as React.CSSProperties}
                      >
                        <div className={styles.pricingName}>{plan.name}</div>
                        <div className={styles.pricingPrice}>
                          {plan.price}
                          <span className={styles.pricingPeriod}>{plan.period}</span>
                        </div>
                        <ul className={styles.pricingFeatures}>
                          {plan.features.map((feature) => (
                            <li key={feature} className={styles.pricingFeature}>
                              <span className={styles.pricingCheck}>✓</span>
                              <span>{feature}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </div>
              ) : current.beam ? (
                <div className={styles.beamBox}>
                  <ArchitectureBeam />
                </div>
              ) : (
                <div className={styles.imageBox}>
                  {current.image ? (
                    <img
                      src={current.image}
                      alt={`Ayuda ${index + 1}`}
                      className={styles.image}
                    />
                  ) : (
                    <div className={styles.placeholder}>
                      <div className={styles.placeholderMark}>
                        ?
                      </div>
                      <div className={styles.placeholderLabel}>
                        IMAGEN {index + 1} — PLACEHOLDER
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Arrow → */}
              <button
                onClick={next}
                onMouseEnter={() => playHover()}
                className={styles.arrowBtn}
              >
                ▶
              </button>
            </div>

            {/* ── Indicadores (dots) ── */}
            <div className={styles.dots}>
              {HELP_SLIDES.map((_, i) => (
                <div
                  key={i}
                  onClick={() => {
                    playClick();
                    setIndex(i);
                  }}
                  className={i === index ? `${styles.dot} ${styles.dotActive}` : styles.dot}
                />
              ))}
            </div>

            {/* ── Texto de ayuda ── */}
            <div className={styles.textBox}>
              <p className={styles.text}>
                {current.text}
              </p>
              <p className={styles.subtext}>
                {current.subtext}
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
