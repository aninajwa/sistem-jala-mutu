import assert from 'node:assert/strict';
import test from 'node:test';
import { ensureServerPackage, serverAttachments, setServerAttachmentTransport, type AttachmentTransport } from './serverAttachments';

const row = (kunci: string, patch = {}) => ({ kunci, nama_file: 'bukti.pdf', mime: 'application/pdf', ukuran: 4, sha256: 'a'.repeat(64), diunggah_pada: '2026-12-04T08:00:00Z', milik_saya: true, ...patch });

function fake() {
  const calls: string[] = [];
  const state = { lampiran: [row('14:doc:1')], tautan: [{ lingkup: '14:stage1', data: { '14:doc:1': { category: 'Sertifikat', status: 'Tersedia' } } }] };
  const transport: AttachmentTransport = {
    async json<T>(path: string, init?: RequestInit) {
      calls.push(`${init?.method ?? 'GET'} ${path}`);
      if (path === '/paket/14/lampiran' && !init?.method) return { data: state } as T;
      if (path === '/paket/14/lampiran' && init?.method === 'POST') {
        const form = init.body as FormData;
        return { data: row(String(form.get('kunci')), { nama_file: (form.get('file') as File).name, ukuran: 3 }) } as T;
      }
      return { data: {} } as T;
    },
    async blob(path: string) { calls.push(`BLOB ${path}`); return new Blob(['%PDF'], { type: 'application/pdf' }); },
  };
  return { calls, transport };
}

test('logged in: metadata and links come from the package on the server', async () => {
  const { calls, transport } = fake();
  setServerAttachmentTransport(transport);
  assert.deepEqual(serverAttachments.links('14:stage1'), {}, 'not loaded yet');
  await ensureServerPackage('14');
  assert.equal(serverAttachments.metadata()['14:doc:1'].name, 'bukti.pdf');
  assert.equal(serverAttachments.links('14:stage1')['14:doc:1'].category, 'Sertifikat');
  await ensureServerPackage('14');
  assert.deepEqual(calls, ['GET /paket/14/lampiran'], 'a package is read once');
});

test('get downloads the stored file once; put uploads with the key; remove deletes on the server', async () => {
  const { calls, transport } = fake();
  setServerAttachmentTransport(transport);
  const first = await serverAttachments.get('14:doc:1');
  assert.equal(first?.name, 'bukti.pdf');
  assert.equal(first?.digest, 'a'.repeat(64));
  await serverAttachments.get('14:doc:1');
  assert.equal(calls.filter(c => c.startsWith('BLOB')).length, 1);
  assert.equal(await serverAttachments.get('14:tidak-ada'), null);
  const saved = await serverAttachments.put('14:doc:2', new File(['abc'], 'foto.png', { type: 'image/png' }));
  assert.equal(saved.name, 'foto.png');
  assert.equal(serverAttachments.metadata()['14:doc:2'].size, 3);
  await serverAttachments.remove('14:doc:2');
  assert.equal(serverAttachments.metadata()['14:doc:2'], undefined);
  assert.ok(calls.includes('POST /paket/14/lampiran'));
  assert.ok(calls.includes(`DELETE /paket/14/lampiran?kunci=${encodeURIComponent('14:doc:2')}`));
});

test('links are written per scope; keys without a package are refused', async () => {
  const { calls, transport } = fake();
  setServerAttachmentTransport(transport);
  await ensureServerPackage('14');
  await serverAttachments.writeLinks('14:stage1', { '14:doc:1': { category: 'Foto', status: 'Perlu perbaikan' } });
  assert.equal(serverAttachments.links('14:stage1')['14:doc:1'].status, 'Perlu perbaikan');
  assert.ok(calls.includes('PUT /paket/14/lampiran-tautan'));
  await assert.rejects(serverAttachments.put('tanpa-paket', new File(['x'], 'a.pdf')), /paket/);
});
