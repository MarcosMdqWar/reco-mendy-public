"use client";
// components/UsageBadge.tsx
// Badge que muestra plan, usos restantes y un link a upgrade.
// Va en la esquina superior izquierda de peliculas/page.tsx y series/page.tsx.
import React from "react";
import { roleBadge, type UsageResult } from "@/lib/use-usage";
import styles from "./usage-badge.module.css";

interface UsageBadgeProps {
  usage: UsageResult | null;
  loading?: boolean;
}

export default function UsageBadge({ usage, loading }: UsageBadgeProps) {
  if (loading || !usage) return null;

  const badge    = roleBadge(usage.role);
  const showBar  = usage.limit !== null; // Pro no muestra barra
  const pct      = showBar ? Math.round(((usage.count) / (usage.limit!)) * 100) : 0;
  const isAlmost = showBar && (usage.remaining ?? 0) <= 2;

  return (
    <div
      className={isAlmost ? `${styles.root} ${styles.rootAlmost}` : styles.root}
      style={{
        "--badge-color": badge.color,
        "--bar-width": `${pct}%`,
      } as React.CSSProperties}
    >
      {/* Plan badge */}
      <div className={styles.planRow}>
        <span className={styles.planBadge}>
          {badge.label.toUpperCase()}
        </span>
        {usage.role !== 'pro' && (
          <span className={styles.remaining}>
            {usage.remaining !== null ? `${usage.remaining} restantes` : ""}
          </span>
        )}
        {usage.role === 'pro' && (
          <span className={styles.unlimited}>ilimitado</span>
        )}
      </div>

      {/* Barra de uso (solo Free y Mid) */}
      {showBar && (
        <div className={styles.barTrack}>
          <div className={isAlmost ? `${styles.bar} ${styles.barAlmost}` : styles.bar} />
        </div>
      )}

      {/* Mensaje límite */}
      {!usage.allowed && (
        <p className={styles.limitMessage}>
          Límite diario alcanzado.<br />
          <span className={styles.limitMuted}>Volvé mañana o</span>{" "}
          <span className={styles.upgradeLink}>
            mejorá tu plan
          </span>
        </p>
      )}
    </div>
  );
}
