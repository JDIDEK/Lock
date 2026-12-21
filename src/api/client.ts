// Client HTTP de l'API Deadlock (ADR 0004 §2) : `fetch` de la webview, l'API
// autorisant toutes les origines. Ce module ne fait ni reprise ni limitation de
// débit : il classe les réponses, la file d'import décide quoi en faire.

import { isDemoScope } from './scope';

export const API_BASE = 'https://api.deadlock-api.com';

export type ApiErrorKind =
  | 'rate_limited' // 429 : attendre Retry-After
  | 'unavailable' // 503 : délestage, attendre Retry-After
  | 'too_heavy' // 504 : ne jamais relancer à l'identique, réduire la requête
  | 'server' // autres 5xx : reprise exponentielle
  | 'client' // 4xx : échec définitif
  | 'network' // pas de réponse
  | 'offline' // mode démo : aucune requête n'est envoyée
  | 'invalid_body'; // réponse illisible

export class ApiError extends Error {
  constructor(
    readonly kind: ApiErrorKind,
    readonly status: number | null,
    readonly retryAfterS: number | null,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ApiResponse {
  body: unknown;
  /** Coût de la requête pour le quota analytique, en octets compressés lus. */
  costBytes: number | null;
  /** `HIT`, `MISS`, etc. : une réponse en cache ne coûte presque rien. */
  cacheStatus: string | null;
}

export type Params = Record<string, string | number | boolean | undefined>;

export function buildUrl(path: string, params: Params = {}): string {
  const url = new URL(path, API_BASE);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/** `Retry-After` en secondes ou en date HTTP ; `null` si absent ou illisible. */
export function parseRetryAfter(header: string | null, now: number = Date.now()): number | null {
  if (header === null || header.trim() === '') return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return Math.max(0, seconds);
  const date = Date.parse(header);
  return Number.isNaN(date) ? null : Math.max(0, (date - now) / 1000);
}

export function classifyStatus(status: number): ApiErrorKind | null {
  if (status >= 200 && status < 300) return null;
  if (status === 429) return 'rate_limited';
  if (status === 503) return 'unavailable';
  if (status === 504) return 'too_heavy';
  if (status >= 500) return 'server';
  return 'client';
}

export type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

export async function apiGet(
  path: string,
  params: Params = {},
  options: { signal?: AbortSignal; fetch?: Fetch } = {},
): Promise<ApiResponse> {
  if (isDemoScope() && !options.fetch)
    throw new ApiError('offline', null, null, 'aucune requête en mode démo');
  const doFetch = options.fetch ?? fetch;
  const url = buildUrl(path, params);
  let response: Response;
  try {
    response = await doFetch(url, {
      headers: { accept: 'application/json' },
      ...(options.signal ? { signal: options.signal } : {}),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError('network', null, null, `réseau indisponible : ${String(error)}`);
  }
  const kind = classifyStatus(response.status);
  if (kind !== null) {
    throw new ApiError(
      kind,
      response.status,
      parseRetryAfter(response.headers.get('retry-after')),
      `${response.status} sur ${path}`,
    );
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ApiError('invalid_body', response.status, null, `JSON illisible sur ${path}`);
  }
  const cost = response.headers.get('x-ch-read-compressed-bytes');
  return {
    body,
    costBytes: cost === null ? null : Number(cost),
    cacheStatus: response.headers.get('cf-cache-status'),
  };
}
