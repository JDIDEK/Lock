// Formats communs à toutes les vues, dans la langue de l'interface.
export const locale = () => document.documentElement.lang || undefined;

/** Construire un formateur coûte bien plus cher que l'appliquer : un par langue et précision. */
const numbers = new Map<string, Intl.NumberFormat>();

export const num = (v: number, digits = 0): string => {
  const key = `${locale()}|${digits}`;
  let format = numbers.get(key);
  if (!format) {
    format = new Intl.NumberFormat(locale(), {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
    numbers.set(key, format);
  }
  return format.format(v);
};

/** Percentile à écrire en rang : de 1 à 99, « 0e percentile » n'existe pas. */
export const rank100 = (p: number): string => num(Math.min(99, Math.max(1, Math.round(p))));

/** Nombre signé avec un vrai signe moins ; zéro sans signe. */
export const signed = (v: number, digits = 0): string => {
  const k = 10 ** digits;
  const r = Math.round(v * k) / k;
  return `${r > 0 ? '+' : r < 0 ? '−' : ''}${num(Math.abs(r), digits)}`;
};

const percent = () => (locale()?.startsWith('fr') ? '\u202f%' : '%');
/** Part de 0 à 1. */
export const pct = (v: number, digits = 0): string => `${num(100 * v, digits)}${percent()}`;

/** 12 400 → « 12,4 k » : lisible d'un coup d'œil dans une liste. */
export const compact = (v: number): string =>
  Math.abs(v) >= 1000
    ? `${num(v / 1000, Math.abs(v) >= 100_000 || Math.round(v / 100) % 10 === 0 ? 0 : 1)}\u202fk`
    : num(v);

export const clock = (s: number): string =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

const DATE = {
  short: { day: 'numeric', month: 'short' },
  long: { day: 'numeric', month: 'long', year: 'numeric' },
  medium: { day: 'numeric', month: 'short', year: 'numeric' },
  time: { hour: '2-digit', minute: '2-digit' },
  weekday: { weekday: 'long', day: 'numeric', month: 'long' },
} as const satisfies Record<string, Intl.DateTimeFormatOptions>;

export const date = (seconds: number, style: keyof typeof DATE = 'short'): string =>
  new Date(seconds * 1000).toLocaleString(locale(), DATE[style]);

/** « 1 h 38 » ou « 42 min ». */
export const span = (seconds: number): string => {
  const minutes = Math.round(seconds / 60);
  const h = Math.floor(minutes / 60);
  return h === 0 ? `${minutes} min` : `${h} h ${String(minutes % 60).padStart(2, '0')}`;
};

/** « il y a 3 heures », « hier » : même tournure que le système. */
export function ago(seconds: number, nowSec: number): string {
  const f = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' });
  const s = nowSec - seconds;
  if (s < 3600) return f.format(-Math.max(1, Math.round(s / 60)), 'minute');
  if (s < 86_400) return f.format(-Math.round(s / 3600), 'hour');
  if (s < 45 * 86_400) return f.format(-Math.round(s / 86_400), 'day');
  return f.format(-Math.round(s / (30.4 * 86_400)), 'month');
}
