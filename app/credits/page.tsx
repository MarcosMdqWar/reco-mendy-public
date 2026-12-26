//Podria usar un fondo dinamico de gradient o otros

// app/credits/page.tsx
"use client";

import { useRouter } from "next/navigation";
import React, { useSyncExternalStore } from 'react';
import ProfileCard from '@/components/ProfileCard'
import { DiaTextReveal } from "@/components/ui/dia-text-reveal"
import AttributionsFooter from "@/components/AttributionsFooter";
import { LiquidGlassLogo } from "@/components/liquid-glass-logo";
import { LIQUID_GLASS_MOBILE_QUERY } from "@/components/liquid-glass-logo-renderer";
import styles from "./page.module.css";
import Tilt from 'react-parallax-tilt';

// ── Liquid Glass Logo ──────────────────────────────────────────────
// El componente reserva un lienzo interno de 1.9× (ancho) y 1.5× (alto) de
// `logoSize` para que la esfera de vidrio tenga espacio durante la animación.
// Por eso su caja siempre es más grande que el logo. Para que el layout ocupe
// solo lo que mide el logo (sin márgenes negativos), centramos ese lienzo de
// forma absoluta dentro de un "stage" con el tamaño real del logo.
const LOGO_SIZE = 200; // lado mayor visible del logo, en px
const LOGO_ASPECT = 1080 / 1920; // el PNG mide 1920×1080

// Todo par a propósito: si el centrado del canvas cae en medio píxel (ej. 236.25px
// o una diferencia impar), el navegador remuestrea el canvas completo y el logo se
// ve borroso. Con medidas pares los márgenes automáticos son enteros.
const even = (value: number) => Math.round(value / 2) * 2;
const LOGO_WIDTH = even(LOGO_SIZE);
const LOGO_HEIGHT = even(LOGO_SIZE * LOGO_ASPECT);

// En desktop se mantiene el lienzo 3x original (nitidez del logo). En móvil se
// achica al envelope real del componente (1.9x/1.5x) y se limita el DPR: ahí lo
// que pesa es la cantidad de fragmentos del shader, no la resolución percibida.
const STAGE_WIDTH_DESKTOP = even(LOGO_SIZE * 3);
const STAGE_HEIGHT_DESKTOP = even(LOGO_SIZE * 3);
const STAGE_WIDTH_MOBILE = even(LOGO_SIZE * 1.9);
const STAGE_HEIGHT_MOBILE = even(LOGO_SIZE * 1.5);

export default function CreditsPage() {
    const router = useRouter();

    // Detección síncrona de móvil para que loop/dispersion/bloom/maxDpr apliquen
    // desde el primer render del cliente (sin flash de valores de desktop).
    const getIsMobile = () => typeof window !== 'undefined' && window.matchMedia(LIQUID_GLASS_MOBILE_QUERY).matches;
    const subscribeIsMobile = (callback: () => void) => {
      const mq = window.matchMedia(LIQUID_GLASS_MOBILE_QUERY);
      mq.addEventListener('change', callback);
      return () => mq.removeEventListener('change', callback);
    };
    const isMobile = useSyncExternalStore(subscribeIsMobile, getIsMobile, () => false);

    const stageWidth = isMobile ? STAGE_WIDTH_MOBILE : STAGE_WIDTH_DESKTOP;
    const stageHeight = isMobile ? STAGE_HEIGHT_MOBILE : STAGE_HEIGHT_DESKTOP;
    const maxDpr = isMobile ? 1.5 : 3.5;
    return (
        <div className={styles.root}>

            {/* FONDO ANIMADO*/}
            <div className={styles.bg} aria-hidden="true" />

            <div className={styles.content}>
                <div className={styles.logoHero}>
                    <Tilt
                        perspective={200}
                        glareEnable={false}
                        glareMaxOpacity={0.10}
                        glareColor="#ffffff"
                        scale={1}
                        tiltMaxAngleX={12}
                        tiltMaxAngleY={12}
                    >
                        <div
                            className={styles.logoStage}
                            style={{ width: LOGO_WIDTH, height: LOGO_HEIGHT }}
                        >
                            <LiquidGlassLogo
                                logo="/Reco-mendyv3.png"
                                // key={isMobile ? "glass-mobile" : "glass-desktop"}
                                ending="logo"
                                tile={false}
                                background="transparent"
                                logoColor={"original"}
                                logoSize={LOGO_WIDTH}
                                logoScale={1}
                                depth={1.8}
                                dispersion={isMobile ? 0.1 : 1.2}
                                relief={1.2}
                                caustics={1.1}
                                highlights={1.5}
                                bloom={isMobile ? 1 : 2}
                                decay={2}
                                innerWallFocus={0.15}
                                dropStrength={2.4}
                                speed={0.6}
                                loopDelay={1}
                                loop={!isMobile}
                                maxDpr={maxDpr}
                                style={{
                                    width: stageWidth, height: stageHeight,
                                }}
                            />
                        </div>
                    </Tilt>
                </div>
                <h1 className={styles.title}>
                    Sistema
                    <span className={styles.titleAccent}>
                        <DiaTextReveal
                            className='h1'
                            colors={["#e05a5a", "#000000", "#ffffff10", "#5aa8e0"]}
                            textColor="#f7e3ba"
                            delay={0.15}
                            repeat
                            duration={2}
                            fixedWidth={false}
                            repeatDelay={1.75}
                            text={["diseñado", "desarrollado", "programado", "estructurado", "optimizado", "testeado", "documentado"]}
                        />
                    </span>
                    por:
                </h1>

                <ProfileCard
                    name="Reco-Mendy"
                    title="Proyecto de código abierto"
                    handle="reco-mendy"
                    status="GitHub"
                    miniAvatarUrl="/Reco-mendyv3.png"
                    contactText=""
                    avatarUrl='/Reco-mendyv3.png'
                    holo={0.8}
                    glare={0.2}
                    tiltStrength={15}
                    backdropColor="#f7e3ba10"
                    parallax={0}
                    radius={8}
                    intro={true}
                    enableTilt
                    showUserInfo
                    enableMobileTilt
                    theme="dark" 
                    iconUrl="/Reco-mendyv3.png"
                    mobileTiltSensitivity={5}
                />
            </div>
            <button className={`btn-nav ${styles.backBtn}`}
                onClick={() => router.push('/')}
            >

                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M19 12H5m7 7-7-7 7-7" />
                </svg>
                <span>INICIO</span>
            </button>

            {/* Atribuciones de terceros */}
            <AttributionsFooter />
        </div>

    );
}
