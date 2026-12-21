// Suite de matchs en portraits : trait plein pour une victoire, trait évidé et
// portrait assombri pour une défaite. La forme suffit, la couleur s'y ajoute.
import type { MatchRow } from '../../matches/data';
import { useApp } from '../AppContext';
import { HeroPortrait } from './HeroPortrait';

export function MatchMarks({
  rows,
  size = 'sm',
  className = '',
}: {
  /** Dans l'ordre d'affichage. */
  rows: readonly MatchRow[];
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const { t, assets, heroName, open } = useApp();
  return (
    <ol className={`flex flex-wrap gap-x-1 gap-y-2.5 ${className}`}>
      {rows.map((r) => {
        const win = r.outcome === 'win';
        const loss = r.outcome === 'loss';
        return (
          <li key={r.matchId}>
            <button
              type="button"
              onClick={() => open.match(r.matchId)}
              title={`${heroName(r.heroId)}, ${t.matches.outcome[r.outcome]}, ${r.kills} / ${r.deaths} / ${r.assists}`}
              aria-label={t.overview.openMatch(
                heroName(r.heroId),
                t.matches.outcome[r.outcome],
                `${r.kills}/${r.deaths}/${r.assists}`,
              )}
              className="group block rounded"
            >
              <span className={`block ${loss ? 'opacity-50 group-hover:opacity-100' : ''}`}>
                <HeroPortrait hero={assets.heroes.get(r.heroId)} size={size} />
              </span>
              <span
                aria-hidden="true"
                className={`mt-1 block h-[3px] rounded-full ${
                  win ? 'bg-jade' : loss ? 'border border-rose' : 'bg-border-strong'
                }`}
              />
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** Résultat écrit, avec sa couleur : jamais la couleur seule. */
export function Outcome({ outcome }: { outcome: MatchRow['outcome'] }) {
  const { t } = useApp();
  return (
    <span
      className={outcome === 'win' ? 'text-jade' : outcome === 'loss' ? 'text-rose' : 'text-muted'}
    >
      {t.matches.outcome[outcome]}
    </span>
  );
}
