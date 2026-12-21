// Courbe de rang de la saison, avec sa fenêtre et ses infobulles.
import { useState } from 'react';
import type { RankPoint } from '../overview/rank';
import { ordinalScale, pointsScale } from '../overview/rankScale';
import { useApp } from './AppContext';
import { date, num, signed } from './format';
import { Section } from './ui/Page';
import { RankChart } from './ui/RankChart';
import { Segmented } from './ui/Segmented';
import { legibleColor } from './ui/tierColor';
import { type RankInfo, useRankLabels } from './useRank';

type Span = '30' | '90' | 'all';

export function RankPanel({ info, className }: { info: RankInfo; className?: string }) {
  const { t, assets, patches, now, heroName, open } = useApp();
  const [span, setSpan] = useState<Span>('all');
  const { division, label } = useRankLabels(info);
  const { season } = info;
  const full = season?.points ?? info.history;
  const curve = span === 'all' ? full : full.filter((p) => p.t >= now - Number(span) * 86_400);
  const scale =
    season && curve.length >= 2
      ? pointsScale(curve as (RankPoint & { points: number })[], season.season.subRankXp)
      : ordinalScale(curve.length ? curve : [{ t: 0, badge: 11 }]);
  const outcome = (o: RankPoint['outcome']) =>
    o === 'win' ? t.matches.outcome.win : o === 'loss' ? t.matches.outcome.loss : '';
  const hero = (p: RankPoint) => (p.heroId === undefined ? '' : heroName(p.heroId));
  const gain = (p: RankPoint) =>
    p.points !== undefined && p.delta != null
      ? t.overview.pointsMatch(signed(p.delta), division(p.points).text)
      : null;
  const [first, last] = [curve[0], curve.at(-1)];
  return (
    <Section
      id="rank-chart-title"
      title={season ? t.overview.rankHistoryPoints : t.overview.rankHistory}
      className={className ?? ''}
      actions={
        full.length >= 2 && (
          <Segmented
            label={t.overview.rankZoom}
            hideLabel
            small
            value={span}
            options={[
              { value: '30', label: t.period.short[30] },
              { value: '90', label: t.period.short[90] },
              { value: 'all', label: season ? t.overview.rankSeason : t.period.short.all },
            ]}
            onChange={setSpan}
          />
        )
      }
    >
      {first && last && curve.length >= 2 ? (
        <div className="pt-4">
          <RankChart
            points={curve}
            scale={scale}
            tierName={(tier) => assets.ranks.get(tier) ?? String(tier)}
            emblem={(tier) => assets.emblems.get(tier)}
            color={(tier) => {
              const c = assets.tierColors.get(tier);
              return c ? legibleColor(c) : undefined;
            }}
            dateLabel={(s) => date(s, 'medium')}
            patches={patches}
            patchLabel={t.common.patchShort}
            onSelect={(p) => {
              if (p.matchId !== undefined) open.match(p.matchId);
            }}
            label={(season ? t.overview.rankChartPoints : t.overview.rankChart)(
              num(curve.length),
              label(first),
              label(last),
            )}
            tooltip={(p) => (
              <>
                <p className="flex justify-between gap-3">
                  <span className="font-medium">{label(p)}</span>
                  <span className="text-muted">{date(p.t)}</span>
                </p>
                {gain(p) && <p className="mt-0.5">{gain(p)}</p>}
                <p className="mt-1 flex justify-between gap-3">
                  <span className="truncate text-muted">{hero(p)}</span>
                  <span className={p.outcome === 'win' ? 'text-jade' : 'text-rose'}>
                    {outcome(p.outcome)}
                  </span>
                </p>
              </>
            )}
            describe={(p) =>
              [date(p.t, 'medium'), label(p), gain(p), hero(p), outcome(p.outcome)]
                .filter(Boolean)
                .join(', ')
            }
          />
        </div>
      ) : (
        <p className="py-5 text-muted">{t.overview.rankFew}</p>
      )}
    </Section>
  );
}
