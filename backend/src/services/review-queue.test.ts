import assert from 'node:assert/strict';
import test from 'node:test';
import { buildReviewQueue } from './review-queue';

type Call = { path: string; body: unknown };
function recorder(responses: Record<string, unknown>) {
  const calls: Call[] = [];
  const request = async <T>(path: string, _token: string, init: RequestInit = {}) => {
    calls.push({ path, body: init.body ? JSON.parse(String(init.body)) : undefined });
    const key = Object.keys(responses).find(prefix => path.startsWith(prefix));
    if (!key) throw new Error(`unexpected ${path}`);
    return responses[key] as T;
  };
  return { calls, request };
}

test('with the RPC gate on, the queue is one call and keeps the old row shape', async () => {
  const rows = [
    { paket_id: 9, nama_paket: 'P9', balai_id: 1, tahap: 'Tahap 0', jenis: 'Review persiapan', status: 'DIAJUKAN' },
    { paket_id: 9, nama_paket: 'P9', balai_id: 1, tahap: 'Tahap 2', jenis: 'Uji coba #4', status: 'DRAFT', uji_coba_id: 4 },
  ];
  const { calls, request } = recorder({ '/rest/v1/rpc/baca_antrean_review': rows });
  const result = await buildReviewQueue('token', request, true);
  assert.deepEqual(result, { rows, partial: false });
  assert.equal(calls.length, 1);
  // Stage 1 confirmation gate is off in tests, so Tahap 1 rows are not requested.
  assert.deepEqual(calls[0].body, { p_sertakan_tahap1: false });
});

test('with the RPC gate off, the queue still uses the per-package reads', async () => {
  const { calls, request } = recorder({
    '/rest/v1/paket_kontrak': [{ paket_id: 3, nama_paket: 'P3', balai_id: 2 }],
    '/rest/v1/rpc/baca_pengajuan_persiapan': { status: 'DRAFT' },
    '/rest/v1/rpc/ambil_senarai_uji_coba': [],
  });
  const result = await buildReviewQueue('token', request, false);
  assert.deepEqual(result.rows, [{ paket_id: 3, nama_paket: 'P3', balai_id: 2, tahap: 'Tahap 0', jenis: 'Review persiapan', status: 'DRAFT' }]);
  assert.equal(calls.some(call => call.path.endsWith('/baca_antrean_review')), false);
});
