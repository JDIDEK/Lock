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
      <dl className="panel mt-4 space-y-2 border-l-2 border-l-ivory px-5 py-4">
        {(
          [
            ['A', sentenceA],
            ['B', sentenceB],
          ] as const
        ).map(([x, s]) => (
          <div key={x} className="flex items-baseline gap-3">
            <dt className="field-label mb-0 w-20 shrink-0">{t.lab.cohort(x)}</dt>
            <dd className="text-lg font-medium">{s}</dd>
          </div>
        ))}
      </dl>
      {comparison && (
        <>
          <Verdict t={t} comparison={comparison} />
          <div className="panel mt-4 overflow-x-auto px-4 py-2">
            <table className="w-full border-collapse text-left">
              <caption className="sr-only">{t.lab.cmp.caption}</caption>
              <thead className="text-muted">
                <tr className="border-b border-border">
                  <th scope="col" className="py-2 pr-3 font-normal">
                    <span className="sr-only">{t.lab.cohort('')}</span>
                  </th>
                  <th scope="col" className="py-2 pr-3 text-right font-normal">
                    {t.lab.cmp.retained}
                  </th>
                  <th scope="col" className="py-2 pr-3 text-right font-normal whitespace-nowrap">
                    {t.lab.winRate}
                  </th>
                  <th scope="col" className="py-2 pr-3 font-normal">
                    <span className="sr-only">{t.meta.col.chart}</span>
                    <RateAxis width={RATE_W} />
                  </th>
                  <th scope="col" className="py-2 pr-3 text-right font-normal">
                    {t.matches.col.kda}
                  </th>
                  <th scope="col" className="py-2 pr-3 text-right font-normal">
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
                    <tr key={c} className="border-b border-border-subtle last:border-b-0">
                      <th scope="row" className="py-2.5 pr-3 font-normal whitespace-nowrap">
                        {t.lab.cohort(c.toUpperCase())}
                      </th>
                      <td className="py-2.5 pr-3 text-right">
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
                      <td className="py-2.5 pr-3 text-right whitespace-nowrap">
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
                      <td className="py-2.5 pr-3">
                        {o && <RateBar row={o} reference={null} width={RATE_W} ticks />}
                      </td>
                      <td className="py-2.5 pr-3 text-right whitespace-nowrap">
                        {o
                          ? `${num(o.kills, 1)} / ${num(o.deaths, 1)} / ${num(o.assists, 1)}`
                          : '–'}
                      </td>
                      <td className="py-2.5 pr-3 text-right">{o ? num(o.kda, 2) : '–'}</td>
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
          <p className="mt-4 max-w-3xl text-sm text-muted">{t.lab.cmp.method}</p>
        </>
      )}
    </>
  );
}

/** Demi-largeur minimale de l'échelle de l'écart, en points : évite de grossir un petit écart. */
const MIN_SPAN = 0.2;
const VERDICT_W = 320;

/**
 * Écart A − B : le chiffre, son intervalle et une barre centrée sur 0.
 * Pas de couleur : un intervalle qui exclut 0 n'est pas un Signal (aucune
 * correction de tests multiples ici), il est seulement écrit comme tel.
 */
function Verdict({ t, comparison }: { t: Dictionary; comparison: Comparison }) {
  const d = comparison.difference;
  const text =
    comparison.overlap > 0
      ? t.lab.cmp.overlap(num(comparison.overlap))
      : d
        ? t.lab.cmp.difference(points(d.diff), points(d.low), points(d.high))
        : t.lab.cmp.empty;
  if (!d || comparison.overlap > 0) {
    return (
      <p className="panel mt-4 px-5 py-4 text-muted" role="status">
        {text}
      </p>
    );
  }
  const span = Math.max(MIN_SPAN, Math.abs(d.low), Math.abs(d.high)) * 1.1;
  const x = (v: number) => ((v + span) / (2 * span)) * VERDICT_W;
  const excludesZero = d.low > 0 || d.high < 0;
  return (
    <section className="panel mt-4 grid gap-4 px-5 py-4 @xl:grid-cols-[auto_1fr] @xl:items-center @xl:gap-8">
      <div>
        <h3 className="field-label">{t.lab.cmp.diffLabel}</h3>
        <p className="text-[30px] leading-none font-semibold tabular-nums">
          {points(d.diff)}
          <span className="ml-1 text-base font-normal text-muted">{t.lab.cmp.pts}</span>
        </p>
        <p className="mt-2 text-sm text-muted tabular-nums">
          {t.lab.cmp.ci(points(d.low), points(d.high))}
        </p>
      </div>
      <div>
        <svg
          width={VERDICT_W}
          height={44}
          viewBox={`0 0 ${VERDICT_W} 44`}
          aria-hidden="true"
          style={{ maxWidth: '100%', height: 'auto' }}
        >
          <line x1={0} x2={VERDICT_W} y1={16} y2={16} className="stroke-border-strong" />
          <line x1={x(0)} x2={x(0)} y1={4} y2={28} className="stroke-muted" strokeDasharray="3 3" />
          <rect
            x={x(d.low)}
            width={Math.max(2, x(d.high) - x(d.low))}
            y={11}
            height={10}
            rx={3}
            className="fill-raised stroke-ivory"
          />
          <circle cx={x(d.diff)} cy={16} r={5} className="fill-ivory" />
          <text x={x(0)} y={41} textAnchor="middle" className="fill-muted text-[11px]">
            0
          </text>
          <text x={2} y={41} className="fill-faint text-[11px]">
            {t.lab.cmp.bBetter}
          </text>
          <text x={VERDICT_W - 2} y={41} textAnchor="end" className="fill-faint text-[11px]">
            {t.lab.cmp.aBetter}
          </text>
        </svg>
        <p className="mt-2 text-sm" role="status">
          <span className="sr-only">{text} </span>
          {excludesZero ? t.lab.cmp.excludesZero : t.lab.cmp.includesZero}
        </p>
      </div>
    </section>
  );
}
