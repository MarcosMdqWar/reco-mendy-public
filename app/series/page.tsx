// app/series/page.tsx
"use client";

import MediaPage from "@/components/MediaPage";
import styles from "./page.module.css";

export default function SeriesPage() {
  return (
    <MediaPage
      apiPath="/api/series"
      searchQueryParam="serie"
      titleType="Series"
      titleHighlightColor="#c8a0e0" // El rosa de "Series"
      accentColor="#c8a0e0"         // Rosa para bordes y brillos
      searchPlaceholder="Buscar serie..."
      emptySearchError="¡Escriba una serie arriba!"
      notFoundErrorText={(query) => `No se encontró "${query}"`}
      searchClassName="customAntdSearchSerie"
      renderExtraDetails={(serie) => (
        <>
          {serie.seasons && (
            <div className={styles.extraDetailsRow}>
              <span className={styles.extraDetailsLabel}>Temporadas: </span>
              {serie.seasons}
            </div>
          )}
          {serie.networks?.length && (
            <div className={styles.extraDetailsRow}>
              <span className={styles.extraDetailsLabel}>Plataforma: </span>
              {serie.networks.join(", ")}
            </div>
          )}
          {serie.creators?.length && (
            <div className={styles.extraDetailsRow}>
              <span className={styles.extraDetailsLabel}>Creado por: </span>
              {serie.creators.join(", ")}
            </div>
          )}
        </>
      )}
    />
  );
}