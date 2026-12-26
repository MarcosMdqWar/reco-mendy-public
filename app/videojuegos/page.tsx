// app/videojuegos/page.tsx
"use client";

import MediaPage from "@/components/MediaPage";
import styles from "./page.module.css";

export default function GamesPage() {
  return (
    <MediaPage
      apiPath="/api/videojuegos"
      searchQueryParam="game"
      titleType="Videojuegos"
      titleHighlightColor="#e0b7a0"
      accentColor="#e0b7a0"
      searchPlaceholder="Buscar juego..."
      emptySearchError="¡Escriba su juego arriba!"
      notFoundErrorText={(query) => `No se encontró el juego "${query}"`}
      searchClassName="customAntdSearch"
      renderExtraDetails={(game) => game.studio ? (
        <div className={styles.extraDetails}>
          <span className={styles.extraDetailsLabel}>Estudio: </span>
          <span className={styles.extraDetailsValue}>{game.studio}</span>
          {game.platforms && game.platforms.length > 0 && (
            <span className={styles.extraDetailsPlatforms}> · {game.platforms.join(", ")}</span>
          )}
        </div>
      ) : null}
    />
  );
}