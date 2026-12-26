// components/settings/ListSubtabBar.tsx
// Barra de sub-pestañas reutilizable para la navegación de dos niveles en ajustes.
// Recibe las pestañas, la clave activa y un handler onChange. Se usa tanto para
// las secciones principales (Perfil | Audiovisuales | Juegos) como para las
// sub-pestañas por lista (Wishlist | Vista | Bloqueos, Wishlist | Ya jugados | Bloqueos).

"use client";

import React from "react";
import styles from "./ListSubtabBar.module.css";

interface ListSubtabBarProps<K extends string> {
  tabs: { key: K; label: string }[];
  active: K;
  onChange: (key: K) => void;
}

export default function ListSubtabBar<K extends string>({ tabs, active, onChange }: ListSubtabBarProps<K>) {
  return (
    <div className={styles.bar}>
      {tabs.map((t) => (
        <button key={t.key} onClick={() => onChange(t.key)}
          className={`${styles.tab}${active === t.key ? ` ${styles.active}` : ""}`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}