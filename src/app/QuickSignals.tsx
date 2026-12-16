// Signaux rapides de la Vue d'ensemble (docs/09 §4) : rien que les Signaux déjà
// validés dans Repères (90 jours, tous héros) et Meta (90 jours), avec un lien vers
// la vue qui les explique. Aucun nouveau calcul : mêmes fonctions, mêmes caches.
import { useEffect, useState } from 'react';
import { loadBenchData, type MetricSummary, summarize } from '../benchmarks/compute';
import type { Dictionary } from '../i18n/fr';
import type { Relation } from '../meta/cells';
import { NO_FILTER } from '../meta/compute';
import { presentMeta } from '../meta/present';
import type { View } from './navigation';
import { HeroPortrait } from './ui/HeroPortrait';
import type { Assets } from './useAssets';
import { appDb } from './useImport';
import { useMeta } from './useMeta';

const DAYS = 90;

export function QuickSignals({
  t,
  accountId,
  version,
  benchVersion,
  assets,
  onOpen,
}: {
  t: Dictionary;
  accountId: number;
  /** Même version de données que la vue Meta, pour partager son cache. */
  version: string;
  benchVersion: string;
  assets: Assets;
  onOpen: (view: View) => void;
}) {
  const bench = useBenchSignals(accountId, benchVersion);
  const enemy = useMetaSignals(accountId, 'enemy', version);
  const ally = useMetaSignals(accountId, 'ally', version);
  const loading = bench === null || enemy === null || ally === null;

  const strong = (bench ?? []).filter((r) => r.pct.median > 50);
  const weak = (bench ?? []).filter((r) => r.pct.median < 50);
  const meta = [
    ...(enemy ?? []).map((r) => ({ ...r, relation: 'enemy' as const })),
    ...(ally ?? []).map((r) => ({ ...r, relation: 'ally' as const })),
  ];
  const none = !loading && strong.length + weak.length + meta.length === 0;

  return (
    <section aria-labelledby="signals-title" className="panel p-5">
      <header className="flex items-baseline justify-between gap-4">
        <h2 id="signals-title" className="text-[15px] font-semibold tracking-[-0.02em]">
          {t.overview.signals}
        </h2>
        <p className="text-xs text-muted">{t.overview.signalsScope(String(DAYS))}</p>
      </header>
      {loading && strong.length + weak.length + meta.length === 0 ? (
        <p className="mt-3 text-sm text-muted" role="status">
          {t.overview.signalsLoading}
        </p>
      ) : none ? (
        <p className="mt-3 max-w-2xl text-sm text-muted">{t.overview.signalsNone}</p>
      ) : (
        <div className="mt-4 grid gap-6 @3xl:grid-cols-3">
          <SignalGroup
            title={t.bench.strengths}
            empty={t.overview.signalsNoneHere}
            link={t.overview.toBenchmarks}
            onLink={() => onOpen('benchmarks')}
          >
            {strong.map((r) => (
              <li key={r.metric} className="flex items-baseline justify-between gap-3">
                <span>
                  <span aria-hidden="true" className="mr-1.5 text-jade">
                    ▲
                  </span>
                  {t.bench.metric[r.metric]}
                </span>
                <span className="text-muted tabular-nums">
                  {t.overview.betterThan(String(Math.round(r.pct.median)))}
                </span>
              </li>
            ))}
          </SignalGroup>
          <SignalGroup
            title={t.bench.weaknesses}
            empty={t.overview.signalsNoneHere}
            link={t.overview.toBenchmarks}
            onLink={() => onOpen('benchmarks')}
          >
            {weak.map((r) => (
              <li key={r.metric} className="flex items-baseline justify-between gap-3">
                <span>
                  <span aria-hidden="true" className="mr-1.5 text-rose">
                    ▼
                  </span>
                  {t.bench.metric[r.metric]}
                </span>
                <span className="text-muted tabular-nums">
                  {t.overview.betterThan(String(Math.round(r.pct.median)))}
                </span>
              </li>
            ))}
          </SignalGroup>
          <SignalGroup
            title={t.overview.metaSignals}
            empty={t.overview.signalsNoneHere}
            link={t.overview.toMeta}
            onLink={() => onOpen('meta')}
          >
            {meta.map((r) => {
              const hero = assets.heroes.get(r.hero);
              return (
                <li key={`${r.relation}-${r.hero}`} className="flex items-center gap-2.5">
                  <HeroPortrait hero={hero} size="sm" />
                  <span className="min-w-0 flex-1 truncate">
                    {hero?.name ?? t.meta.unknownHero(String(r.hero))}
                    <span className="text-muted"> · {t.meta.tabs[r.relation]}</span>
                  </span>
                  <span className={`tabular-nums ${r.delta > 0 ? 'text-jade' : 'text-rose'}`}>
                    <span aria-hidden="true">{r.delta > 0 ? '▲ ' : '▼ '}</span>
                    {t.overview.points(Math.abs(Math.round(r.delta)))}
                  </span>
                </li>
              );
            })}
          </SignalGroup>
        </div>
      )}
    </section>
  );
}

function SignalGroup({
  title,
  empty,
  link,
  onLink,
  children,
}: {
  title: string;
  empty: string;
  link: string;
  onLink: () => void;
  children: React.ReactNode[];
}) {
  return (
    <div className="min-w-0">
      <h3 className="field-label">{title}</h3>
      {children.length === 0 ? (
        <p className="text-sm text-muted">{empty}</p>
      ) : (
        <ul className="space-y-1.5 text-[13px]">{children}</ul>
      )}
      <button
        type="button"
        onClick={onLink}
        className="mt-3 text-xs text-muted underline decoration-border-strong underline-offset-4 hover:text-ivory"
      >
        {link}
      </button>
    </div>
  );
}

/** Signaux de Repères sur 90 jours, tous héros ; null pendant le calcul. */
function useBenchSignals(accountId: number, version: string): MetricSummary[] | null {
  const [rows, setRows] = useState<MetricSummary[] | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: relu quand les données changent.
  useEffect(() => {
    let current = true;
    const now = Date.now();
    appDb()
      .then((db) => loadBenchData(db, accountId, Math.floor(now / 1000) - DAYS * 86_400, { now }))
      .then(
        (data) => current && setRows(summarize(data.points, null).filter((r) => r.signal)),
        () => current && setRows([]),
      );
    return () => {
      current = false;
    };
  }, [accountId, version]);
  return rows;
}

/** Signaux Meta sur 90 jours, sans filtre : le même calcul et le même cache que la vue Meta. */
function useMetaSignals(accountId: number, relation: Relation, version: string) {
  const state = useMeta(accountId, relation, version, 0, DAYS, NO_FILTER);
  if (state.status === 'loading') return null;
  if (state.status !== 'ready') return [];
  return presentMeta(state.result).rows.filter((r) => r.signal);
}
