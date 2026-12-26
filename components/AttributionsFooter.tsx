"use client";
// components/AttributionsFooter.tsx — Footer with third-party attributions (Credits page)
// TMDb, Deezer and IGDB require visible attribution in the UI.
// ExerciseDB, AlternativeTo/Apify, Cloudflare Turnstile and OSS libs are
// listed as good practice.

import TMDbAttribution from "@/components/TMDbAttribution";
import DeezerAttribution from "@/components/DeezerAttribution";
import IGDBAttribution from "@/components/IGDBAttribution";
import styles from "./AttributionsFooter.module.css";

export default function AttributionsFooter() {
  return (
    <div className={styles.root}>
      <TMDbAttribution size="full" compact={false} />
      <DeezerAttribution size="full" compact={false} />
      <IGDBAttribution size="full" compact={false} />

      <div>
        <p className={styles.provider}>
          Exercise data and GIFs provided by{" "}
          <a
            href="https://exercisedb.io"
            target="_blank"
            rel="noopener noreferrer"
            className={styles.link}
          >
            ExerciseDB
          </a>
        </p>
      </div>

      <div>
        <p className={styles.provider}>
          Software data sourced from{" "}
          <a
            href="https://alternativeto.net"
            target="_blank"
            rel="noopener noreferrer"
            className={styles.link}
          >
            AlternativeTo
          </a>{" "}
          and collected with{" "}
          <a
            href="https://apify.com"
            target="_blank"
            rel="noopener noreferrer"
            className={styles.link}
          >
            Apify
          </a>
        </p>
      </div>

      <div>
        <p className={styles.protected}>
          Protected by{" "}
          <a
            href="https://www.cloudflare.com/products/turnstile/"
            target="_blank"
            rel="noopener noreferrer"
            className={styles.link}
          >
            Cloudflare Turnstile
          </a>
        </p>
      </div>

      <div>
        <p className={styles.builtWith}>
          Built with Next.js · React · TypeScript · PocketBase · Ollama ·
          Tailwind CSS · Ant Design · Material UI · Motion
        </p>
      </div>
    </div>
  );
}
