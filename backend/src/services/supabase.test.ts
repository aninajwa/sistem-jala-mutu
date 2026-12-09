import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError, supabaseFetch } from './supabase';

function withUpstream(status: number, body: unknown, run: () => Promise<void>) {
  const original = globalThis.fetch;
  const env = { url: process.env.SUPABASE_URL, key: process.env.SUPABASE_PUBLISHABLE_KEY };
  process.env.SUPABASE_URL = 'https://example.supabase.co';
  process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test';
  globalThis.fetch = async () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  return run().finally(() => {
    globalThis.fetch = original;
    process.env.SUPABASE_URL = env.url;
    process.env.SUPABASE_PUBLISHABLE_KEY = env.key;
  });
}

async function rejection(path: string) {
  try { await supabaseFetch(path, 'token', { method: 'POST', body: '{}' }); }
  catch (error) { return error as ApiError; }
  throw new Error('expected a rejection');
}

// RAISE EXCEPTION without an errcode reaches PostgREST as P0001 (HTTP 400).
test('a plain RPC rejection keeps its message instead of a generic 502', async () => {
  await withUpstream(400, { code: 'P0001', message: 'Rentang STA tidak valid' }, async () => {
    const error = await rejection('/rest/v1/rpc/simpan_uji_coba_seksi');
    assert.equal(error.status, 400);
    assert.equal(error.message, 'Rentang STA tidak valid');
  });
});

test('a plain RPC rejection about a record that is no longer DRAFT is a conflict', async () => {
  await withUpstream(400, { code: 'P0001', message: 'Uji coba tidak ditemukan dalam paket atau bukan DRAFT' }, async () => {
    const error = await rejection('/rest/v1/rpc/simpan_uji_coba_seksi');
    assert.equal(error.status, 409);
    assert.match(error.message, /bukan DRAFT/);
  });
});

test('unmapped upstream failures are still a 502 without the upstream text', async () => {
  await withUpstream(500, { code: 'XX000', message: 'internal detail' }, async () => {
    const error = await rejection('/rest/v1/rpc/simpan_uji_coba_seksi');
    assert.equal(error.status, 502);
    assert.equal(error.message, 'Permintaan Supabase gagal');
  });
});

test('a database statement timeout is a 503 the user can retry, not a generic 502', async () => {
  await withUpstream(500, { code: '57014', message: 'canceling statement due to statement timeout' }, async () => {
    const error = await rejection('/rest/v1/rpc/baca_checklist_persiapan');
    assert.equal(error.status, 503);
    assert.equal(error.message, 'Database sedang sibuk. Coba lagi sebentar.');
  });
});
