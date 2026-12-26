"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

// Mínimos ms que se muestra el splash después de que cargó la página
const SPLASH_DURATION = 300;
const FADE_DURATION_MS = 800;

// Rutas que no muestran el splash (p. ej. /credits, donde el hero animado
// del logo ya ocupa la atención).
const SPLASH_DISABLED_ROUTES = ["/credits"];

export default function LoadingScreen() {
  const pathname = usePathname();
  const disabled = SPLASH_DISABLED_ROUTES.includes(pathname ?? "");
  const [fading, setFading] = useState(false);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    if (disabled) return;
    const startTime = Date.now();

    const startFade = () => {
      setFading(true);
      // Desmontar después de que termine la transición CSS
      setTimeout(() => setVisible(false), FADE_DURATION_MS);
    };

    const tryStartFade = () => {
      const elapsed = Date.now() - startTime;
      const remaining = SPLASH_DURATION - elapsed;
      setTimeout(startFade, Math.max(0, remaining));
    };

    tryStartFade();

    // Failsafe: nunca quedarse colgado más de 8 segundos
    const failsafe = setTimeout(startFade, 8000);
    return () => clearTimeout(failsafe);
  }, [disabled]);

  if (disabled || !visible) return null;

  return (
    <>
      <style dangerouslySetInnerHTML={{
        __html: `
        #app-loading {
          position: fixed;
          inset: 0;
          background: #0b0d14f1;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          z-index: 99999;
          font-family: ui-sans-serif, system-ui, sans-serif;
          opacity: ${fading ? 0 : 1};
          pointer-events: ${fading ? "none" : "auto"};
          transition: opacity ${FADE_DURATION_MS}ms ease-out;
          /* Red de seguridad: si el JS tarda en hidratar (arranque en frío en
             móvil), el compositor apaga el splash igual, sin depender de JS.
             Evita que la animación quede loopeando tapando la página. */
          animation: splashSafetyFade 900ms ease-out 2300ms forwards;
        }

        @keyframes splashSafetyFade {
          to {
            opacity: 0;
            visibility: hidden;
          }
        }

        #app-loading .loader-logo {
          animation: logoPulse 1.4s ease-in-out infinite;
          border-radius: 18%;
        }

        @keyframes logoPulse {
          0%, 100% { 
            transform: scale(0.6) translateY(20px); 
            opacity: 0;
            filter: saturate(0.5);
          }
          33% { 
            transform: scale(0.8) translateY(0px); 
            opacity: 1;
            filter: saturate(1);
          }
        }

        .loader-dots {
          scale: 450px;
          display: flex;
          gap: 20px;
          align-items: center;
          margin-top: 5px;
        }
        .loader-dot {
          width: 12px;
          height: 12px;
          border-radius: 28%;
          animation: dotPulse 2s ease-in-out infinite;
        }
        .loader-dot:nth-child(1) { animation-delay: 0s;   background: #e05a5a; }
        .loader-dot:nth-child(2) { animation-delay: 0.3s; background: #f7e3ba; }
        .loader-dot:nth-child(3) { animation-delay: 0.4s; background: #f7e3ba; }
        .loader-dot:nth-child(4) { animation-delay: 0.6s; background: #5aa8e0; }
        
        @keyframes dotPulse {
          0%, 100% { transform: scale(0.6); opacity: 0; }
          50%       { transform: scale(1.5); opacity: 1;  }
        }
      `}} />

      <div id="app-loading">
        <img 
          src="/Reco-mendyv3.png"
          alt="Reco-Mendy"
          className="loader-logo"
        />
        <div className="loader-dots">
          <div className="loader-dot" />
          <div className="loader-dot" />
          <div className="loader-dot" />
          <div className="loader-dot" />
        </div>
      </div>
    </>
  );
}