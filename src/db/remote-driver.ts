// Pont entre le worker d'import et le fil principal (ADR 0004 §3).
// Le worker n'a pas accès à l'IPC Tauri : ses requêtes SQL sont transmises au
// fil principal, qui les exécute avec le vrai pilote et renvoie le résultat.
import type { Driver, RawQuery, RawResult } from './client';

export interface Port {
  postMessage(message: unknown): void;
  addEventListener(type: 'message', listener: (event: MessageEvent) => void): void;
}

type Request =
  | { channel: 'db'; id: number; op: 'query'; query: RawQuery }
  | { channel: 'db'; id: number; op: 'batch'; queries: RawQuery[] };
type Reply =
  | { channel: 'db'; id: number; ok: true; result: RawResult | RawResult[] }
  | { channel: 'db'; id: number; ok: false; error: string };

const isReply = (data: unknown): data is Reply =>
  typeof data === 'object' &&
  data !== null &&
  (data as { channel?: unknown }).channel === 'db' &&
  'ok' in data;
const isRequest = (data: unknown): data is Request =>
  typeof data === 'object' &&
  data !== null &&
  (data as { channel?: unknown }).channel === 'db' &&
  'op' in data;

/** Côté worker : un pilote dont chaque appel part vers le fil principal. */
export function createRemoteDriver(port: Port): Driver {
  let nextId = 0;
  const pending = new Map<number, { resolve: (r: never) => void; reject: (e: Error) => void }>();
  port.addEventListener('message', (event) => {
    if (!isReply(event.data)) return;
    const waiter = pending.get(event.data.id);
    if (!waiter) return;
    pending.delete(event.data.id);
    if (event.data.ok) waiter.resolve(event.data.result as never);
    else waiter.reject(new Error(event.data.error));
  });
  const send = <T>(request: Omit<Request, 'id' | 'channel'>): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve: resolve as (r: never) => void, reject });
      port.postMessage({ ...request, id, channel: 'db' });
    });
  return {
    query: (query) => send<RawResult>({ op: 'query', query } as Omit<Request, 'id' | 'channel'>),
    batch: (queries) =>
      send<RawResult[]>({ op: 'batch', queries } as Omit<Request, 'id' | 'channel'>),
  };
}

/** Côté fil principal : exécute les requêtes reçues avec le vrai pilote. */
export function serveDriver(port: Port, driver: Driver): void {
  port.addEventListener('message', async (event) => {
    if (!isRequest(event.data)) return;
    const request = event.data;
    try {
      const result =
        request.op === 'query'
          ? await driver.query(request.query)
          : await driver.batch(request.queries);
      port.postMessage({ channel: 'db', id: request.id, ok: true, result } satisfies Reply);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      port.postMessage({
        channel: 'db',
        id: request.id,
        ok: false,
        error: message,
      } satisfies Reply);
    }
  });
}
