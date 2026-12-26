// components/DeezerAttribution.tsx
// Required attribution per Deezer API Terms of Use.
// Rendered for the música category instead of the TMDb footer.
import { cn } from "@/lib/utils";
import styles from "./DeezerAttribution.module.css";

export default function DeezerAttribution({ size = "short", compact = true }: { size?: "short" | "full"; compact?: boolean }) {
  return (
    <div className={cn(styles.root, compact && styles.compact)}>
      <a href="https://www.deezer.com" target="_blank" rel="noopener noreferrer" className={styles.link}>
        <span className={styles.text}>
          {size === "full"
            ? "Music data, covers and previews provided by Deezer API"
            : "Data & audio by Deezer"}
        </span>
      </a>
    </div>
  );
}
