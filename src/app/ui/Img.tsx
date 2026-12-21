// Image servie par l'API ou par Steam. Hors ligne ou lien mort, elle laisse place à
// `fallback` au lieu de l'icône d'image cassée du navigateur.
import { type ImgHTMLAttributes, type ReactNode, useState } from 'react';

/** Adresses en échec : une liste de 100 portraits n'essaie qu'une fois chacune. */
const broken = new Set<string>();
globalThis.addEventListener?.('online', () => broken.clear());

/** L'adresse tant qu'elle répond, puis null ; `onError` est à poser sur l'image. */
export function useImage(src: string | null | undefined): {
  src: string | null;
  onError: () => void;
} {
  const [, redraw] = useState(0);
  return {
    src: src && !broken.has(src) ? src : null,
    onError: () => {
      if (src) broken.add(src);
      redraw((n) => n + 1);
    },
  };
}

export function Img({
  src,
  alt,
  fallback = null,
  ...props
}: Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'alt' | 'onError'> & {
  src: string | null | undefined;
  alt: string;
  fallback?: ReactNode;
}) {
  const image = useImage(src);
  if (!image.src) return fallback;
  return <img {...props} src={image.src} alt={alt} onError={image.onError} />;
}
