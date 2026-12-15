// Requêtes nommées, fichiers .lockiq et export CSV du Lab (docs/04-lab.md §6.1 à 6.3).
import { invoke } from '@tauri-apps/api/core';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { Dictionary } from '../i18n/fr';
import { labCsv } from '../lab/csv';
import { type Draft, fromSpec } from '../lab/draft';
import { type LockiqError, parseLockiq, serializeLockiq } from '../lab/lockiq';
import { runQuery } from '../lab/run';
import {
  cleanName,
  deleteSaved,
  freeName,
  listSaved,
  type SavedEntry,
  saveQuery,
} from '../lab/saved';
import { forAccount, type GroupBy, type QuerySpec } from '../lab/spec';
import { appDb } from './useImport';

export interface Saved {
  entries: SavedEntry[];
  reload: () => Promise<SavedEntry[]>;
}

export function useSaved(accountId: number): Saved {
  const [entries, setEntries] = useState<SavedEntry[]>([]);
  const reload = useCallback(async () => {
    const list = await listSaved(await appDb(), accountId);
    setEntries(list);
    return list;
  }, [accountId]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { entries, reload };
}

const button =
  'rounded border border-border-strong px-3 py-1.5 text-sm transition-colors duration-150 hover:bg-surface disabled:opacity-60';
const link =
  'rounded text-sm text-muted underline decoration-border-strong underline-offset-4 transition-colors duration-150 hover:text-ivory hover:decoration-ivory disabled:opacity-60';

export function SavedList({
  t,
  saved,
  accountId,
  onOpen,
}: {
  t: Dictionary;
  saved: Saved;
  accountId: number;
  onOpen: (name: string, draft: Draft) => void;
}) {
  // Suppression en deux temps, sans boîte de dialogue bloquante.
  const [confirming, setConfirming] = useState<number | null>(null);
  useEffect(() => {
    if (confirming === null) return;
    const timer = setTimeout(() => setConfirming(null), 4000);
    return () => clearTimeout(timer);
  }, [confirming]);
  const id = useId();

  return (
    <section aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`} className="text-sm font-medium">
        {t.lab.files.title}
      </h3>
      {saved.entries.length === 0 ? (
        <p className="mt-1 text-xs text-muted">{t.lab.files.none}</p>
      ) : (
        <ul className="mt-2 max-h-48 overflow-y-auto">
          {saved.entries.map((e) => (
            <li
              key={e.id}
              className="flex items-center justify-between gap-2 border-t border-border py-1"
            >
              {e.spec ? (
                <button
                  type="button"
                  className="min-w-0 truncate rounded px-1 text-left text-sm hover:text-jade"
                  aria-label={t.lab.files.open(e.name)}
                  onClick={() => e.spec && onOpen(e.name, fromSpec(forAccount(e.spec, accountId)))}
                >
                  {e.name}
                </button>
              ) : (
                <span className="min-w-0 truncate px-1 text-sm text-muted">
                  {e.name} ({t.lab.files.unreadable})
                </span>
              )}
              <button
                type="button"
                className="shrink-0 rounded px-1 text-xs text-muted hover:text-ivory"
                aria-label={
                  confirming === e.id
                    ? t.lab.files.confirmLabel(e.name)
                    : t.lab.files.removeLabel(e.name)
                }
                onClick={async () => {
                  if (confirming !== e.id) return setConfirming(e.id);
                  setConfirming(null);
                  await deleteSaved(await appDb(), accountId, e.id);
                  await saved.reload();
                }}
              >
                {confirming === e.id ? t.lab.files.confirm : t.lab.files.remove}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export interface CsvSource {
  spec: QuerySpec;
  sentence: string;
  keyLabel: (g: GroupBy, k: number | null) => string;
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
  return e.io;
}

export function LabToolbar({
  t,
  saved,
  accountId,
  name,
  onName,
  spec,
  csv,
  comparing,
  onToggleCompare,
  onImported,
}: {
  t: Dictionary;
  saved: Saved;
  accountId: number;
  name: string;
  onName: (name: string) => void;
  spec: QuerySpec | null;
  csv: CsvSource | null;
  comparing: boolean;
  onToggleCompare: () => void;
  onImported: (name: string, draft: Draft) => void;
}) {
  const id = useId();
  const [status, setStatus] = useState('');
  const busy = useRef(false);
  const exists = saved.entries.some((e) => e.name === name.trim());
  const run = async (task: () => Promise<string | null>) => {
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
  };
  const fileName = () => cleanName(name) ?? t.lab.files.untitled;

  return (
    <div>
      <form
        className="flex flex-wrap items-end gap-x-3 gap-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            const clean = cleanName(name);
            if (clean === null) return t.lab.files.invalidName;
            if (!spec) return null;
            await saveQuery(await appDb(), clean, spec);
            await saved.reload();
            onName(clean);
            return t.lab.files.saved(clean);
          });
        }}
      >
        <div>
          <label htmlFor={`${id}-name`} className="block text-xs text-muted">
            {t.lab.files.name}
          </label>
          <input
            id={`${id}-name`}
            maxLength={80}
            value={name}
            onChange={(e) => onName(e.target.value)}
            className="mt-1 w-56 rounded border border-border-strong bg-surface px-2 py-1.5 text-sm text-ivory"
          />
        </div>
        <button type="submit" className={button} disabled={!spec}>
          {exists ? t.lab.files.replace : t.lab.files.save}
        </button>
        <button
          type="button"
          className={`${button} ml-auto aria-pressed:border-jade aria-pressed:text-jade`}
          aria-pressed={comparing}
          onClick={onToggleCompare}
        >
          {comparing ? t.lab.stopCompare : t.lab.compare}
        </button>
      </form>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
        <button
          type="button"
          className={link}
          disabled={!spec}
          onClick={() =>
            void run(async () => {
              if (!spec) return null;
              const done = await invoke<boolean>('export_file', {
                kind: 'lockiq',
                suggestedName: fileName(),
                contents: serializeLockiq(fileName(), spec),
              });
              return done ? t.lab.files.exported : null;
            })
          }
        >
          {t.lab.files.exportLockiq}
        </button>
        <button
          type="button"
          className={link}
          onClick={() =>
            void run(async () => {
              const text = await invoke<string | null>('import_lockiq');
              if (text === null) return null;
              const parsed = parseLockiq(text);
              if (!parsed.ok) throw parsed.error;
              const taken = new Set(saved.entries.map((e) => e.name));
              const imported = freeName(cleanName(parsed.name) ?? t.lab.files.untitled, taken);
              // L'import n'écrase rien et s'applique au profil courant.
              const full = forAccount(parsed.spec, accountId);
              await saveQuery(await appDb(), imported, full);
              await saved.reload();
              onImported(imported, fromSpec(full));
              return t.lab.files.imported(imported);
            })
          }
        >
          {t.lab.files.importLockiq}
        </button>
        {csv && (
          <button
            type="button"
            className={link}
            onClick={() =>
              void run(async () => {
                // Recalculé ici : le fichier correspond exactement à la requête exportée.
                const result = await runQuery(await appDb(), csv.spec);
                const done = await invoke<boolean>('export_file', {
                  kind: 'csv',
                  suggestedName: fileName(),
                  contents: labCsv(result, {
                    sentence: csv.sentence,
                    groupBy: csv.spec.groupBy,
                    keyLabel: csv.keyLabel,
                    exportedAt: new Date(),
                  }),
                });
                return done ? t.lab.files.exported : null;
              })
            }
          >
            {t.lab.files.exportCsv}
          </button>
        )}
      </div>
      <p role="status" className="mt-2 min-h-5 text-sm text-muted">
        {status}
      </p>
    </div>
  );
}
