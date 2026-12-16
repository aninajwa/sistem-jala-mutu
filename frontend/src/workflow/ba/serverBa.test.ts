import assert from 'node:assert/strict';
import test from 'node:test';
import { ensureServerBa, readServerBa, serverBaKeys, setServerBaTransport, writeServerBa } from './serverBa';

const KEY = 'jala-ba-source-v1:14:verval:1:IRI:1';
const flush = () => new Promise(resolve => setTimeout(resolve, 0));

function fake(fail = false) {
  const puts: Array<{ kunci: string; versi: number | null; draft: unknown }> = [];
  let versi = 3;
  setServerBaTransport({
    async json<T>(path: string, init?: RequestInit) {
      if (!init?.method) {
        assert.equal(path, '/paket/14/ba');
        return { data: [{ kunci: '14:verval:1:IRI:1', data: { draft: { a: '1' }, versions: [] }, versi }] } as T;
      }
      const body = JSON.parse(String(init.body));
      puts.push({ kunci: body.kunci, versi: body.versi, draft: body.data.draft });
      if (fail) throw new Error('Berita acara sudah diubah pengguna lain; muat ulang');
      versi += 1;
      return { data: { kunci: body.kunci, versi } } as T;
    },
  });
  return puts;
}

test('logged in: BA records come from the server, keyed without the browser prefix', async () => {
  fake();
  assert.deepEqual(readServerBa(KEY), { draft: {}, versions: [] }, 'empty until the package arrives');
  await ensureServerBa('14');
  assert.deepEqual(readServerBa(KEY).draft, { a: '1' });
  assert.deepEqual(serverBaKeys(), [KEY]);
  setServerBaTransport(null);
});

test('writes show at once, go in order with the last version, and quick edits are merged', async () => {
  const puts = fake();
  await ensureServerBa('14');
  writeServerBa(KEY, { draft: { a: '2' }, versions: [] });
  writeServerBa(KEY, { draft: { a: '3' }, versions: [] });
  writeServerBa(KEY, { draft: { a: '4' }, versions: [] });
  assert.deepEqual(readServerBa(KEY).draft, { a: '4' });
  await flush(); await flush();
  assert.deepEqual(puts.map(p => [p.versi, p.draft]), [[3, { a: '2' }], [4, { a: '4' }]]);
  setServerBaTransport(null);
});

test('a rejected save reports the error and reads the package again', async () => {
  fake(true);
  await ensureServerBa('14');
  const events: string[] = [];
  const target = new EventTarget();
  (globalThis as { window?: unknown }).window = target;
  target.addEventListener('jala-ba-save-failed', e => events.push((e as CustomEvent).detail.message));
  writeServerBa(KEY, { draft: { a: 'x' }, versions: [] });
  await flush(); await flush();
  assert.equal(events.length, 1);
  assert.match(events[0], /muat ulang/);
  assert.deepEqual(readServerBa(KEY).draft, { a: '1' }, 'the server copy is shown again');
  delete (globalThis as { window?: unknown }).window;
  setServerBaTransport(null);
});

test('a late BA index from a previous session is never installed in the active cache', async () => {
  let resolveOld!: (value: unknown) => void;
  const oldResponse = new Promise(resolve => { resolveOld = resolve; });
  setServerBaTransport({json: async <T>() => await oldResponse as T});
  const pending = ensureServerBa('14');
  setServerBaTransport({json: async <T>() => ({ data: [] }) as T});
  await ensureServerBa('14');
  resolveOld({ data: [{kunci:'14:stale',data:{draft:{field:'old'},versions:[]},versi:1}] });
  await pending;
  assert.deepEqual(serverBaKeys(),[]);
  setServerBaTransport(null);
});

test('the package BA reader rejects rows attributed to a different package', async () => {
  setServerBaTransport({json: async <T>() => ({data:[{kunci:'32:other',data:{draft:{},versions:[]},versi:1}]}) as T});
  await assert.rejects(ensureServerBa('14'),/berita acara paket/);
  assert.deepEqual(serverBaKeys(),[]);
  setServerBaTransport(null);
});
