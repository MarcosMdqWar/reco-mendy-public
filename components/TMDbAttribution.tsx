"use client";
// components/TMDbAttribution.tsx — Required attribution per TMDb API Terms of Use §3

import styles from "./TMDbAttribution.module.css";

type Props = {
  size?: "short" | "full"; // which logo to use: tmdb-short.svg or tmdb-full.svg
  compact?: boolean; // smaller/discreet for page footers
};

export default function TMDbAttribution({ size = "short", compact = true }: Props) {
  const logo = size === "full" ? "/tmdb-full.svg" : "/tmdb-short.svg";

  return (
    <div className={`${styles.root} ${compact ? styles.rootCompact : styles.rootFull}`}>
      <p className={`${styles.text} ${compact ? styles.textCompact : styles.textFull}`}>
        This website uses TMDB and the TMDB APIs but is not endorsed,
        certified, or otherwise approved by TMDB.
      </p>
      <img
        src={logo}
        alt="TMDB"
        className={`${styles.logo} ${size === "full" ? styles.logoFull : ""}`}
      />
    </div>
  );
}