import assert from 'node:assert/strict';
import test from 'node:test';
import { ensureServerPackage, setServerAttachmentTransport } from './repository/serverAttachments';
import { readHandovers, writeHandovers } from './stage6HandoverStore';
import type { HandoverRecord } from './stage6Handover';

const record = { id: 'h1', packageId: '14', survey: 'IRI', scope: 'Ruas 1', evidence: 'BA-1', submittedAt: '2026-12-05T00:00:00Z', status: 'Diajukan', version: 1, events: [] } as HandoverRecord;

test('logged in: Tahap 6 handovers are read from and saved to the package links store on the server', async () => {
  const puts: unknown[] = [];
  setServerAttachmentTransport({
    async json<T>(path: string, init?: RequestInit) {
      if (!init?.method) return { data: { lampiran: [], tautan: [{ lingkup: '14:stage6-handover', data: { records: [record] } }] } } as T;
      puts.push([path, JSON.parse(String(init.body))]);
      return { data: {} } as T;
    },
    async blob() { return new Blob(); },
  });
  await ensureServerPackage('14');
  assert.deepEqual(readHandovers('14'), [record]);
  const reviewed = { ...record, status: 'Diperiksa' as const, version: 2 };
  await writeHandovers('14', [reviewed]);
  assert.deepEqual(puts, [['/paket/14/lampiran-tautan', { lingkup: '14:stage6-handover', data: { records: [reviewed] } }]]);
  assert.deepEqual(readHandovers('14'), [reviewed], 'shown at once');
  setServerAttachmentTransport(null);
});
