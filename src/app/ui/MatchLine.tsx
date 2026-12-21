// Un match en une ligne cliquable : héros, résultat, K/D/A, et le chiffre qui l'a
// fait remonter ici.
import type { ReactNode } from 'react';
import type { MatchRow } from '../../matches/data';
import { useApp } from '../AppContext';
import { date } from '../format';
import { HeroPortrait } from './HeroPortrait';
import { Outcome } from './MatchMarks';

export function MatchLine({ row, aside }: { row: MatchRow; aside?: ReactNode }) {
  const { assets, heroName, open } = useApp();
  return (
    <li className="border-b border-border">
      <button
        type="button"
        onClick={() => open.match(row.matchId)}
        className="group flex w-full items-center gap-3 rounded py-2.5 text-left hover:bg-surface"
      >
        <HeroPortrait hero={assets.heroes.get(row.heroId)} size="md" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium group-hover:underline">
            {heroName(row.heroId)}, {row.kills} / {row.deaths} / {row.assists}
          </span>
          <span className="block text-[13px] text-muted">
            <Outcome outcome={row.outcome} />, {date(row.startTime)}
          </span>
        </span>
        {aside && <span className="shrink-0 text-right text-[13px] text-muted">{aside}</span>}
      </button>
    </li>
  );
}
