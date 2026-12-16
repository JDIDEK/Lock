// Comparaison de deux cohortes (docs/04-lab.md §6.4, F17).
import { useEffect, useState } from 'react';
import type { Dictionary } from '../i18n/fr';
import { type Comparison, compareCohorts } from '../lab/compare';
import type { QuerySpec } from '../lab/spec';
import { num, pct, RateAxis, RateBar } from './labShared';
import { appDb } from './useImport';

const memo = new Map<string, Comparison>();
let requestSeq = 0;

/** Même discipline que le résultat simple : réponse obsolète ignorée, mémoire par empreinte. */
export function useComparison(
  a: QuerySpec | null,
  b: QuerySpec | null,
  dataVersion: string,
): Comparison | null {
  const key = a && b ? `${dataVersion}|${JSON.stringify([a, b])}` : null;
  const [result, setResult] = useState<Comparison | null>(() =>
    key ? (memo.get(key) ?? null) : null,
  );
  useEffect(() => {
    // Toute transition (y compris cache ou requête vide) invalide les réponses en vol.
    const id = ++requestSeq;
    if (!a || !b || !key) {
      setResult(null);
      return;
    }
    const hit = memo.get(key);
    if (hit) {
      setResult(hit);
      return;
    }
    void appDb()
      .then((db) => compareCohorts(db, a, b))
      .then((r) => {
        memo.set(key, r);
        if (id === requestSeq) setResult(r);
      });
  }, [key, a, b]);
  return result;
}

const points = (v: number) => {
  const p = 100 * v;
  return `${p > 0 ? '+' : p < 0 ? '−' : ''}${num(Math.abs(p), 1)}`;
};

/** Même largeur que le résultat du Lab, pour lire les deux barres de la même façon. */
const RATE_W = 160;

export function CompareView({
  t,
  sentenceA,
  sentenceB,
  comparison,
  onDrill,
}: {
  t: Dictionary;
  sentenceA: string;
  sentenceB: string;
  comparison: Comparison | null;
  onDrill: (cohort: 'a' | 'b', sentence: string) => void;
}) {
  const rows = comparison
    ? ([
        ['a', comparison.a, sentenceA],
        ['b', comparison.b, sentenceB],
      ] as const)
    : [];
  return (
    <>
      <dl className="mt-6 max-w-3xl space-y-2">
        {(
          [
            ['A', sentenceA],
            ['B', sentenceB],
          ] as const
        ).map(([x, s]) => (
          <div key={x} className="flex gap-3">
            <dt className="shrink-0 text-muted">{t.lab.cohort(x)}</dt>
            <dd className="text-lg">{s}</dd>
          </div>
        ))}
      </dl>
      {comparison && (
        <>
          <div className="mt-6 overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <caption className="sr-only">{t.lab.cmp.caption}</caption>
              <thead className="text-muted">
                <tr className="border-b border-border">
                  <th scope="col" className="py-2 pr-4 font-normal">
                    <span className="sr-only">{t.lab.cohort('')}</span>
                  </th>
                  <th scope="col" className="py-2 pr-4 text-right font-normal">
                    {t.lab.cmp.retained}
                  </th>
                  <th scope="col" className="py-2 pr-4 text-right font-normal whitespace-nowrap">
                    {t.lab.winRate}
                  </th>
                  <th scope="col" className="py-2 pr-4 font-normal">
                    <span className="sr-only">{t.meta.col.chart}</span>
                    <RateAxis width={RATE_W} />
                  </th>
                  <th scope="col" className="py-2 pr-4 text-right font-normal">
                    {t.matches.col.kda}
                  </th>
                  <th scope="col" className="py-2 pr-4 text-right font-normal">
                    {t.lab.kda}
                  </th>
                  <th scope="col" className="py-2 text-right font-normal whitespace-nowrap">
                    {t.lab.soulsPerMin}
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map(([c, r, sentence]) => {
                  const o = r.overall;
                  return (
                    <tr key={c} className="border-b border-border">
                      <th scope="row" className="py-2.5 pr-4 font-normal whitespace-nowrap">
                        {t.lab.cohort(c.toUpperCase())}
                      </th>
                      <td className="py-2.5 pr-4 text-right">
                        <button
                          type="button"
                          onClick={() => onDrill(c, sentence)}
                          className="underline decoration-border-strong underline-offset-4 hover:decoration-ivory"
                          aria-label={t.lab.openMatches(
                            num(r.retained),
                            t.lab.cohort(c.toUpperCase()),
                          )}
                        >
                          {num(r.retained)}
                        </button>
                        <span className="text-muted"> / {num(r.population)}</span>
                      </td>
                      <td className="py-2.5 pr-4 text-right whitespace-nowrap">
                        {o ? (
                          <>
                            <span className="block font-medium">{pct(o.winRate)}</span>
                            <span className="block text-xs text-muted">
                              {pct(o.low)} – {pct(o.high)}
                            </span>
                          </>
                        ) : (
                          '–'
                        )}
                      </td>
                      <td className="py-2.5 pr-4">
                        {o && <RateBar row={o} reference={null} width={RATE_W} ticks />}
                      </td>
                      <td className="py-2.5 pr-4 text-right whitespace-nowrap">
                        {o
                          ? `${num(o.kills, 1)} / ${num(o.deaths, 1)} / ${num(o.assists, 1)}`
                          : '–'}
                      </td>
                      <td className="py-2.5 pr-4 text-right">{o ? num(o.kda, 2) : '–'}</td>
                      <td className="py-2.5 text-right">{o ? num(o.soulsPerMin) : '–'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {rows.map(([c, r]) =>
            r.excludedNoLineup > 0 ? (
              <p key={c} className="mt-2 text-sm text-muted">
                {t.lab.cohort(c.toUpperCase())}, {t.lab.excludedNoLineup(num(r.excludedNoLineup))}
              </p>
            ) : null,
          )}
          <p className="mt-6 max-w-3xl" role="status">
            {comparison.overlap > 0
              ? t.lab.cmp.overlap(num(comparison.overlap))
              : comparison.difference
                ? t.lab.cmp.difference(
                    points(comparison.difference.diff),
                    points(comparison.difference.low),
                    points(comparison.difference.high),
                  )
                : t.lab.cmp.empty}
          </p>
          <p className="mt-4 max-w-3xl text-sm text-muted">{t.lab.cmp.method}</p>
        </>
      )}
    </>
  );
}
