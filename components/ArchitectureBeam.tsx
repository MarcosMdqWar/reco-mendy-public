"use client";

// Diagrama de arquitectura con beams animados y flechas de dirección.
//
//   [ UI / Usuario ]  ⇄  Frontend (React) ── Next.js ── API Routes (Node)  ⇄  Servicios Core
//                                                              │
//                                                              ▼
//                                                   APIs Externas (TMDb, Deezer, IGDB, ...)

import { useState, type CSSProperties, type SVGProps } from "react";
import styles from "./ArchitectureBeam.module.css";

// Espacio de coordenadas del diagrama (viewBox 380 x 320).
const VIEW_W = 380;
const VIEW_H = 320;

// Cajas de agrupación.
const CORE_BOX = { x: 8, y: 60, w: 104, h: 148 };
const API_BOX = { x: 40, y: 220, w: 300, h: 92 };

// Next.js: contenedor con dos zonas (cliente / servidor).
const HUB_BOX = { x: 118, y: 72, w: 144, h: 112 };
const FRONTEND_BOX = { x: 124, y: 96, w: 132, h: 40 };
const API_ROUTES_BOX = { x: 124, y: 146, w: 132, h: 32 };
const HUB_CHIP = { x: 190, y: 72 };

const UI_NODE = { x: 330, y: 118 };
const UI_COLOR = "#8ecba0";

type NodeBase = {
  id: string;
  label: string;
  short: string;
  logo: string;
  color: string;
};

type PositionedNode = NodeBase & { x: number; y: number };

// Servicios principales: columna izquierda, más grandes.
const LEFT_SERVICES: PositionedNode[] = [
  { id: "pocketbase", label: "PocketBase", short: "PB", logo: "/pocketbase.svg", color: "#b8dbe5", x: 60, y: 104 },
  { id: "ollama", label: "Ollama", short: "OL", logo: "/ollama.svg", color: "#c9c9c9", x: 60, y: 140 },
  { id: "turnstile", label: "Turnstile", short: "TS", logo: "/turnstile.svg", color: "#f6821f", x: 60, y: 176 },
];

// APIs externas: fila inferior, más chicas.
const API_SERVICES: PositionedNode[] = [
  { id: "tmdb", label: "TMDb", short: "TM", logo: "/tmdb-short.svg", color: "#01b4e4", x: 70, y: 274 },
  { id: "deezer", label: "Deezer", short: "DZ", logo: "/deezer.svg", color: "#a238ff", x: 130, y: 274 },
  { id: "igdb", label: "IGDB", short: "IG", logo: "/igdb-short.svg", color: "#9147ff", x: 190, y: 274 },
  { id: "exercisedb", label: "ExerciseDB", short: "EX", logo: "/exercisedb.svg", color: "#e05a5a", x: 250, y: 274 },
  { id: "alternativeto", label: "AlternativeTo", short: "AT", logo: "/alternativeto.svg", color: "#7c9cff", x: 310, y: 274 },
];

type Beam = {
  id: string;
  d: string;
  color: string;
  delay: number;
  bidirectional?: boolean;
};

const pct = (value: number, total: number) => `${(value / total) * 100}%`;

const beams: Beam[] = [
  // UI ⇄ Frontend (peticiones del usuario y respuestas del servidor).
  { id: "ui", d: "M308 118 L256 118", color: UI_COLOR, delay: 0, bidirectional: true },
  // Servicios Core ⇄ API Routes (consultas y respuestas).
  { id: "pocketbase", d: "M77 104 L124 150", color: "#b8dbe5", delay: 0.4, bidirectional: true },
  { id: "ollama", d: "M77 140 L124 162", color: "#c9c9c9", delay: 0.8, bidirectional: true },
  { id: "turnstile", d: "M77 176 L124 174", color: "#f6821f", delay: 1.2, bidirectional: true },
  // API Routes ↔ APIs Externas (petición del backend y respuesta de la API).
  { id: "tmdb", d: "M70 260 L150 178", color: "#01b4e4", delay: 1.6, bidirectional: true },
  { id: "deezer", d: "M130 260 L170 178", color: "#a238ff", delay: 2.4, bidirectional: true },
  { id: "igdb", d: "M190 260 L190 178", color: "#9147ff", delay: 3.2, bidirectional: true },
  { id: "exercisedb", d: "M250 260 L210 178", color: "#e05a5a", delay: 4, bidirectional: true },
  { id: "alternativeto", d: "M310 260 L230 178", color: "#7c9cff", delay: 4.8, bidirectional: true },
];

function ServiceBadge({ node, kind }: { node: PositionedNode; kind: "core" | "api" }) {
  const [loaded, setLoaded] = useState(false);

  return (
    <div
      className={[styles.node, kind === "core" ? styles.nodeCore : styles.nodeApi]
        .filter(Boolean)
        .join(" ")}
      style={
        {
          left: pct(node.x, VIEW_W),
          top: pct(node.y, VIEW_H),
          "--node-color": node.color,
        } as CSSProperties
      }
      title={node.label}
    >
      {!loaded && <span className={styles.nodeFallback}>{node.short}</span>}
      <img
        src={node.logo}
        alt={node.label}
        className={styles.nodeLogo}
        style={{ display: loaded ? "block" : "none" }}
        onLoad={() => setLoaded(true)}
        onError={() => setLoaded(false)}
      />
      <span className={styles.srOnly}>{node.label}</span>
    </div>
  );
}

const MonitorIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" {...props}>
    <rect x="2.5" y="4" width="19" height="13" rx="2" />
    <path d="M8 21h8M12 17v4" />
  </svg>
);

export default function ArchitectureBeam() {
  const allServices = [...LEFT_SERVICES, ...API_SERVICES];

  return (
    <div className={styles.wrap}>
      <div className={styles.diagram}>
        <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} fill="none" className={styles.beams} aria-hidden="true">
          <defs>
            <marker
              id="ab-arrow"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
              markerUnits="userSpaceOnUse"
            >
              <path d="M0 0 L10 5 L0 10 Z" fill="#f7e3ba80" />
            </marker>
          </defs>

          {/* Cajas de agrupación */}
          <rect
            x={CORE_BOX.x}
            y={CORE_BOX.y}
            width={CORE_BOX.w}
            height={CORE_BOX.h}
            rx={10}
            className={styles.groupBox}
          />
          <text x={CORE_BOX.x + CORE_BOX.w / 2} y={CORE_BOX.y + 12} textAnchor="middle" className={styles.boxLabel}>
            Servicios Core
          </text>
          <text x={CORE_BOX.x + CORE_BOX.w / 2} y={CORE_BOX.y + 22} textAnchor="middle" className={styles.boxLabel}>
            e Infraestructura
          </text>

          <rect
            x={API_BOX.x}
            y={API_BOX.y}
            width={API_BOX.w}
            height={API_BOX.h}
            rx={10}
            className={styles.groupBox}
          />
          <text x={API_BOX.x + API_BOX.w / 2} y={API_BOX.y + 85} textAnchor="middle" className={styles.boxLabel}>
            APIs Externas (Fuentes de Datos)
          </text>

          {/* Contenedor Next.js con barrera cliente / servidor */}
          <rect
            x={HUB_BOX.x}
            y={HUB_BOX.y}
            width={HUB_BOX.w}
            height={HUB_BOX.h}
            rx={12}
            className={styles.hubBox}
          />
          <rect
            x={FRONTEND_BOX.x}
            y={FRONTEND_BOX.y}
            width={FRONTEND_BOX.w}
            height={FRONTEND_BOX.h}
            rx={7}
            className={styles.zoneFrontend}
          />
          <rect
            x={API_ROUTES_BOX.x}
            y={API_ROUTES_BOX.y}
            width={API_ROUTES_BOX.w}
            height={API_ROUTES_BOX.h}
            rx={7}
            className={styles.zoneApiRoutes}
          />
          <line
            x1={FRONTEND_BOX.x + 6}
            y1={141}
            x2={FRONTEND_BOX.x + FRONTEND_BOX.w - 6}
            y2={141}
            className={styles.divider}
          />
          <text x={190} y={121} textAnchor="middle" className={styles.zoneLabelFrontend}>
            Frontend (React)
          </text>
          <text x={190} y={165} textAnchor="middle" className={styles.zoneLabelApiRoutes}>
            API Routes (Node)
          </text>

          {/* Beams */}
          {beams.map((beam) => (
            <g key={beam.id}>
              <path
                d={beam.d}
                pathLength={100}
                strokeWidth={1.8}
                vectorEffect="non-scaling-stroke"
                className={styles.spoke}
                markerEnd="url(#ab-arrow)"
                markerStart={beam.bidirectional ? "url(#ab-arrow)" : undefined}
              />
              <path
                d={beam.d}
                pathLength={100}
                strokeWidth={2}
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
                className={styles.pulse}
                style={
                  {
                    "--beam-delay": `${beam.delay}s`,
                    "--beam-color": beam.color,
                  } as CSSProperties
                }
              />
            </g>
          ))}
        </svg>

        {/* Chip Next.js sobre el borde superior del contenedor */}
        <div
          className={styles.hubChip}
          style={{ left: pct(HUB_CHIP.x, VIEW_W), top: pct(HUB_CHIP.y, VIEW_H) }}
        >
          <img src="/next.svg" alt="Next.js" className={styles.hubLogo} />
        </div>

        {/* UI / Usuario */}
        <div
          className={`${styles.node} ${styles.nodeUi}`}
          style={
            {
              left: pct(UI_NODE.x, VIEW_W),
              top: pct(UI_NODE.y, VIEW_H),
              "--node-color": UI_COLOR,
            } as CSSProperties
          }
          title="UI / Usuario"
        >
          <MonitorIcon className={styles.uiIcon} aria-hidden="true" />
          <span className={styles.srOnly}>Interfaz de usuario</span>
        </div>

        {LEFT_SERVICES.map((node) => (
          <ServiceBadge key={node.id} node={node} kind="core" />
        ))}
        {API_SERVICES.map((node) => (
          <ServiceBadge key={node.id} node={node} kind="api" />
        ))}
      </div>

      <ul className={styles.legend}>
        {allServices.map((node) => (
          <li key={node.id} className={styles.legendItem}>
            <span className={styles.legendDot} style={{ background: node.color } as CSSProperties} />
            {node.label}
          </li>
        ))}
        <li className={styles.legendItem}>
          <span className={styles.legendDot} style={{ background: UI_COLOR } as CSSProperties} />
          UI / Usuario
        </li>
      </ul>
    </div>
  );
}
