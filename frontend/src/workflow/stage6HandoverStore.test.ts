import assert from 'node:assert/strict';
import test from 'node:test';
import { ensureServerPackage, setServerAttachmentTransport } from './repository/serverAttachments';
import { readHandovers, writeHandovers } from './stage6HandoverStore';
import { ApiError } from '../auth/client';
import type { HandoverRecord } from './stage6Handover';

const record = { id: 'h1', packageId: '14', survey: 'IRI', scope: 'Ruas 1', evidence: 'BA-1', submittedAt: '2026-12-05T00:00:00Z', status: 'Diajukan', version: 1, events: [] } as HandoverRecord;

test('logged in: Tahap 6 handovers are read from and saved to the package links store on the server', async () => {
  const puts: unknown[] = [];
  let serverRecord = record;
  setServerAttachmentTransport({
    async json<T>(path: string, init?: RequestInit) {
      if (path.endsWith('/bukti-ba')) throw new ApiError(503,'Riwayat bukti berita acara belum diaktifkan');
      if (!init?.method) return { data: { lampiran: [], tautan: [{ lingkup: '14:stage6-handover', data: { records: [serverRecord] } }] } } as T;
      const payload=JSON.parse(String(init.body));
      puts.push([path, payload]);
      serverRecord=payload.data.records[0];
      return { data: {} } as T;
    },
    async blob() { return new Blob(); },
  });
  await ensureServerPackage('14');
  assert.deepEqual(readHandovers('14'), [record]);
  const reviewed = { ...record, status: 'Diperiksa' as const, version: 2 };
  await assert.rejects(writeHandovers('14', [reviewed], []), /Riwayat penyerahan berubah/);
  assert.equal(puts.length, 0);
  serverRecord = { ...record, evidence: 'Revisi oleh akun lain' };
  await assert.rejects(writeHandovers('14', [reviewed], [record]), /Riwayat penyerahan berubah/);
  assert.equal(puts.length, 0);
  assert.deepEqual(readHandovers('14'), [serverRecord]);
  serverRecord = Object.fromEntries(Object.entries(record).reverse()) as HandoverRecord;
  await writeHandovers('14', [reviewed], [record]);
  assert.deepEqual(puts, [['/paket/14/lampiran-tautan', { lingkup: '14:stage6-handover', data: { records: [reviewed] } }]]);
  assert.deepEqual(readHandovers('14'), [reviewed], 'shown after server acknowledgement');
  setServerAttachmentTransport(null);
});
