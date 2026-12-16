// Fichier .lockiq (docs/04-lab.md §6.2) : une question à partager, jamais de
// compte ni de résultat. Entrée hostile : taille, JSON et schéma strict vérifiés.
import { z } from 'zod';
import { METHOD_VERSION, READABLE_METHOD_VERSIONS } from '../stats/core';
import { NAME_MAX } from './saved';
import { type PortableSpec, portableSpec, type QuerySpec, toPortable } from './spec';

/** Même plafond que le côté Rust (src-tauri/src/files.rs). */
export const LOCKIQ_MAX_BYTES = 64 * 1024;

const lockiqFile = z.strictObject({
  format: z.literal('lockiq'),
  formatVersion: z.literal(1),
  kind: z.literal('query'),
  name: z.string().max(NAME_MAX),
  methodVersion: z.enum(READABLE_METHOD_VERSIONS),
  spec: portableSpec,
});

export function serializeLockiq(name: string, spec: QuerySpec): string {
  const file: z.infer<typeof lockiqFile> = {
    format: 'lockiq',
    formatVersion: 1,
    kind: 'query',
    name,
    methodVersion: METHOD_VERSION,
    spec: toPortable(spec),
  };
  return `${JSON.stringify(file, null, 2)}\n`;
}

export type LockiqError =
  | { code: 'too_large' }
  | { code: 'not_json' }
  | { code: 'not_lockiq' }
  | { code: 'unsupported'; field: string }
  | { code: 'invalid'; path: string };

export type LockiqParse =
  | { ok: true; name: string; spec: PortableSpec }
  | { ok: false; error: LockiqError };

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Valide un fichier .lockiq. Le message d'erreur décrit le problème, jamais le contenu. */
export function parseLockiq(text: string): LockiqParse {
  if (new TextEncoder().encode(text).length > LOCKIQ_MAX_BYTES) {
    return { ok: false, error: { code: 'too_large' } };
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: { code: 'not_json' } };
  }
  if (!isRecord(data) || data.format !== 'lockiq') {
    return { ok: false, error: { code: 'not_lockiq' } };
  }
  for (const field of ['formatVersion', 'kind'] as const) {
    const expected = { formatVersion: 1, kind: 'query' }[field];
    if (data[field] !== expected) return { ok: false, error: { code: 'unsupported', field } };
  }
  if (!(READABLE_METHOD_VERSIONS as readonly unknown[]).includes(data.methodVersion)) {
    return { ok: false, error: { code: 'unsupported', field: 'methodVersion' } };
  }
  const parsed = lockiqFile.safeParse(data);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const keys = issue && 'keys' in issue && Array.isArray(issue.keys) ? issue.keys : [];
    const path = [...(issue?.path ?? []), ...keys.slice(0, 1)].map(String).join('.');
    return { ok: false, error: { code: 'invalid', path: path || '(racine)' } };
  }
  return { ok: true, name: parsed.data.name, spec: parsed.data.spec };
}
