// Débit et reprises (ADR 0004 §6). Tout est pur et piloté par une horloge
// injectée, pour être testé sans attendre.
import type { ApiErrorKind } from '../api/client';

/** Au plus `limit` événements sur toute fenêtre glissante de `windowMs`. */
export class SlidingWindow {
  private readonly events: number[] = [];

  constructor(
    readonly limit: number,
    readonly windowMs: number,
  ) {}

  /** Délai avant qu'un nouvel événement soit permis (0 = tout de suite). */
  waitMs(now: number): number {
    this.prune(now);
    if (this.events.length < this.limit) return 0;
    const oldest = this.events[0] ?? now;
    return Math.max(0, oldest + this.windowMs - now);
  }

  record(now: number): void {
    this.prune(now);
    this.events.push(now);
  }

  private prune(now: number): void {
    while (this.events.length > 0 && (this.events[0] ?? 0) <= now - this.windowMs)
      this.events.shift();
  }
}

/**
 * Budget du quota analytique, compté en octets compressés lus × le multiplicateur
 * de la route. On s'interdit de dépasser une fraction du quota de l'IP, pour
 * laisser de la marge aux autres usages de la même connexion.
 */
export class CostBudget {
  private readonly spent: { at: number; bytes: number }[] = [];

  constructor(
    readonly limitBytes: number,
    readonly windowMs: number,
  ) {}

  used(now: number): number {
    while (this.spent.length > 0 && (this.spent[0]?.at ?? 0) <= now - this.windowMs)
      this.spent.shift();
    return this.spent.reduce((sum, s) => sum + s.bytes, 0);
  }

  /**
   * Délai avant de pouvoir dépenser `estimate` octets. Une requête plus chère que
   * le budget entier attend une fenêtre vide plutôt que d'être bloquée pour toujours.
   */
  waitMs(now: number, estimate: number): number {
    if (this.used(now) + estimate <= this.limitBytes || this.spent.length === 0) return 0;
    let remaining = this.used(now) + estimate - this.limitBytes;
    for (const s of this.spent) {
      remaining -= s.bytes;
      if (remaining <= 0) return Math.max(0, s.at + this.windowMs - now);
    }
    const last = this.spent.at(-1);
    return last ? Math.max(0, last.at + this.windowMs - now) : 0;
  }

  record(now: number, bytes: number): void {
    this.spent.push({ at: now, bytes });
  }
}

const MB = 1_000_000;

/** Quotas publiés par l'API pour les routes analytiques, par IP. */
export const ANALYTICS_QUOTA = { perMinute: 26_000 * MB, perHour: 65_000 * MB };
/** Multiplicateur de coût de `/v1/matches/metadata` (spec). */
export const BULK_COST_MULTIPLIER = 2.7;
/** Part du quota que l'import s'autorise. */
export const QUOTA_SHARE = 0.5;
/** Estimation prudente avant de connaître le coût réel : 0,9 Mo par match demandé (mesuré). */
export const estimateBulkBytes = (limit: number) => limit * 0.9 * MB * BULK_COST_MULTIPLIER;

export type RetryDecision =
  | { action: 'retry'; delayMs: number }
  | { action: 'shrink' } // 504 sur un lot : réduire la tranche
  | { action: 'fail'; reason: string };

export const MAX_ATTEMPTS = 5;
/** Le délestage n'est pas une panne : on patiente plus longtemps avant d'abandonner. */
export const MAX_THROTTLED_ATTEMPTS = 20;

/**
 * Que faire après une erreur. `attempts` compte les essais déjà faits, celui-ci
 * compris. `random` vaut entre 0 et 1 (aléa pour étaler les reprises).
 */
export function decideRetry(input: {
  kind: ApiErrorKind;
  retryAfterS: number | null;
  attempts: number;
  shrinkable: boolean;
  random: number;
}): RetryDecision {
  const { kind, attempts, random } = input;
  switch (kind) {
    case 'rate_limited':
    case 'unavailable':
      if (attempts >= MAX_THROTTLED_ATTEMPTS)
        return { action: 'fail', reason: `${kind} persistant` };
      return { action: 'retry', delayMs: ((input.retryAfterS ?? 1) + random * 0.5) * 1000 };
    case 'too_heavy':
      // 504 : relancer la même requête échoue pendant plusieurs minutes (spec).
      return input.shrinkable
        ? { action: 'shrink' }
        : { action: 'fail', reason: 'requête trop lourde (504)' };
    case 'network':
      // Dans la webview, un 504 de Cloudflare arrive sans en-tête CORS : fetch
      // échoue comme une coupure réseau (constaté le 14/12/2026). Pour une
      // tranche réductible, on traite donc l'échec comme une requête trop lourde.
      if (input.shrinkable) return { action: 'shrink' };
      return backoff('network', attempts, random);
    case 'server':
    case 'invalid_body':
      return backoff(kind, attempts, random);
    case 'client':
    case 'offline':
      return { action: 'fail', reason: 'requête refusée (4xx)' };
  }
}

/** Attente exponentielle avec gigue : 1, 2, 4, 8 s, puis échec. */
function backoff(kind: ApiErrorKind, attempts: number, random: number): RetryDecision {
  if (attempts >= MAX_ATTEMPTS)
    return { action: 'fail', reason: `${kind} après ${attempts} essais` };
  const base = 1000 * 2 ** (attempts - 1);
  return { action: 'retry', delayMs: base * (0.5 + random) };
}
