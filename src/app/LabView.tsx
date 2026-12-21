// Data Lab (docs/04, docs/13 §8) : un catalogue de questions prêtes, puis la requête
// ouverte, modifiable. La phrase en titre est écrite depuis la requête elle-même.
import { invoke } from '@tauri-apps/api/core';
import { useMemo, useState } from 'react';
import { loadPurchases } from '../builds/compute';
import { labCsv } from '../lab/csv';
import { type Draft, emptyDraft, type LabWork, toSpec } from '../lab/draft';
import { matchIdsOf, runQuery } from '../lab/run';
import { cleanName } from '../lab/saved';
import type { GroupBy, QuerySpec } from '../lab/spec';
import { fromTemplate, TEMPLATES } from '../lab/templates';
import { lastBigPatch } from '../meta/patches';
import { isDecided } from '../overview/heroes';
import { useAccount, useApp } from './AppContext';
import { CohortHeading, CompareView } from './LabCompare';
import { importLockiq, QueryFile, SavedList, useSaved, useTask } from './LabFiles';
import { QueryEditor } from './LabQuery';
import { ResultView } from './LabResult';
import { keyLabel, useDescribe } from './labText';
import type { Place } from './navigation';
import { useResource } from './resource';
import { Icon } from './ui/Icon';
import { LinkButton, PageHeader, Section } from './ui/Page';
import { appDb } from './useImport';

/** Dernière question ouverte : le catalogue propose d'y revenir. */
let last: { accountId: number; work: LabWork } | null = null;

const blank = (): LabWork => ({
  a: { ...emptyDraft(), groupBy: ['hero', ''] },
  b: null,
  names: { a: '', b: '' },
});

export default function LabView({ place }: { place: Place }) {
  const { accountId } = useAccount();
  if (place.lab) last = { accountId, work: place.lab };
  return place.lab ? (
    <Workspace work={place.lab} />
  ) : (
    <Library resume={last?.accountId === accountId ? last.work : null} />
  );
}

function Library({ resume }: { resume: LabWork | null }) {
  const { t, open, matches, patches, now, version } = useApp();
  const { accountId } = useAccount();
  const l = t.lab;
  const describe = useDescribe();
  const saved = useSaved();
  const { status, run } = useTask();
  const purchases = useResource(`purchases|${version}`, `purchases|${accountId}`, async () =>
    loadPurchases(await appDb(), accountId, 0),
  );
  const context = useMemo(() => {
    const rows = matches.status === 'ready' ? matches.value.filter(isDecided) : [];
    const counts = new Map<number, number>();
    if (purchases.status === 'ready')
      for (const p of purchases.value) counts.set(p.itemId, (counts.get(p.itemId) ?? 0) + 1);
    const half = rows.filter((r) => r.hasItems).length / 2;
    const item = [...counts]
      .filter(([, n]) => n >= 10)
      .sort((a, b) => Math.abs(a[1] - half) - Math.abs(b[1] - half))[0]?.[0];
    return { now, patch: lastBigPatch(patches, now), rows, item: item ?? null };
  }, [matches, purchases, patches, now]);
  const resumed = resume && toSpec(resume.a, accountId);
  return (
    <>
      <PageHeader
        title={t.nav.lab}
        subtitle={t.views.lab}
        actions={
          <>
            <button
              type="button"
              className="btn h-9"
              onClick={() =>
                run(async () => {
                  const done = await importLockiq(t, accountId, saved);
                  if (done) open.lab(done.work);
                  return done ? l.files.imported(done.name) : null;
                })
              }
            >
              {l.files.importLockiq}
            </button>
            <button type="button" className="btn h-9" onClick={() => open.lab(blank())}>
              <Icon name="plus" className="size-3.5" />
              {l.blank}
            </button>
          </>
        }
      />
      <p role="status" className="text-[13px] text-muted empty:hidden">
        {status}
      </p>
      <div className="space-y-12">
        {resume && resumed && (
          <p className="text-muted">
            {l.resume}{' '}
            <LinkButton onClick={() => open.lab(resume)} icon={null} className="text-sm">
              {describe(resumed).replace(/\.$/, '')}
            </LinkButton>
          </p>
        )}
        <Section id="questions-title" title={l.questions} hint={l.questionsHint}>
          <ul className="grid gap-x-14 lg:grid-cols-2">
            {TEMPLATES.map((key) => {
              const work = fromTemplate(key, context);
              const text = l.templates[key];
              return (
                <li key={key} className="border-b border-border">
                  <button
                    type="button"
                    disabled={!work}
                    onClick={() => work && open.lab(work)}
                    className="group flex min-h-16 w-full items-center gap-4 rounded py-2.5 text-left disabled:cursor-default"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-medium group-enabled:group-hover:underline group-disabled:text-muted">
                        {text.title}
                      </span>
                      <span className="block text-[13px] text-muted">
                        {work ? text.hint : l.templateMissing}
                      </span>
                    </span>
                    {work && <Icon name="chevronRight" className="size-4 text-muted" />}
                  </button>
                </li>
              );
            })}
          </ul>
        </Section>
        <SavedList describe={describe} />
      </div>
    </>
  );
}

function Workspace({ work }: { work: LabWork }) {
  const { t, assets, open } = useApp();
  const { accountId } = useAccount();
  const l = t.lab;
  const describe = useDescribe();
  const { status, run } = useTask();
  const [copied, setCopied] = useState(false);
  const specA = useMemo(() => toSpec(work.a, accountId), [work.a, accountId]);
  const specB = useMemo(() => (work.b ? toSpec(work.b, accountId) : null), [work.b, accountId]);
  const set = (patch: Partial<LabWork>) => open.update({ lab: { ...work, ...patch } });
  const sentence = specA ? describe(specA) : '';

  const drill = (spec: QuerySpec, keys: (number | null)[], label: string) =>
    run(async () => {
      open.matches({ ids: await matchIdsOf(await appDb(), spec, keys), label });
      return null;
    });
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(sentence);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      console.error('presse-papiers', error);
    }
  };
  const exportCsv = (spec: QuerySpec) =>
    run(async () => {
      // Recalculé ici : le fichier correspond exactement à la requête exportée.
      const result = await runQuery(await appDb(), spec);
      const done = await invoke<boolean>('export_file', {
        kind: 'csv',
        suggestedName: cleanName(work.names.a) ?? l.files.untitled,
        contents: labCsv(result, {
          sentence,
          groupBy: spec.groupBy,
          keyLabel: (g: GroupBy, k: number | null) => keyLabel(g, k, t, assets),
          exportedAt: new Date(),
        }),
      });
      return done ? l.files.exported : null;
    });
  const compare = () =>
    set({ b: structuredClone(work.a) as Draft, names: { ...work.names, b: '' } });

  return (
    <>
      <button
        type="button"
        onClick={() => open.update({ lab: undefined })}
        className="group mb-3 inline-flex items-center gap-1 rounded text-[13px] text-muted hover:text-ivory"
      >
        <Icon name="back" className="size-3.5" />
        {l.allQuestions}
      </button>
      <header className="flex items-start justify-between gap-8 pb-6">
        <h1
          id="view-title"
          className="max-w-3xl text-[26px] leading-8 font-semibold tracking-[-0.03em] text-pretty"
        >
          {work.b ? l.cmp.title : sentence}
        </h1>
        <div className="flex shrink-0 gap-2">
          {!work.b && specA && (
            <>
              <button
                type="button"
                className="btn h-9"
                onClick={() => void copy()}
                aria-label={copied ? t.common.copied : l.copySentence}
                title={l.copySentence}
              >
                <Icon name={copied ? 'check' : 'copy'} className="size-3.5" />
              </button>
              <button type="button" className="btn h-9" onClick={() => exportCsv(specA)}>
                {l.files.exportCsv}
              </button>
            </>
          )}
          <button
            type="button"
            className="btn h-9"
            onClick={work.b ? () => set({ b: null }) : compare}
          >
            {work.b ? l.stopCompare : l.compare}
          </button>
        </div>
      </header>
      <p role="status" className="pb-3 text-[13px] text-muted empty:hidden">
        {status}
      </p>
      {work.b ? (
        <>
          <div className="grid gap-x-12 gap-y-8 xl:grid-cols-2">
            {(['a', 'b'] as const).map((c) => {
              const draft = work[c];
              const spec = c === 'a' ? specA : specB;
              if (!draft) return null;
              return (
                <section key={c} aria-labelledby={`cohort-${c}`} className="min-w-0">
                  <CohortHeading
                    id={`cohort-${c}`}
                    letter={c.toUpperCase()}
                    sentence={spec ? describe({ ...spec, groupBy: [] }) : ''}
                  />
                  <QueryEditor draft={draft} onChange={(d) => set({ [c]: d })} grouped={false} />
                  <div className="pt-3">
                    <QueryFile
                      name={work.names[c]}
                      onName={(name) => set({ names: { ...work.names, [c]: name } })}
                      spec={spec}
                    />
                  </div>
                </section>
              );
            })}
          </div>
          {specA && specB && (
            <CompareView
              a={specA}
              b={specB}
              onDrill={(c) => {
                const spec = { ...(c === 'a' ? specA : specB), groupBy: [] };
                drill(spec, [], l.cmp.drill(c.toUpperCase(), describe(spec).replace(/\.$/, '')));
              }}
            />
          )}
        </>
      ) : (
        <>
          <QueryEditor draft={work.a} onChange={(a) => set({ a })} grouped />
          <div className="pt-3">
            <QueryFile
              name={work.names.a}
              onName={(a) => set({ names: { ...work.names, a } })}
              spec={specA}
            />
          </div>
          {specA && (
            <ResultView
              spec={specA}
              onDrill={(spec, row) =>
                drill(
                  spec,
                  row.keys,
                  l.drillLabel(
                    describe({ ...spec, groupBy: [] }).replace(/\.$/, ''),
                    row.keys
                      .map((k, i) => keyLabel(spec.groupBy[i] as GroupBy, k, t, assets))
                      .join(', ') || l.allRetained,
                  ),
                )
              }
            />
          )}
        </>
      )}
    </>
  );
}
