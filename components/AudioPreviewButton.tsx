// components/AudioPreviewButton.tsx
// Botón de preview de 30s (Deezer). Usa una única instancia de Audio global:
// arrancar un preview detiene el anterior, así nunca se superponen dos.
// El volumen es global y persistente (se aplica a todas las previews).
"use client";

import React, { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import styles from "./AudioPreviewButton.module.css";

const STORAGE_KEY = "rm_preview_volume";
const DEFAULT_VOLUME = 0.6;

let globalVolume: number;
try {
  globalVolume = parseFloat(localStorage.getItem(STORAGE_KEY) ?? String(DEFAULT_VOLUME));
} catch {
  globalVolume = DEFAULT_VOLUME;
}
if (!Number.isFinite(globalVolume)) globalVolume = DEFAULT_VOLUME;
globalVolume = Math.max(0, Math.min(1, globalVolume));

let activeAudio: HTMLAudioElement | null = null;
let activeReset: (() => void) | null = null;
const volumeSubscribers = new Set<(v: number) => void>();
function setGlobalVolume(v: number) {
  globalVolume = Math.max(0, Math.min(1, v));
  if (activeAudio) activeAudio.volume = globalVolume;
  const subs = [...volumeSubscribers];
  subs.forEach((cb) => cb(globalVolume));
  try {
    localStorage.setItem(STORAGE_KEY, String(globalVolume));
  } catch {
    // storage no disponible en este entorno
  }
}

function getGlobalVolume() {
  return globalVolume;
}

function subscribeVolume(cb: (v: number) => void) {
  volumeSubscribers.add(cb);
  return () => volumeSubscribers.delete(cb);
}

function stopActivePreview() {
  if (activeAudio) {
    activeAudio.pause();
    activeAudio.currentTime = 0;
    activeAudio = null;
  }
  if (activeReset) {
    const reset = activeReset;
    activeReset = null;
    reset();
  }
}

interface AudioPreviewButtonProps {
  src?: string | null;
  className?: string;
  /** "icon" para la portada del carousel, "full" para el modal. */
  variant?: "icon" | "full";
  label?: string;
  /** Muestra el icono siempre (sin depender del hover de la portada). */
  visible?: boolean;
}

export default function AudioPreviewButton({
  src,
  className,
  variant = "icon",
  label = "Escuchar preview (30s)",
  visible = false,
}: AudioPreviewButtonProps) {
  const [playing, setPlaying] = useState(false);
  const [volume, setVolumeState] = useState(getGlobalVolume);
  const mountedRef = useRef(true);
  const ownsPlayback = useRef(false);

  // Sincroniza el volumen con otras instancias del botón (modal <-> carousel).
  useEffect(() => {
    mountedRef.current = true;
    const unsub = subscribeVolume(setVolumeState);
    return () => {
      mountedRef.current = false;
      unsub();
      if (ownsPlayback.current) stopActivePreview();
    };
  }, []);

  if (!src) return null;

  const toggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();

    if (playing) {
      stopActivePreview();
      ownsPlayback.current = false;
      return;
    }

    stopActivePreview();

    const audio = new Audio(src);
    audio.volume = globalVolume;
    activeAudio = audio;
    ownsPlayback.current = true;
    activeReset = () => {
      if (mountedRef.current) setPlaying(false);
    };

    audio.onended = () => {
      if (activeAudio === audio) stopActivePreview();
    };
    audio.onerror = () => {
      if (activeAudio === audio) stopActivePreview();
    };

    void audio.play().then(() => {
      if (mountedRef.current) setPlaying(true);
    }).catch(() => {
      if (activeAudio === audio) stopActivePreview();
    });
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setGlobalVolume(parseFloat(e.target.value));
  };

  return (
    <div className={styles.previewGroup}>
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? "Detener preview" : label}
        title={playing ? "Detener preview" : label}
        className={cn(
          styles.previewBtn,
          variant === "full" ? styles.previewBtnFull : styles.previewBtnIcon,
          variant === "icon" && visible && styles.previewBtnIconVisible,
          playing && styles.previewBtnPlaying,
          className
        )}
      >
        <span className={styles.previewGlyph}>{playing ? "❚❚" : "▶"}</span>
        {variant === "full" && (
          <span className={styles.previewText}>{playing ? "Reproduciendo…" : "Preview 30s"}</span>
        )}
      </button>

      {/* Control de volumen (aplica a todas las previews). */}
      {variant === "full" && (
        <div className={styles.previewVolume}>
          <span className={styles.volumeLabel} aria-hidden="true">
            🔊
          </span>
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={volume}
            onChange={handleVolumeChange}
            className={styles.volumeSlider}
            aria-label="Volumen del preview"
          />
        </div>
      )}
    </div>
  );
}
