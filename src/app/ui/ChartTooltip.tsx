// Infobulle de graphique (docs/09 §3) : placée près du point actif, retournée
// avant de sortir du cadre. Le texte équivalent est lu par une région aria-live
// tenue par le graphique ; l'infobulle elle-même est visuelle.
import type { ReactNode } from 'react';

const W = 220;

export function ChartTooltip({
  x,
  y,
  width,
  children,
}: {
  /** Point actif, en pixels dans le conteneur `relative` du graphique. */
  x: number;
  y: number;
  /** Largeur du conteneur, pour retourner l'infobulle à gauche si besoin. */
  width: number;
  children: ReactNode;
}) {
  const left = x + 14 + W > width ? Math.max(0, x - 14 - W) : x + 14;
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute z-10 rounded-lg border border-border bg-elevated px-3 py-2 text-xs shadow-[0_8px_24px_rgb(0_0_0/0.45)]"
      style={{ left, top: Math.max(0, y - 18), width: W }}
    >
      {children}
    </div>
  );
}

/**
 * Index actif d'un graphique navigable au clavier : flèches, Début, Fin.
 * Renvoie le nouvel index, ou null si la touche ne concerne pas le graphique.
 */
export function chartKey(key: string, index: number | null, count: number): number | null {
  if (count === 0) return null;
  const at = index ?? count - 1;
  switch (key) {
    case 'ArrowLeft':
    case 'ArrowDown':
      return Math.max(0, at - 1);
    case 'ArrowRight':
    case 'ArrowUp':
      return Math.min(count - 1, at + 1);
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}
