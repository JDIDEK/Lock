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
