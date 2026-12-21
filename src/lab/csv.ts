// Export CSV d'un résultat du Lab (docs/04-lab.md §6.3) : RFC 4180, point décimal,
// définition en tête, cellules texte protégées contre les formules.
import { METHOD_VERSION } from '../stats/core';
import type { LabResult } from './run';
import type { GroupBy } from './spec';

/** Une cellule texte qui commence par l'un de ces caractères serait lue comme une formule. */
const FORMULA_START = /^[=+\-@\t\r]/;

export function csvText(value: string): string {
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

const num = (v: number, digits = 4) =>
  Number.isFinite(v) ? String(Number(v.toFixed(digits))) : '';

export interface CsvContext {
  sentence: string;
  groupBy: readonly GroupBy[];
  /** Libellé lisible d'une valeur de regroupement. */
  keyLabel: (dim: GroupBy, key: number | null) => string;
  exportedAt: Date;
}

export function labCsv(result: LabResult, ctx: CsvContext): string {
  const meta = [
    ['query', ctx.sentence],
    ['population', String(result.population)],
    ['excluded_no_lineup', String(result.excludedNoLineup)],
    ['excluded_no_detail', String(result.excludedNoDetail)],
    ['retained', String(result.retained)],
    ['method_version', METHOD_VERSION],
    ['interval', 'wilson_95'],
    ['exported_at', ctx.exportedAt.toISOString()],
  ].map(([k, v]) => `# ${k}: ${(v ?? '').replace(/[\r\n]+/g, ' ')}`);
  const header = [
    ...ctx.groupBy.flatMap((g) => [g, `${g}_key`]),
    'matches',
    'wins',
    'win_rate',
    'ci_low',
    'ci_high',
    'kills_avg',
    'deaths_avg',
    'assists_avg',
    'kda',
    'souls_per_min',
  ];
  const lines = result.rows.map((r) =>
    [
      ...ctx.groupBy.flatMap((g, i) => {
        const key = r.keys[i] ?? null;
        return [csvText(ctx.keyLabel(g, key)), key === null ? '' : String(key)];
      }),
      String(r.matches),
      String(r.wins),
      num(r.winRate),
      num(r.low),
      num(r.high),
      num(r.kills, 2),
      num(r.deaths, 2),
      num(r.assists, 2),
      num(r.kda, 3),
      num(r.soulsPerMin, 1),
    ].join(','),
  );
  // BOM : Excel lit alors les accents correctement.
  return `﻿${[...meta, header.join(','), ...lines].join('\r\n')}\r\n`;
}
