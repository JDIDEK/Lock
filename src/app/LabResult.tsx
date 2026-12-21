// Résultat d'une requête du Lab : effectifs, courbe quand la dimension a un ordre,
// puis le tableau. Aucune couleur : ces lignes ne sont pas testées.
import { useMemo } from 'react';
import { type LabResult, type LabRow, runQuery } from '../lab/run';
import { type GroupBy, needsOf, type QuerySpec } from '../lab/spec';
import { useAccount, useApp } from './AppContext';
import { num, pct } from './format';
import { LabSeriesChart, ORDERED_DIMS, type OrderedDim } from './LabChart';
import { FEW_MATCHES, KeyIcon, keyLabel } from './labText';
import { useResource } from './resource';
import { Method } from './ui/Page';
import { ShareRail } from './ui/Rail';
import { Notice, Pending } from './ui/States';
import { appDb } from './useImport';

export function ResultView({
  spec,
  onDrill,
}: {
  spec: QuerySpec;
  onDrill: (spec: QuerySpec, row: LabRow) => void;
}) {
  const { t, version } = useApp();
  const { accountId } = useAccount();
  // La requête voyage avec son résultat : pendant un nouveau calcul, l'ancien tableau
  // garde ses propres colonnes.
  const result = useResource(
    `lab|${version}|${JSON.stringify(spec)}`,
    `lab|${accountId}`,
    async () => ({ spec, result: await runQuery(await appDb(), spec) }),
  );
  return (
    <section aria-label={t.lab.result} className="pt-10">
      {result.status !== 'ready' ? (
        <Pending t={t} resource={result} rows={6} />
      ) : (
        <Result {...result.value} onDrill={(row) => onDrill(result.value.spec, row)} />
      )}
    </section>
  );
}

/** Ce qui a été écarté, et pourquoi. */
export function Excluded({ result }: { result: LabResult }) {
  const l = useApp().t.lab;
  return (
    <>
      {result.excludedNoLineup > 0 && ` ${l.excludedNoLineup(num(result.excludedNoLineup))}`}
      {result.excludedNoDetail > 0 && ` ${l.excludedNoDetail(num(result.excludedNoDetail))}`}
    </>
  );
}

function Result({
  spec,
  result,
  onDrill,
}: {
  spec: QuerySpec;
  result: LabResult;
  onDrill: (row: LabRow) => void;
}) {
  const { t, assets } = useApp();
  const l = t.lab;
  const [first] = spec.groupBy;
  const chartDim: OrderedDim | null =
    spec.groupBy.length === 1 ? (ORDERED_DIMS.find((d) => d === first) ?? null) : null;
  const rows = useMemo(
    () =>
      [...result.rows].sort((a, b) =>
        chartDim
          ? (a.keys[0] ?? Number.POSITIVE_INFINITY) - (b.keys[0] ?? Number.POSITIVE_INFINITY)
          : b.matches - a.matches || b.winRate - a.winRate,
      ),
    [result.rows, chartDim],
  );
  const overall = result.overall;
  if (!overall)
    return (
      <Notice title={l.noMatch}>
        {l.noMatchBody}
        <Excluded result={result} />
      </Notice>
    );
  const reference = spec.groupBy.length ? overall.winRate : null;
  const needs = needsOf(spec);
  const multi = spec.groupBy.some((g) => g === 'enemy' || g === 'ally');
  const th = 'h-10 font-normal text-muted';
  return (
    <>
      <p className="pb-4 text-muted" role="status">
        {l.counts(num(result.population), num(result.retained))}
        {spec.groupBy.length > 0 && ` ${l.overall(pct(overall.winRate))}`}
        <Excluded result={result} />
      </p>
      {chartDim && (
        <LabSeriesChart dim={chartDim} rows={rows} reference={reference} onDrill={onDrill} />
      )}
      <table className="w-full border-collapse text-left">
        <caption className="sr-only">{l.result}</caption>
        <thead className="sticky top-0 z-[1] bg-ink">
          <tr>
            {spec.groupBy.map((g) => (
              <th key={g} scope="col" className={`${th} pr-6`}>
                <span className="inline-block first-letter:uppercase">{l.phrases.groupBy[g]}</span>
              </th>
            ))}
            <th scope="col" className={`${th} pr-6 text-right`}>
              {t.meta.col.matches}
            </th>
            <th scope="col" className={`${th} w-[38%] pr-6`}>
              {l.winRate}
            </th>
            <th scope="col" className={`${th} pr-6 text-right whitespace-nowrap`}>
              {t.matches.col.kda}
            </th>
            <th scope="col" className={`${th} text-right whitespace-nowrap`}>
              {l.soulsPerMin}
            </th>
          </tr>
        </thead>
        <tbody>
          {(spec.groupBy.length ? rows : [overall]).map((row) => {
            const few = row.matches < FEW_MATCHES;
            const label = row.keys.map((k, i) =>
              keyLabel(spec.groupBy[i] as GroupBy, k, t, assets),
            );
            return (
              <tr
                key={row.keys.join('|') || 'all'}
                className={`h-11 border-t border-border hover:bg-surface ${few ? 'text-muted' : ''}`}
              >
                {label.map((text, i) => (
                  <th
                    key={spec.groupBy[i]}
                    scope="row"
                    className="pr-6 font-normal whitespace-nowrap"
                  >
                    <span className="flex items-center gap-3">
                      <KeyIcon
                        g={spec.groupBy[i] as GroupBy}
                        k={row.keys[i] ?? null}
                        assets={assets}
                      />
                      <span className={few ? '' : 'font-medium'}>
                        <span className="inline-block first-letter:uppercase">{text}</span>
                      </span>
                    </span>
                  </th>
                ))}
                <td className="pr-6 text-right">
                  <button
                    type="button"
                    onClick={() => onDrill(row)}
                    className="rounded underline decoration-border-strong underline-offset-4 hover:decoration-ivory"
                    aria-label={l.openMatches(num(row.matches), label.join(', ') || l.allRetained)}
                  >
                    {num(row.matches)}
                  </button>
                </td>
                <td className="pr-6">
                  <RateCell row={row} reference={reference} />
                </td>
                <td className="pr-6 text-right whitespace-nowrap">
                  {num(row.kills, 1)} / {num(row.deaths, 1)} / {num(row.assists, 1)}
                  <span className="sr-only">{`, ${l.kda} ${num(row.kda, 2)}`}</span>
                </td>
                <td className="text-right">{num(row.soulsPerMin)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {spec.groupBy.length > 0 && (
        <p className="pt-3 text-[13px] text-muted">
          {l.legend} {l.fewMatches(String(FEW_MATCHES))}
        </p>
      )}
      {needs.items && <Caveat>{l.itemBias}</Caveat>}
      {needs.leads && <Caveat>{l.leadBias}</Caveat>}
      <div className="pt-8">
        <Method title={t.meta.methodTitle}>
          <p>{l.method}</p>
          {multi && <p>{l.multiCount}</p>}
          {needs.session && <p>{l.sessionRule}</p>}
        </Method>
      </div>
    </>
  );
}

/** Taux, intervalle de Wilson écrit et dessiné. */
export function RateCell({ row, reference }: { row: LabRow; reference: number | null }) {
  const { t } = useApp();
  return (
    <span className="flex items-center gap-4">
      <span className="w-11 shrink-0 text-right font-medium">{pct(row.winRate)}</span>
      <ShareRail
        value={row.winRate}
        low={row.low}
        high={row.high}
        reference={reference}
        className="flex-1"
      />
      <span className="w-24 shrink-0 text-[13px] whitespace-nowrap text-muted">
        {t.lab.range(num(100 * row.low), num(100 * row.high))}
      </span>
    </span>
  );
}

export function Caveat({ children }: { children: string }) {
  return <p className="mt-5 max-w-3xl border-l-2 border-copper pl-4">{children}</p>;
}
