"use client";
// components/IGDBAttribution.tsx — Required attribution per IGDB API Terms of
// Use. Mirrors TMDbAttribution (text above, logo below, opacity 0.5); rendered
// by MediaPage on the /videojuegos page instead of the TMDb attribution.
// Wording: official IGDB disclaimer sentence + "Game data by IGDB" credit
// linking to igdb.com.

import styles from "./IGDBAttribution.module.css";

type Props = {
  size?: "short" | "full"; // which logo to use: igdb-short.svg or igdb-full.svg
  compact?: boolean;       // smaller/discreet for page footers
};

export default function IGDBAttribution({ size = "short", compact = true }: Props) {
  const logo = size === "full" ? "/igdb-full.svg" : "/igdb-short.svg";

  return (
    <div className={`${styles.root} ${compact ? styles.rootCompact : styles.rootFull}`}>
      <p className={`${styles.text} ${compact ? styles.textCompact : styles.textFull}`}>
        This website uses IGDB but is not endorsed or certified by IGDB.{" "}
        <a
          href="https://www.igdb.com"
          target="_blank"
          rel="noopener noreferrer"
          className={styles.link}
        >
          Game data by IGDB
        </a>
      </p>
      <img
        src={logo}
        alt="IGDB"
        className={`${styles.logo} ${size === "full" ? styles.logoFull : ""}`}
      />
    </div>
  );
}