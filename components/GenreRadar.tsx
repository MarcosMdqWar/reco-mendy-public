"use client";

import React, { useState } from "react";
import styles from "./GenreRadar.module.css";

interface GenrePoint {
  label: string;
  value: number;
  items: {
    movie_title: string;
    movie_year?: number | null;
    created: string;
    rating: number | null;
  }[];
}

interface Props {
  content: GenrePoint[];
  showEmpty?: boolean; // si false, oculta los géneros sin películas vistas
}

const ACCENT = "#f7e3ba";
const TEXT = "#bbc2d4";
const SIZE_PX = 300;
const CX = SIZE_PX / 2;
const CY = SIZE_PX / 2;
const R = SIZE_PX / 2 - 46;

const DEG = Math.PI / 180;

// Color del drop-shadow según el rating (mismo criterio que el borde de las puntuadas).
// Sin puntuar (0 o null) → gris neutro, no rojo.
function ratingColor(rating: number | null): string | null {
  if (rating == null || rating === 0) return null;
  if (rating >= 8) return "#4caf8a";
  if (rating >= 5) return "#f7e3ba";
  return "#e05a5a";
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}

function pointOnCircle(idx: number, count: number, radius: number) {
  const angle = (-90 + idx * (360 / count)) * DEG;
  return { x: CX + radius * Math.cos(angle), y: CY + radius * Math.sin(angle) };
}

export default function GenreRadar({ content, showEmpty = false }: Props) {
  const [selected, setSelected] = useState<number | null>(null);

  // Filtro: si no se pide mostrar vacíos, saco los géneros sin películas vistas.
  // "Otro" siempre va último, tenga o no datos.
  const visible = (showEmpty ? content : content.filter(g => g.value > 0))
    .map((g, i) => ({ ...g, __i: i }))
    .sort((a, b) => {
      if (a.label === "Otro") return 1;
      if (b.label === "Otro") return -1;
      return a.__i - b.__i;
    });

  const count = visible.length;

  if (count === 0) {
    return (
      <p className={styles.empty}>
        Sin datos todavía — marcá algo como ya vista
      </p>
    );
  }

  const maxVal = Math.max(...visible.map(g => g.value), 1);
  const gridRings = [0.25, 0.5, 0.75, 1];

  const ringPoints = (f: number) =>
    visible.map((_, i) => {
      const p = pointOnCircle(i, count, R * f);
      return `${p.x},${p.y}`;
    }).join(" ");

  const polygonPoints = visible.map((g, i) => {
    const p = pointOnCircle(i, count, R * (g.value / maxVal));
    return `${p.x},${p.y}`;
  }).join(" ");

  const active = selected !== null ? visible[selected] : null;

  return (
    <div className={styles.root}>
      {/* Columna: radar */}
      <div className={styles.radarCol}>
        <svg
          width={SIZE_PX} height={SIZE_PX} viewBox={`0 0 ${SIZE_PX} ${SIZE_PX}`}
          className={styles.svg}
        >
          {/* Retícula radial */}
          {gridRings.map((f, i) => (
            <polygon key={i} points={ringPoints(f)}
              fill="none" stroke={TEXT} strokeOpacity={0.12} strokeWidth={1} />
          ))}
          {/* Ejes */}
          {visible.map((g, i) => {
            const p = pointOnCircle(i, count, R);
            return (
              <line key={i} x1={CX} y1={CY} x2={p.x} y2={p.y}
                stroke={selected === i ? ACCENT : TEXT} strokeOpacity={selected === i ? 0.7 : 0.15} strokeWidth={1} />
            );
          })}
          {/* Área */}
          <polygon
            points={polygonPoints}
            fill={ACCENT} fillOpacity={0.18}
            stroke={ACCENT} strokeWidth={2}
          />
          {/* Vértices — click para seleccionar */}
          {visible.map((g, i) => {
            const p = pointOnCircle(i, count, R * (g.value / maxVal));
            const isSel = selected === i;
            return (
              <circle key={i} cx={p.x} cy={p.y}
                r={isSel ? 9 : 5.5}
                fill={isSel ? ACCENT : ACCENT}
                stroke={isSel ? "#ffffff" : "none"}
                fillOpacity={isSel ? 1 : 0.7}
                className={styles.vertex}
                onClick={(e) => { e.stopPropagation(); setSelected(isSel ? null : i); }}
              />
            );
          })}
          {/* Labels en los ejes */}
          {visible.map((g, i) => {
            const p = pointOnCircle(i, count, R + 22);
            const isSel = selected === i;
            const anchor = Math.abs(p.x - CX) < 1 ? "middle" : p.x > CX ? "start" : "end";
            return (
              <g
                key={i}
                onClick={(e) => { e.stopPropagation(); setSelected(isSel ? null : i); }}
                className={styles.labelGroup}
              >
                {/* Nombre del género */}
                <text
                  x={p.x} y={p.y}
                  textAnchor={anchor}
                  dominantBaseline="middle"
                  fill={isSel ? ACCENT : TEXT}
                  fontSize="9" fontWeight={isSel ? 700 : 400}
                >
                  {g.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Columna derecha: lista scrollable del género seleccionado */}
      <div className={styles.sideCol}>
        {active ? (
          <div className={styles.detail}>
            <p className={styles.detailTitle}>
              {active.label} · {active.value} vista{active.value !== 1 ? "s" : ""}
            </p>
            <ul className={styles.list}>
              {active.items.map((item, i) => {
                const color = ratingColor(item.rating);
                const shadow = color
                  ? `0 0 6px ${color}`
                  : "none";
                return (
                  <li
                    key={i}
                    className={styles.listItem}
                    style={{
                      "--dot-color": color ?? "#ffffff",
                      "--title-shadow": shadow,
                    } as React.CSSProperties}
                  >
                    <span className={styles.itemLine}>
                      {/* Sin puntuar → punto blanco (el ámbar se reserva para puntaje medio 5-7) */}
                      <span className={styles.ratingDot}>•</span>
                      <span className={styles.itemTitle}>
                        {item.movie_title}
                        {item.movie_year ? ` (${item.movie_year})` : ""}
                      </span>
                    </span>
                    {item.created && (
                      <span className={styles.itemDate}>
                        visto {formatDate(item.created)}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ) : (
          <p className={styles.sideHint}>
            Tocá un punto del radar para ver qué viste de ese género
          </p>
        )}
      </div>
    </div>
  );
}