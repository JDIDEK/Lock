// Passes 1 et 2 de l'import (ADR 0003, révisée par le spike). Chaque passe :
// télécharge, valide élément par élément, normalise, écrit en lot atomique et
// consigne les rejets. Aucune reprise ici : la file d'import s'en charge.
import { ApiError, type ApiResponse, apiGet, type Fetch, type Params } from '../api/client';
import {
  type BulkMatch,
  bulkMatch,
  historyEntry,
  matchDetail,
  matchKey,
  parseEach,
  type Rejected,
} from '../api/schemas';
import type { Db } from '../db/client';
import { ingestReject, type JOB_KINDS } from '../db/schema';
import { toTimeline } from '../timeline/timeline';
import {
  fromBulkPlayers,
  fromBulkSelf,
  fromDetail,
  fromHistory,
  NormalizeError,
} from './normalize';
import { storeBulkPlayers, storeBulkSelf, storeDetail, storeHistory } from './store';

export interface PassReport {
  received: number;
  stored: number;
  rejected: Rejected[];
  costBytes: number | null;
}

export interface PassContext {
  db: Db;
  accountId: number;
  now: () => number;
  fetch?: Fetch;
  signal?: AbortSignal;
}

/**
 * Taille d'une tranche de la passe 2. Mesuré le 14/12/2026 (compléments du
 * spike) : 100 matchs ≈ 9 s, 250 ≈ 18 s, 500 → 504 de Cloudflare après 22 s,
 * 1 000 → 504. On garde un facteur 2 sous ce délai.
 */
export const BULK_LIMIT = 100;

const nowS = (ctx: PassContext) => Math.floor(ctx.now() / 1000);

function get(ctx: PassContext, path: string, params: Params = {}): Promise<ApiResponse> {
  return apiGet(path, params, {
    ...(ctx.fetch ? { fetch: ctx.fetch } : {}),
    ...(ctx.signal ? { signal: ctx.signal } : {}),
  });
}

/** Normalise chaque élément ; une règle de données non respectée devient un rejet. */
function normalizeEach<T, R>(
  valid: T[],
  keyOf: (item: T) => string,
  fn: (item: T) => R,
): { rows: R[]; rejected: Rejected[] } {
  const rows: R[] = [];
  const rejected: Rejected[] = [];
  valid.forEach((item, index) => {
    try {
      rows.push(fn(item));
    } catch (error) {
      if (!(error instanceof NormalizeError)) throw error;
      rejected.push({ index, key: keyOf(item), reason: error.message });
    }
  });
  return { rows, rejected };
}

async function logRejects(
  ctx: PassContext,
  kind: (typeof JOB_KINDS)[number],
  rejected: Rejected[],
): Promise<void> {
  if (rejected.length === 0) return;
  const at = nowS(ctx);
  await ctx.db
    .insert(ingestReject)
    .values(
      rejected.map((r) => ({ accountId: ctx.accountId, kind, key: r.key, reason: r.reason, at })),
    );
}

/** Passe 1 : historique complet tel que stocké par l'API. */
export async function runHistoryPass(ctx: PassContext): Promise<PassReport> {
  const response = await get(ctx, `/v1/players/${ctx.accountId}/match-history`);
  const parsed = parseEach(historyEntry, response.body, matchKey);
  const mine = parsed.valid.filter((entry) => entry.account_id === ctx.accountId);
  const foreign = parsed.valid.length - mine.length;
  const { rows, rejected } = normalizeEach(
    mine,
    (e) => String(e.match_id),
    (e) => fromHistory(e, nowS(ctx)),
  );
  const allRejected = [
    ...parsed.rejected,
    ...rejected,
    ...(foreign > 0
      ? [{ index: -1, key: '*', reason: `${foreign} entrées d'un autre compte ignorées` }]
      : []),
  ];
  await storeHistory(ctx.db, rows);
  await logRejects(ctx, 'history', allRejected);
  return {
    received: Array.isArray(response.body) ? response.body.length : 0,
    stored: rows.length,
    rejected: allRejected,
    costBytes: response.costBytes,
  };
}

/** Tranche de matchs de la passe 2, bornée par identifiant (inclusif). */
export interface MatchRange {
  minMatchId?: number | null;
  maxMatchId?: number | null;
  limit?: number;
}

const rangeParams = (range: MatchRange): Params => ({
  min_match_id: range.minMatchId ?? undefined,
  max_match_id: range.maxMatchId ?? undefined,
  limit: range.limit ?? BULK_LIMIT,
  order_by: 'match_id',
  order_direction: 'desc',
});

async function fetchBulk(
  ctx: PassContext,
  range: MatchRange,
  extra: Params,
): Promise<{ response: ApiResponse; valid: BulkMatch[]; rejected: Rejected[] }> {
  let response: ApiResponse;
  try {
    response = await get(ctx, '/v1/matches/metadata', {
      account_ids: ctx.accountId,
      ...rangeParams(range),
      ...extra,
    });
  } catch (error) {
    // Tranche vide (aucun nouveau match depuis la dernière synchro) : l'API répond
    // 404 « No matches found » au lieu d'une liste vide (constaté le 15/12/2026).
    if (!(error instanceof ApiError && error.status === 404)) throw error;
    response = { body: [], costBytes: null, cacheStatus: null };
  }
  const parsed = parseEach(bulkMatch, response.body, matchKey);
  return { response, ...parsed };
}

/**
 * Passe 2a : composition des 12 joueurs et bans (≈ 280 Mo de budget mesuré).
 * Renvoie aussi le plus petit identifiant reçu, pour enchaîner la tranche suivante.
 */
export async function runBulkPlayersPass(
  ctx: PassContext,
  range: MatchRange = {},
): Promise<PassReport & { oldestMatchId: number | null; full: boolean }> {
  const { response, valid, rejected } = await fetchBulk(ctx, range, {
    only_filtered_players: false,
    include_player_info: true,
  });
  const normalized = normalizeEach(
    valid,
    (m) => String(m.match_id),
    (m) => fromBulkPlayers(m, nowS(ctx)),
  );
  const allRejected = [...rejected, ...normalized.rejected];
  await storeBulkPlayers(ctx.db, normalized.rows);
  await logRejects(ctx, 'bulk_players', allRejected);
  return {
    received: Array.isArray(response.body) ? response.body.length : 0,
    stored: normalized.rows.length,
    rejected: allRejected,
    costBytes: response.costBytes,
    oldestMatchId: valid.length ? Math.min(...valid.map((m) => m.match_id)) : null,
    full: Array.isArray(response.body) && response.body.length >= (range.limit ?? BULK_LIMIT),
  };
}

/** Passe 2b : mes objets et statistiques finales (≈ 940 Mo de budget mesuré). */
export async function runBulkSelfPass(
  ctx: PassContext,
  range: MatchRange = {},
): Promise<PassReport & { oldestMatchId: number | null; full: boolean }> {
  const { response, valid, rejected } = await fetchBulk(ctx, range, {
    only_filtered_players: true,
    // Sans `include_player_info`, les joueurs n'ont ni héros ni K/D/A : constaté
    // sur l'API réelle (404 rejets sur 404), l'option est donc obligatoire.
    include_player_info: true,
    include_player_items: true,
    include_player_final_stats: true,
  });
  const normalized = normalizeEach(
    valid,
    (m) => String(m.match_id),
    (m) => fromBulkSelf(m, ctx.accountId, nowS(ctx)),
  );
  const allRejected = [...rejected, ...normalized.rejected];
  await storeBulkSelf(ctx.db, ctx.accountId, normalized.rows);
  await logRejects(ctx, 'bulk_self', allRejected);
  return {
    received: Array.isArray(response.body) ? response.body.length : 0,
    stored: normalized.rows.length,
    rejected: allRejected,
    costBytes: response.costBytes,
    oldestMatchId: valid.length ? Math.min(...valid.map((m) => m.match_id)) : null,
    full: Array.isArray(response.body) && response.body.length >= (range.limit ?? BULK_LIMIT),
  };
}

/** Passe 3 : détail d'un match, sans jamais déclencher de requête vers Steam. */
export async function runDetailPass(ctx: PassContext, matchId: number): Promise<PassReport> {
  const response = await get(ctx, `/v1/matches/${matchId}/metadata`, { disable_steam: true });
  const parsed = matchDetail.safeParse(response.body);
  let rejected: Rejected[] = [];
  let stored = 0;
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    rejected = [
      {
        index: 0,
        key: String(matchId),
        reason: issue ? `${issue.path.join('.')} : ${issue.message}` : 'invalide',
      },
    ];
  } else {
    try {
      await storeDetail(
        ctx.db,
        ctx.accountId,
        matchId,
        fromDetail(parsed.data, ctx.accountId),
        toTimeline(response.body),
      );
      stored = 1;
    } catch (error) {
      if (!(error instanceof NormalizeError)) throw error;
      rejected = [{ index: 0, key: String(matchId), reason: error.message }];
    }
  }
  await logRejects(ctx, 'detail', rejected);
  return { received: 1, stored, rejected, costBytes: response.costBytes };
}
