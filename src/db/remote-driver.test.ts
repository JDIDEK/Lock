import { MessageChannel } from 'node:worker_threads';
import { describe, expect, it } from 'vitest';
import { createDb } from './client';
import { createRemoteDriver, type Port, serveDriver } from './remote-driver';
import { account } from './schema';
import { createTestDriver } from './test-driver';

/** Adapte un port Node à l'interface du navigateur (événements `message`). */
function webPort(port: import('node:worker_threads').MessagePort): Port {
  return {
    postMessage: (message) => port.postMessage(message),
    addEventListener: (_type, listener) =>
      port.on('message', (data: unknown) => listener({ data } as MessageEvent)),
  };
}

describe('pont worker ↔ fil principal', () => {
  it('transmet requêtes et lots, et propage les erreurs', async () => {
    const { port1, port2 } = new MessageChannel();
    serveDriver(webPort(port1), createTestDriver());
    const db = createDb(createRemoteDriver(webPort(port2)));

    await db.batch([
      db.insert(account).values({ accountId: 1, addedAt: 0 }),
      db.insert(account).values({ accountId: 2, addedAt: 0 }),
    ]);
    expect(await db.select().from(account).all()).toHaveLength(2);
    await expect(db.insert(account).values({ accountId: 1, addedAt: 0 })).rejects.toMatchObject({
      cause: { message: expect.stringMatching(/UNIQUE/) },
    });
    port1.close();
    port2.close();
  });
});
