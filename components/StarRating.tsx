// components/StarRating.tsx
// 5 estrellas con soporte de medias estrellas.
// Rating se guarda como entero 0-10 (cada estrella = 2 pts, media = 1 pt).
// value={null} → sin puntuar (todas vacías).

import { useState, type CSSProperties } from 'react';
import styles from './StarRating.module.css';

interface Props {
  value: number | null;          // 0-10, null = sin rating
  onChange?: (val: number) => void;
  size?: 'sm' | 'md' | 'lg';
  readOnly?: boolean;
  accentColor?: string;          // color de estrella (default #f7e3ba)
}

const FONT_SIZES = { sm: '1rem', md: '1.4rem', lg: '2rem' };

export default function StarRating({
  value,
  onChange,
  size = 'md',
  readOnly = false,
  accentColor = '#f7e3ba',
}: Props) {
  const [hoverVal, setHoverVal] = useState<number | null>(null);
  const display = hoverVal ?? value ?? 0;

  const starHit = (starIdx: number, half: 'left' | 'right') => {
    if (readOnly) return;
    const val = starIdx * 2 + (half === 'left' ? 1 : 2);
    setHoverVal(val);
  };

  const starLeave = () => setHoverVal(null);

  const starClick = (starIdx: number, half: 'left' | 'right') => {
    if (readOnly || !onChange) return;
    const val = starIdx * 2 + (half === 'left' ? 1 : 2);
    onChange(val);
  };

  const starDisplay = (idx: number): { filled: number; half: boolean } => {
    // idx = 0..4, cada estrella = 2 pts
    const starMin = idx * 2 + 1; // 1, 3, 5, 7, 9
    const starMax = idx * 2 + 2; // 2, 4, 6, 8, 10
    if (display >= starMax) return { filled: 2, half: false };  // ★ llena
    if (display >= starMin) return { filled: 1, half: true };   // media
    return { filled: 0, half: false };                           // vacía
  };

  const fontSize = FONT_SIZES[size];

  return (
    <div
      className={styles.root}
      style={{
        "--star-size": fontSize,
        "--star-accent": accentColor,
      } as CSSProperties}
    >
      {[0, 1, 2, 3, 4].map(idx => {
        const { filled, half } = starDisplay(idx);
        return (
          <span
            key={idx}
            className={readOnly ? `${styles.star} ${styles.starReadOnly}` : styles.star}
            onMouseLeave={starLeave}
          >
            {/* Hit areas (left/right) */}
            {!readOnly && (
              <>
                <span
                  onMouseEnter={() => starHit(idx, 'left')}
                  onClick={() => starClick(idx, 'left')}
                  className={styles.hitLeft}
                />
                <span
                  onMouseEnter={() => starHit(idx, 'right')}
                  onClick={() => starClick(idx, 'right')}
                  className={styles.hitRight}
                />
              </>
            )}
            {/* Empty star (background) — centrado con flex */}
            <span className={styles.starEmpty}>
              ★
            </span>
            {/* Filled star (clipped) — centrado con flex */}
            <span
              className={`${styles.starFilled} ${
                filled === 0
                  ? styles.clipEmpty
                  : half
                    ? styles.clipHalf
                    : styles.clipFull
              }`}
            >
              ★
            </span>
          </span>
        );
      })}
    </div>
  );
}
