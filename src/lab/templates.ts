// Questions prêtes à poser (docs/13 §8). Chacune ouvre une requête ordinaire,
// modifiable et enregistrable : le catalogue n'a aucun calcul à lui.
import type { MatchRow } from '../matches/data';
import { type Draft, type DraftCondition, emptyDraft, type LabWork, newCondition } from './draft';

export const TEMPLATES = [
  'enemies',
  'allies',
  'lead',
  'losses',
  'position',
  'duration',
  'patch',
  'deaths',
  'item',
  'weeks',
] as const;
export type TemplateKey = (typeof TEMPLATES)[number];

export interface TemplateContext {
  now: number;
  /** Date du dernier gros patch, si elle est connue. */
  patch: number | null;
  /** Mes matchs, pour choisir un seuil qui a du sens pour moi. */
  rows: readonly MatchRow[];
  /** Objet acheté dans environ un match sur deux : les deux groupes sont alors comparables en taille. */
  item: number | null;
}

const draft = (over: Partial<Draft>): Draft => ({ ...emptyDraft(), ...over });
const single = (a: Draft): LabWork => ({ a, b: null, names: { a: '', b: '' } });
const versus = (a: Draft, b: Draft): LabWork => ({ a, b, names: { a: '', b: '' } });
const having = (over: Partial<DraftCondition> & Pick<DraftCondition, 'kind'>) => ({
  ...newCondition(over.kind),
  ...over,
});

/** Troisième quartile de mes morts : « les matchs où je meurs le plus ». */
export function deathsThreshold(rows: readonly MatchRow[]): number | null {
  const deaths = rows.map((r) => r.deaths).sort((a, b) => a - b);
  return deaths.length < 4 ? null : (deaths[Math.floor(deaths.length * 0.75)] ?? null);
}

/** La question, ou `null` si elle ne peut pas être posée avec ces données. */
export function fromTemplate(key: TemplateKey, ctx: TemplateContext): LabWork | null {
  switch (key) {
    case 'enemies':
      return single(draft({ groupBy: ['enemy', ''] }));
    case 'allies':
      return single(draft({ groupBy: ['ally', ''] }));
    case 'lead':
      return single(draft({ groupBy: ['lead_9', ''] }));
    case 'losses':
      return single(draft({ groupBy: ['losses_before', ''] }));
    case 'position':
      return single(draft({ groupBy: ['session_position', ''] }));
    case 'duration':
      return single(draft({ groupBy: ['duration', ''] }));
    case 'weeks':
      return single(draft({ lastN: '200', groupBy: ['week', ''] }));
    case 'patch': {
      if (ctx.patch === null || ctx.patch >= ctx.now) return null;
      // Même durée avant et après : le reste de l'historique a connu d'autres patchs.
      const before = ctx.patch - (ctx.now - ctx.patch);
      return versus(
        draft({ from: ctx.patch, groupBy: ['', ''] }),
        draft({ from: before, to: ctx.patch - 1, groupBy: ['', ''] }),
      );
    }
    case 'deaths': {
      const limit = deathsThreshold(ctx.rows);
      if (limit === null || limit <= 0) return null;
      return single(
        draft({
          conditions: [
            having({ kind: 'number', field: 'deaths', op: 'gt', value: String(limit - 1) }),
          ],
          groupBy: ['hero', ''],
        }),
      );
    }
    case 'item': {
      if (ctx.item === null) return null;
      const side = (negate: boolean) =>
        draft({
          conditions: [having({ kind: 'item', item: ctx.item, negate })],
          groupBy: ['', ''],
        });
      return versus(side(false), side(true));
    }
  }
}
