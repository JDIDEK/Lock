// Comparaison de deux cohortes (docs/04-lab.md §6.4, F17). L'écart n'a pas de couleur :
// un intervalle qui exclut 0 n'est pas un signal, aucune correction n'est faite ici.
import { compareCohorts } from '../lab/compare';
import { needsOf, type QuerySpec } from '../lab/spec';
import { useAccount, useApp } from './AppContext';
import { num } from './format';
import { Caveat, Excluded, RateCell } from './LabResult';
import { useResource } from './resource';
import { DeltaRail } from './ui/DeltaRail';
import { Method } from './ui/Page';
import { Notice, Pending } from './ui/States';
import { appDb } from './useImport';

const points = (v: number) => {
  const p = 100 * v;
  return `${p > 0 ? '+' : p < 0 ? '−' : ''}${num(Math.abs(p), 1)}`;
};
/** Demi-largeur minimale de l'axe, en points : ne grossit pas un petit écart. */
const MIN_AXIS = 20;

export function CohortHeading({
  id,
  letter,
  sentence,
}: {
  id: string;
  letter: string;
  sentence: string;
}) {
  const { t } = useApp();
  return (
    <header className="min-h-20 pb-3">
      <h2 id={id} className="text-[13px] text-muted">
        {t.lab.cohort(letter)}
      </h2>
      <p className="text-[17px] leading-6 font-medium text-pretty">{sentence}</p>
    </header>
  );
}

export function CompareView({
  a,
  b,
  onDrill,
}: {
  a: QuerySpec;
  b: QuerySpec;
  onDrill: (cohort: 'a' | 'b') => void;
}) {
  const { t, version } = useApp();
  const { accountId } = useAccount();
  const l = t.lab;
  const comparison = useResource(
    `lab2|${version}|${JSON.stringify([a, b])}`,
    `lab2|${accountId}`,
    async () => compareCohorts(await appDb(), a, b),
  );
  if (comparison.status !== 'ready')
    return (
      <div className="pt-10">
        <Pending t={t} resource={comparison} rows={3} />
      </div>
    );
  const c = comparison.value;
  const d = c.overlap > 0 ? null : c.difference;
  const items = needsOf(a).items || needsOf(b).items;
  const leads = needsOf(a).leads || needsOf(b).leads;
  const th = 'h-10 font-normal text-muted';
  return (
    <section aria-label={l.cmp.caption} className="pt-12">
      {d ? (
        <div className="grid items-center gap-x-14 gap-y-5 pb-8 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
          <div>
            <p className="text-[22px] leading-8 font-semibold tracking-[-0.025em]" role="status">
              {d.low > 0 || d.high < 0
                ? l.cmp.clear(d.diff > 0 ? 'A' : 'B', num(100 * Math.abs(d.diff), 1))
                : l.cmp.unclear}
            </p>
            <p className="mt-1 text-muted">
              {l.cmp.difference(points(d.diff), points(d.low), points(d.high))}
              {(d.low > 0 || d.high < 0) && ` ${l.cmp.confirm}`}
            </p>
          </div>
          <div>
            <DeltaRail
              value={100 * d.diff}
              low={100 * d.low}
              high={100 * d.high}
              axis={Math.max(MIN_AXIS, 110 * Math.abs(d.low), 110 * Math.abs(d.high))}
            />
            <p aria-hidden="true" className="flex justify-between pt-1 text-[13px] text-muted">
              <span>{l.cmp.bBetter}</span>
              <span>0</span>
              <span>{l.cmp.aBetter}</span>
            </p>
          </div>
        </div>
      ) : (
        <div role="status">
          <Notice title={c.overlap > 0 ? l.cmp.overlapTitle(num(c.overlap)) : l.cmp.empty}>
            {c.overlap > 0 ? l.cmp.overlap : null}
          </Notice>
        </div>
      )}
      <table className="w-full border-collapse text-left">
        <caption className="sr-only">{l.cmp.caption}</caption>
        <thead>
          <tr>
            <th scope="col" className={`${th} pr-6`}>
              {l.cohort('')}
            </th>
            <th scope="col" className={`${th} pr-6 text-right`}>
              {t.meta.col.matches}
            </th>
            <th scope="col" className={`${th} w-[45%] pr-6`}>
              {l.winRate}
            </th>
            <th scope="col" className={`${th} pr-6 text-right`}>
              {t.matches.col.kda}
            </th>
            <th scope="col" className={`${th} text-right`}>
              {l.soulsPerMin}
            </th>
          </tr>
        </thead>
        <tbody>
          {(['a', 'b'] as const).map((key) => {
            const r = c[key];
            const o = r.overall;
            const name = l.cohort(key.toUpperCase());
            return (
              <tr key={key} className="h-12 border-t border-border">
                <th scope="row" className="pr-6 font-medium whitespace-nowrap">
                  {name}
                </th>
                <td className="pr-6 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => onDrill(key)}
                    className="rounded underline decoration-border-strong underline-offset-4 hover:decoration-ivory"
                    aria-label={l.openMatches(num(r.retained), name)}
                  >
                    {num(r.retained)}
                  </button>
                  <span className="text-muted"> {l.outOf(num(r.population))}</span>
                </td>
                <td className="pr-6">{o ? <RateCell row={o} reference={null} /> : '–'}</td>
                <td className="pr-6 text-right whitespace-nowrap">
                  {o ? `${num(o.kills, 1)} / ${num(o.deaths, 1)} / ${num(o.assists, 1)}` : '–'}
                </td>
                <td className="text-right">{o ? num(o.soulsPerMin) : '–'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {(['a', 'b'] as const).map((key) =>
        c[key].excludedNoLineup + c[key].excludedNoDetail > 0 ? (
          <p key={key} className="pt-3 text-[13px] text-muted">
            {l.cohort(key.toUpperCase())}
            {t.common.colon}
            <Excluded result={c[key]} />
          </p>
        ) : null,
      )}
      {items && <Caveat>{l.itemBias}</Caveat>}
      {leads && <Caveat>{l.leadBias}</Caveat>}
      <div className="pt-8">
        <Method title={t.meta.methodTitle}>
          <p>{l.cmp.method}</p>
        </Method>
      </div>
    </section>
  );
}
