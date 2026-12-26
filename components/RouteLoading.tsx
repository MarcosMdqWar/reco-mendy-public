import type { CSSProperties } from "react";
import styles from "./RouteLoading.module.css";

type Variant = "media" | "software" | "generic";

export default function RouteLoading({
  label = "la página",
  color = "#f7e3ba",
  variant = "media",
}: {
  label?: string;
  color?: string;
  variant?: Variant;
}) {
  return (
    <div className={styles.overlay} role="status" aria-live="polite" aria-busy="true">
      <div className={styles.inner}>
        <div className={styles.dots} aria-hidden="true">
          <span className={styles.dot} />
          <span className={styles.dot} />
          <span className={styles.dot} />
          <span className={styles.dot} />
        </div>

        <p className={styles.label} style={{ "--accent": color } as CSSProperties}>
          Cargando <span className={styles.accent}>{label}</span>…
        </p>

        <div className={styles.skeleton} aria-hidden="true">
          <div className={styles.titleBar} />

          {variant === "software" ? (
            <>
              <div className={styles.textarea} />
              <div className={styles.button} />
            </>
          ) : variant === "media" ? (
            <>
              <div className={styles.searchRow}>
                <span className={styles.searchBar} />
                <span className={styles.dice} />
              </div>
              <div className={styles.carouselContainer} style={{ "--accent": color } as CSSProperties}>
                <div className={styles.carouselInner}>
                  <div className={styles.singleCardSkeleton} />
                </div>
              </div>
            </>
          ) : null}
        </div>

        <span className={styles.srOnly}>Cargando {label}</span>
      </div>
    </div>
  );
}
