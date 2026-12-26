"use client";

import React from "react";
import { useRouter } from "next/navigation";
import GymPage from "@/components/gym/GymPage";
import { getUser, type AppUser } from "@/lib/pocketbase";
import styles from "./page.module.css";

export default function GymPagePage() {
  const router = useRouter();
  const [user, setUser] = React.useState<AppUser | null>(null);
  // getUser() lee localStorage, así que no se puede resolver en el primer
  // render. Sin esta bandera, un PRO veía el cartel de bloqueo hasta que
  // corría el efecto.
  const [ready, setReady] = React.useState(false);

  React.useEffect(() => {
    setUser(getUser());
    setReady(true);
  }, []);

  const userTier = user?.role?.toLowerCase() || 'free';

  if (!ready) return null;

  // GYM es exclusivo PRO (futuro LLM): bloqueamos la URL directa además de la card del
  // home, porque el gym es 100% local (no hay API server-side que valide el rol).
  if (userTier !== 'pro') {
    return (
      <div className={styles.lockedWrap}>
        <p className={styles.title}>
          Recomendador de {" "}
          <span className={styles.titleAccent}>Gym</span>
        </p>

        <div className={styles.lockedCard}>
          <div className={styles.proBadge}>
            PRO+
          </div>
          <div className={styles.lockedTitle}>
            En fase de pruebas
          </div>
          <div className={styles.lockedText}>
            El recomendador de gym está disponible solo para usuarios PRO mientras lo
            probamos. Mejorá tu plan para acceder.
          </div>
          <button
            onClick={() => router.push('/settings')}
            className={styles.upgradeBtn}
          >
            Ver mi plan
          </button>
        </div>

        <button className={`btn-nav ${styles.backBtn}`}
          onClick={() => router.push('/')}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M19 12H5m7 7-7-7 7-7" />
          </svg>
          <span>INICIO</span>
        </button>
      </div>
    );
  }

  return (
    <div>
      <p className={styles.title}>
        Recomendador de {" "}
        <span className={styles.titleAccent}>Gym</span>
      </p>

      <div className={styles.gymWrap}>
        <GymPage />
      </div>

      {/* License attribution for the exercise datasets/API */}
      <p className={styles.attribution}>
        Ejercicios: free-exercise-db (dominio público) · GIFs: ExerciseDB (RapidAPI)
      </p>

      <button className={`btn-nav ${styles.backBtn}`}
        onClick={() => router.push('/')}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M19 12H5m7 7-7-7 7-7" />
        </svg>
        <span>INICIO</span>
      </button>
    </div>
  );
}
