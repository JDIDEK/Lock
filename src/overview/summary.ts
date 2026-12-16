// Résumés de la vue d'ensemble (docs/06 §5). Purs et testés.
import { NORMAL_GAME_MODE } from '../ingest/normalize';
import type { MatchRow } from '../matches/data';

/** Les N derniers matchs du mode normal terminés par une victoire ou une défaite. */
export function recentDecided(rows: readonly MatchRow[], n: number): MatchRow[] {
  const out: MatchRow[] = [];
  for (const r of rows) {
    if (out.length >= n) break;
    if (r.gameMode === NORMAL_GAME_MODE && (r.outcome === 'win' || r.outcome === 'loss'))
      out.push(r);
  }
  return out;
}

/**
 * Badge médian des matchs (badges inconnus ignorés) : « niveau de vos matchs ».
 * Médiane basse pour un effectif pair, pour rester un badge qui existe.
 */
export function medianBadge(rows: readonly { averageBadge: number | null }[]): number | null {
  const badges = rows
    .map((r) => r.averageBadge)
    .filter((b): b is number => b !== null && b > 0)
    .sort((a, b) => a - b);
  if (badges.length === 0) return null;
  return badges[Math.floor((badges.length - 1) / 2)] ?? null;
}
