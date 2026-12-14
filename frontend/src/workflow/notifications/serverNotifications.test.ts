import assert from 'node:assert/strict';
import test from 'node:test';
import { emptyConfig } from './notificationEvents';
import { ensureServerNotifications, markServerRead, saveServerConfig, serverConfig, serverReadAt, setServerNotificationTransport } from './serverNotifications';
import { readConfig } from './notificationRepository';

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

function fake(settings: unknown = null) {
  const calls: Array<[string, string, unknown]> = [];
  setServerNotificationTransport({
    async json<T>(path: string, init?: RequestInit) {
      calls.push([init?.method ?? 'GET', path, init?.body ? JSON.parse(String(init.body)) : undefined]);
      if (path === '/notifikasi/dibaca' && !init?.method) return { data: { 'n-1': '2026-12-05T01:00:00Z' } } as T;
      if (path === '/notifikasi/pengaturan' && !init?.method) return { data: settings } as T;
      if (path === '/notifikasi/pengaturan') return { data: { revisi: 1 } } as T;
      return { data: { ditandai: 1 } } as T;
    },
  });
  return calls;
}

test('logged in: read status and settings come from the server, not this browser', async () => {
  fake({ data: { ...emptyConfig(), members: [] }, revisi: 4 });
  await ensureServerNotifications();
  assert.deepEqual(serverReadAt(), { 'n-1': '2026-12-05T01:00:00Z' });
  assert.equal(readConfig().revision, 4, 'notificationRepository reads the server copy');
  setServerNotificationTransport(null);
});

test('marking read sends only new keys; saving settings sends null for the first revision', async () => {
  const calls = fake();
  await ensureServerNotifications();
  assert.equal(serverConfig().revision, 0);
  markServerRead(['n-1', 'n-2', 'n-2'], '2026-12-05T02:00:00Z');
  assert.equal(serverReadAt()['n-2'], '2026-12-05T02:00:00Z');
  saveServerConfig(emptyConfig(), 0);
  assert.equal(serverConfig().revision, 1, 'shown at once');
  await flush();
  assert.deepEqual(calls.slice(2), [
    ['POST', '/notifikasi/dibaca', { kunci: ['n-2'] }],
    ['PUT', '/notifikasi/pengaturan', { data: emptyConfig(), revisi: null }],
  ]);
  setServerNotificationTransport(null);
});

test('status baca sesi terdahulu tidak menggantikan data sesi aktif', async () => {
  let resolveOld!: (value: unknown) => void;
  const oldRead = new Promise(resolve => { resolveOld = resolve; });
  setServerNotificationTransport({json: async <T>(path:string) =>
    (path === '/notifikasi/dibaca' ? await oldRead : {data:null}) as T});
  const old = ensureServerNotifications();
  fake();
  await ensureServerNotifications();
  resolveOld({data:{old:'2026-12-05T00:00:00Z'}});
  await old;
  assert.deepEqual(serverReadAt(),{'n-1':'2026-12-05T01:00:00Z'});
  setServerNotificationTransport(null);
});

test('server mode never reads or writes the demo delivery ledger', async () => {
  const repository = await import('./notificationRepository');
  fake();
  const store = repository.readNotificationStore();
  assert.deepEqual(store.records, []);
  assert.doesNotThrow(() => repository.saveNotificationStore(store));
  setServerNotificationTransport(null);
});
