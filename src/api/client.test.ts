import { describe, expect, it } from 'vitest';
import { ApiError, apiGet, buildUrl, classifyStatus, parseRetryAfter } from './client';

const fakeFetch =
  (status: number, body: string, headers: Record<string, string> = {}) =>
  async () =>
    new Response(body, { status, headers });

describe('client API', () => {
  it("construit l'URL sans les paramètres absents", () => {
    expect(buildUrl('/v1/matches/metadata', { account_ids: 1, limit: 1000, x: undefined })).toBe(
      'https://api.deadlock-api.com/v1/matches/metadata?account_ids=1&limit=1000',
    );
  });

  it.each([
    [200, null],
    [429, 'rate_limited'],
    [503, 'unavailable'],
    [504, 'too_heavy'],
    [500, 'server'],
    [502, 'server'],
    [400, 'client'],
    [404, 'client'],
  ])('classe %i en %s', (status, kind) => {
    expect(classifyStatus(status)).toBe(kind);
  });

  it('lit Retry-After en secondes ou en date', () => {
    expect(parseRetryAfter('1')).toBe(1);
    expect(parseRetryAfter(null)).toBeNull();
    expect(parseRetryAfter('n importe quoi')).toBeNull();
    const now = Date.parse('2026-12-08T19:00:00Z');
    expect(parseRetryAfter('Tue, 08 Dec 2026 19:00:05 GMT', now)).toBe(5);
  });

  it('renvoie le corps, le coût et le statut de cache', async () => {
    const response = await apiGet(
      '/v1/x',
      {},
      {
        fetch: fakeFetch(200, '[1]', {
          'x-ch-read-compressed-bytes': '540192',
          'cf-cache-status': 'HIT',
        }),
      },
    );
    expect(response).toEqual({ body: [1], costBytes: 540192, cacheStatus: 'HIT' });
  });

  it('transmet Retry-After sur un 429', async () => {
    const error = await apiGet(
      '/v1/x',
      {},
      { fetch: fakeFetch(429, '', { 'retry-after': '1' }) },
    ).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).kind).toBe('rate_limited');
    expect((error as ApiError).retryAfterS).toBe(1);
  });

  it('signale un JSON illisible', async () => {
    await expect(apiGet('/v1/x', {}, { fetch: fakeFetch(200, '<html>') })).rejects.toMatchObject({
      kind: 'invalid_body',
    });
  });

  it('signale une panne réseau', async () => {
    const failing = async () => {
      throw new TypeError('Failed to fetch');
    };
    await expect(apiGet('/v1/x', {}, { fetch: failing })).rejects.toMatchObject({
      kind: 'network',
    });
  });
});
