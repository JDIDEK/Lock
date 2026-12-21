// Période d'analyse partagée par toutes les vues : un chiffre de la Vue
// d'ensemble et le même chiffre dans un dossier de héros portent sur les mêmes matchs.
import { lastBigPatch } from '../meta/patches';

export type Period = 7 | 30 | 90 | 'patch' | 'all';
export const PERIODS: readonly Period[] = [7, 30, 90, 'patch', 'all'];
export const DEFAULT_PERIOD: Period = 90;

/**
 * Plafond des calculs qui dépendent d'une référence de population : une par mois
 * et par palier, 1 à 3 s chacune. « Tout » s'y arrête à 180 jours, et l'écran le dit.
 */
export const REFERENCE_MAX_DAYS = 180;

const DAY = 86_400;

/** Début en secondes Unix ; `null` si aucun gros patch n'est connu (jamais en ligne). */
export function periodStart(
  period: Period,
  nowSec: number,
  patches: readonly number[],
): number | null {
  if (period === 'all') return 0;
  if (period === 'patch') return lastBigPatch(patches, nowSec);
  return nowSec - period * DAY;
}

/** Début effectif des calculs avec référence, et s'il a été rapproché. */
export function referenceStart(since: number, nowSec: number): { since: number; capped: boolean } {
  const floor = nowSec - REFERENCE_MAX_DAYS * DAY;
  return since < floor ? { since: floor, capped: true } : { since, capped: false };
}

export const isPeriod = (v: unknown): v is Period => PERIODS.includes(v as Period);
