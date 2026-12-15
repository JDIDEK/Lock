// Requêtes nommées du Data Lab (docs/04-lab.md §6.1) : propres à un profil,
// revalidées à chaque lecture.
import { and, asc, eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { savedQuery } from '../db/schema';
import { METHOD_VERSION } from '../stats/core';
import { forAccount, type PortableSpec, portableSpec, type QuerySpec, toPortable } from './spec';

export const NAME_MAX = 80;

export interface SavedEntry {
  id: number;
  name: string;
  /** `null` : contenu illisible (version future ou abîmée), seulement supprimable. */
  spec: PortableSpec | null;
  updatedAt: number;
}

/** Nom propre ou `null` s'il est vide, trop long ou contient des caractères de contrôle. */
export function cleanName(raw: string): string | null {
  const name = raw.trim();
  if (name.length === 0 || name.length > NAME_MAX) return null;
  // biome-ignore lint/suspicious/noControlCharactersInRegex: on refuse justement ces caractères.
  if (/[\u0000-\u001f\u007f]/.test(name)) return null;
  return name;
}

/** Premier nom libre : « Nom », puis « Nom (2) », « Nom (3) »… */
export function freeName(name: string, taken: ReadonlySet<string>): string {
  if (!taken.has(name)) return name;
  for (let i = 2; ; i++) {
    const suffix = ` (${i})`;
    const candidate = `${name.slice(0, NAME_MAX - suffix.length)}${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
}

function parseStored(text: string): PortableSpec | null {
  try {
    const parsed = portableSpec.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function listSaved(db: Db, accountId: number): Promise<SavedEntry[]> {
  const rows = await db
    .select({
      id: savedQuery.id,
      name: savedQuery.name,
      spec: savedQuery.spec,
      updatedAt: savedQuery.updatedAt,
    })
    .from(savedQuery)
    .where(eq(savedQuery.accountId, accountId))
    .orderBy(asc(savedQuery.name));
  return rows.map((r) => ({ ...r, spec: parseStored(r.spec) }));
}

/** Enregistre ou remplace la requête de ce nom pour ce profil. Le compte n'est pas stocké dans la spec. */
export async function saveQuery(
  db: Db,
  name: string,
  spec: QuerySpec,
  now = Math.floor(Date.now() / 1000),
): Promise<void> {
  const clean = cleanName(name);
  if (clean === null) throw new Error('nom invalide');
  const text = JSON.stringify(toPortable(spec));
  await db
    .insert(savedQuery)
    .values({
      accountId: spec.population.accountId,
      name: clean,
      spec: text,
      methodVersion: METHOD_VERSION,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [savedQuery.accountId, savedQuery.name],
      set: { spec: text, methodVersion: METHOD_VERSION, updatedAt: now },
    });
}

export async function deleteSaved(db: Db, accountId: number, id: number): Promise<void> {
  await db
    .delete(savedQuery)
    .where(and(eq(savedQuery.accountId, accountId), eq(savedQuery.id, id)));
}

/** Requête enregistrée appliquée au profil courant. */
export const loadSaved = (entry: SavedEntry & { spec: PortableSpec }, accountId: number) =>
  forAccount(entry.spec, accountId);
