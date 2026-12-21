// Requêtes nommées et fichiers .lockiq du Lab (docs/04-lab.md §6.1 à 6.3).
import { invoke } from '@tauri-apps/api/core';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { Dictionary } from '../i18n/fr';
import { type LabWork, workOf } from '../lab/draft';
import { type LockiqError, parseLockiq, serializeLockiq } from '../lab/lockiq';
import {
  cleanName,
  deleteSaved,
  freeName,
  listSaved,
  type SavedEntry,
  saveQuery,
} from '../lab/saved';
import { forAccount, type PortableSpec, type QuerySpec } from '../lab/spec';
import { useAccount, useApp } from './AppContext';
import { type Live, useResource } from './resource';
import { Icon } from './ui/Icon';
import { Section } from './ui/Page';
import { Pending } from './ui/States';
import { appDb } from './useImport';

export function useSaved(): Live<SavedEntry[]> {
  const { accountId } = useAccount();
  return useResource(`saved|${accountId}`, `saved|${accountId}`, async () =>
    listSaved(await appDb(), accountId),
  );
}

/** Codes renvoyés par src-tauri/src/files.rs ou parseLockiq, en message lisible. */
function errorText(t: Dictionary, error: unknown): string {
  const e = t.lab.files.error;
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const le = error as LockiqError;
    if (le.code === 'unsupported') return e.unsupported(le.field);
    if (le.code === 'invalid') return e.invalid(le.path);
    return e[le.code];
  }
  if (error === 'too_large' || error === 'not_utf8') return e[error];
  console.error('fichier', error);
  return e.io;
}

/** Lance une tâche à la fois ; son message, erreur comprise, est annoncé. */
export function useTask() {
  const { t } = useApp();
  const [status, setStatus] = useState('');
  const busy = useRef(false);
  const run = useCallback(
    async (task: () => Promise<string | null>) => {
      if (busy.current) return;
      busy.current = true;
      try {
        const message = await task();
        if (message !== null) setStatus(message);
      } catch (error) {
        setStatus(errorText(t, error));
      } finally {
        busy.current = false;
      }
    },
    [t],
  );
  return { status, run: (task: () => Promise<string | null>) => void run(task) };
}

/** Lit un fichier .lockiq choisi par l'utilisateur et l'enregistre ; rien n'est écrasé. */
export async function importLockiq(
  t: Dictionary,
  accountId: number,
  saved: Live<SavedEntry[]>,
): Promise<{ name: string; work: LabWork } | null> {
  const text = await invoke<string | null>('import_lockiq');
  if (text === null) return null;
  const parsed = parseLockiq(text);
  if (!parsed.ok) throw parsed.error;
  const db = await appDb();
  const taken = new Set((await listSaved(db, accountId)).map((e) => e.name));
  const name = freeName(cleanName(parsed.name) ?? t.lab.files.untitled, taken);
  // La requête s'applique au profil courant : un fichier ne contient jamais de compte.
  const spec = forAccount(parsed.spec, accountId);
  await saveQuery(db, name, spec);
  saved.refresh();
  return { name, work: workOf(name, spec) };
}

/** Nommer, enregistrer et exporter une requête. */
export function QueryFile({
  name,
  onName,
  spec,
}: {
  name: string;
  onName: (name: string) => void;
  spec: QuerySpec | null;
}) {
  const { t } = useApp();
  const f = t.lab.files;
  const saved = useSaved();
  const { status, run } = useTask();
  const id = useId();
  const exists = saved.status === 'ready' && saved.value.some((e) => e.name === name.trim());
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          const clean = cleanName(name);
          if (clean === null) return f.invalidName;
          if (!spec) return null;
          await saveQuery(await appDb(), clean, spec);
          saved.refresh();
          onName(clean);
          return f.saved(clean);
        });
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <input
          id={`${id}-name`}
          aria-label={f.name}
          placeholder={f.name}
          maxLength={80}
          value={name}
          onChange={(e) => onName(e.target.value)}
          className="field-input w-64"
        />
        <button type="submit" className="btn h-9 disabled:opacity-60" disabled={!spec}>
          {exists ? f.replace : f.save}
        </button>
        <button
          type="button"
          className="btn h-9 disabled:opacity-60"
          disabled={!spec}
          onClick={() =>
            run(async () => {
              if (!spec) return null;
              const fileName = cleanName(name) ?? f.untitled;
              const done = await invoke<boolean>('export_file', {
                kind: 'lockiq',
                suggestedName: fileName,
                contents: serializeLockiq(fileName, spec),
              });
              return done ? f.exported : null;
            })
          }
        >
          {f.exportLockiq}
        </button>
        <p role="status" className="text-[13px] text-muted">
          {status}
        </p>
      </div>
    </form>
  );
}

/** Mes requêtes, dans le catalogue du Lab. */
export function SavedList({ describe }: { describe: (spec: PortableSpec) => string }) {
  const { t, open } = useApp();
  const { accountId } = useAccount();
  const f = t.lab.files;
  const saved = useSaved();
  // Suppression en deux temps, sans boîte de dialogue bloquante.
  const [confirming, setConfirming] = useState<number | null>(null);
  useEffect(() => {
    if (confirming === null) return;
    const timer = setTimeout(() => setConfirming(null), 4000);
    return () => clearTimeout(timer);
  }, [confirming]);
  const remove = async (id: number) => {
    if (confirming !== id) return setConfirming(id);
    setConfirming(null);
    await deleteSaved(await appDb(), accountId, id);
    saved.refresh();
  };
  return (
    <Section id="saved-title" title={f.title}>
      {saved.status !== 'ready' ? (
        <Pending t={t} resource={saved} rows={2} />
      ) : saved.value.length === 0 ? (
        <p className="max-w-xl py-4 text-muted">{f.none}</p>
      ) : (
        <ul>
          {saved.value.map(({ id, name, spec }) => (
            <li key={id} className="flex min-h-14 items-center gap-4 border-b border-border">
              {spec ? (
                <button
                  type="button"
                  className="group min-w-0 flex-1 rounded py-2 text-left"
                  onClick={() => open.lab(workOf(name, spec))}
                >
                  <span className="block truncate font-medium group-hover:underline">{name}</span>
                  <span className="block truncate text-[13px] text-muted">{describe(spec)}</span>
                </button>
              ) : (
                <span className="min-w-0 flex-1 truncate text-muted">
                  {name} ({f.unreadable})
                </span>
              )}
              <button
                type="button"
                className="shrink-0 rounded px-1 text-[13px] text-muted underline-offset-4 hover:text-ivory hover:underline"
                aria-label={confirming === id ? f.confirmLabel(name) : f.removeLabel(name)}
                onClick={() => void remove(id)}
              >
                {confirming === id ? f.confirm : f.remove}
              </button>
              {spec && <Icon name="chevronRight" className="size-4 text-muted" />}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
