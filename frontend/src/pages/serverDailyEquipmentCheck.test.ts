import test from 'node:test';
import assert from 'node:assert/strict';
import { assignedTools, getDailyEquipmentChecks, recordDailyEquipmentCheck } from './serverDailyEquipmentCheck';

test('assigned tools are unique per alat and keep the tool name', () => {
  assert.deepEqual(assignedTools([
    [{ alat_id: 8, alat_survei: { nama_alat: 'Hawkeye' } }, { alat_id: 9 }],
    [{ alat_id: 8, alat_survei: { nama_alat: 'Hawkeye' } }],
  ]), [{ alat_id: 8, label: 'Hawkeye (#8)' }, { alat_id: 9, label: 'Alat #9' }]);
});

test('records a check with the package id from the path and trimmed note', async () => {
  const calls: Array<{ path: string; init?: RequestInit }> = [];
  const request = async <T,>(path: string, init?: RequestInit) => { calls.push({ path, init }); return { data: { pemeriksaan_id: 1 } } as T; };
  await recordDailyEquipmentCheck('8', { alat_id: 8, tanggal: '2026-12-02', item_pemeriksaan: 'GPS', hasil_pemeriksaan: 'OK', catatan: '  ' }, request);
  assert.equal(calls[0].path, '/paket/8/pemeriksaan-harian-alat');
  assert.equal(calls[0].init?.method, 'POST');
  assert.deepEqual(JSON.parse(String(calls[0].init?.body)), { alat_id: 8, tanggal: '2026-12-02', item_pemeriksaan: 'GPS', hasil_pemeriksaan: 'OK' });
});

test('reading checks rejects a response that is not a list', async () => {
  const request = async <T,>() => ({ data: { nope: true } } as T);
  await assert.rejects(getDailyEquipmentChecks('8', request), /tidak sesuai kontrak/);
});
