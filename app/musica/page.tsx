// app/musica/page.tsx
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import MediaPage from "@/components/MediaPage";
import { getUser, type AppUser } from "@/lib/pocketbase";
import { canAccess } from "@/lib/category-access";
import styles from "./page.module.css";

export default function MusicPage() {
  const router = useRouter();
  const [user, setUser] = React.useState<AppUser | null>(null);
  // getUser() lee localStorage, así que no se puede resolver en el primer
  // render. Sin esta bandera, un PRO veía el cartel de bloqueo hasta que
  // corría el efecto.
  const [ready, setReady] = React.useState(false);

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- getUser() lee localStorage; debe correr tras el mount
    setUser(getUser());
    setReady(true);
  }, []);

  if (!ready) return null;

  // Música está en fase de pruebas → solo PRO. Bloqueamos la URL directa
  // además de la card del home (misma regla que Gym, ver lib/category-access).
  if (!canAccess("pro", user?.role ?? null)) {
    return (
      <div className={styles.lockedWrap}>
        <p className={styles.title}>
          Recomendador de {" "}
          <span className={styles.titleAccent}>Música</span>
        </p>

        <div className={styles.lockedCard}>
          <div className={styles.proBadge}>PRO+</div>
          <div className={styles.lockedTitle}>En fase de pruebas</div>
          <div className={styles.lockedText}>
            El recomendador de música está disponible solo para usuarios PRO
            mientras lo probamos. Mejorá tu plan para acceder.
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
    <MediaPage
      apiPath="/api/musica"
      searchQueryParam="song"
      titleType="Música"
      titleHighlightColor="#8ecba0"
      accentColor="#8ecba0"
      searchPlaceholderTrack="Buscar canción o artista..."
      searchPlaceholderAlbum="Buscar álbum o artista..."
      emptySearchError="¡Escriba su búsqueda arriba!"
      notFoundErrorText={(query) => `No se encontró "${query}"`}
      searchClassName="customAntdSearch"
      searchTypes={[
        { value: "track", label: "🎵 Canciones" },
        { value: "album", label: "💿 Álbumes" },
      ]}
      disableLists
      renderExtraDetails={(item) => item.artist ? (
        <div className={styles.extraDetails}>
          <span className={styles.extraDetailsLabel}>Artista: </span>
          <span className={styles.extraDetailsValue}>{item.artist}</span>
          {item.album && item.album.length > 0 && (
            <span className={styles.extraDetailsPlatforms}> · Álbum: {item.album}</span>
          )}
        </div>
      ) : null}
    />
  );
}
