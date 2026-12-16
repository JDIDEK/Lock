// Couleur de palier lisible (docs/08 §3) : la couleur officielle de l'API,
// éclaircie vers le blanc jusqu'au contraste 3:1 sur le fond (WCAG 1.4.11),
// sans changer de teinte.

type Rgb = readonly [number, number, number];

const parse = (hex: string): Rgb => [
  Number.parseInt(hex.slice(1, 3), 16),
  Number.parseInt(hex.slice(3, 5), 16),
  Number.parseInt(hex.slice(5, 7), 16),
];

const channel = (c: number) => {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};

const luminance = ([r, g, b]: Rgb) =>
  0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);

export function contrast(a: string, b: string): number {
  const la = luminance(parse(a));
  const lb = luminance(parse(b));
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const hex = (rgb: Rgb) =>
  `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`;

/** Plus petit mélange vers le blanc qui atteint `ratio` sur `background`. */
/** Fonds de l'application, en clair pour les calculs de contraste. */
export const INK = '#0b0c0f';
export const SURFACE = '#121418';

export function legibleColor(color: string, background = INK, ratio = 3): string {
  const base = parse(color);
  for (let k = 0; k <= 100; k++) {
    const t = k / 100;
    const mixed = hex(base.map((c) => c + (255 - c) * t) as unknown as Rgb);
    if (contrast(mixed, background) >= ratio) return mixed;
  }
  return '#ffffff';
}
