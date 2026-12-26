// app/peliculas/page.tsx
"use client";

import MediaPage from "@/components/MediaPage";
import styles from "./page.module.css";

export default function MoviesPage() {
  return (
    <MediaPage
      apiPath="/api/peliculas"
      searchQueryParam="movie"
      titleType="Películas"
      titleHighlightColor="#e05a5a"
      accentColor="#e05a5a"
      searchPlaceholder="Buscar película..."
      emptySearchError="¡Escriba su película arriba!"
      notFoundErrorText={(query) => `No se encontró la película "${query}"`}
      searchClassName="customAntdSearch"
      renderExtraDetails={(movie) => movie.director ? (
        <div className={styles.extraDetails}>
          <span className={styles.extraDetailsLabel}>Director: </span>
          <span className={styles.extraDetailsValue}>{movie.director}</span>
        </div>
      ) : null}
    />
  );
}