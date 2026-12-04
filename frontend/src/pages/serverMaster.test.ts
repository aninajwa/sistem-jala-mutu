import assert from 'node:assert/strict';
import test from 'node:test';
import { builtinMasterId } from '../admin/masterReference';
import { masterSourceParameterRows } from '../admin/masterRegistry';
import { loadServerMaster, serverMasterRows, type ServerMaster } from './serverMaster';

const data: ServerMaster = {
  balai: [{ id: 3, kode: 'BBPJN-RIAU', nama: 'Balai Riau', provinsi: 'Riau', wilayah_kerja: 'Riau', aktif: true },
    { id: 4, kode: 'B4', nama: 'Balai Lama', provinsi: null, wilayah_kerja: null, aktif: false }],
  jenis_survei: [{ id: 1, kode: 'IRI', nama: 'IRI', metode_uji: 'NAASRA', satuan_volume: 'km', aktif: true }],
  alat: [{ id: 9, nama: 'Roughometer', jenis_survei_id: 1, merek_tipe: 'ARRB', nomor_seri: 'SN-1', kelas: null, tahun_perolehan: 2024, kondisi: 'Baik', milik_djbm: false, penyedia: 'PT Survei' }],
  personel: [{ id: 5, nama: 'Budi', penyedia: 'PT Survei', pendidikan: 'S1', pengalaman_tahun: 6 }],
};

test('server references become read-only R28 master rows', () => {
  const rows = serverMasterRows(data);
  const balai = rows.find(r => r.name === 'Balai Riau')!;
  assert.deepEqual([balai.category, balai.code, balai.status, balai.recordState], ['Balai & wilayah', 'BBPJN-RIAU', 'Aktif', 'Referensi server']);
  assert.deepEqual(balai.fields, { kodeResmi: 'BBPJN-RIAU', provinsi: 'Riau', wilayahKerja: 'Riau' });
  assert.equal(rows.find(r => r.name === 'Balai Lama')!.status, 'Nonaktif');
  const alat = rows.find(r => r.category === 'Alat survei')!;
  assert.equal(alat.id, 'server-alat-9');
  assert.deepEqual(alat.fields, { surveyId: builtinMasterId('Jenis survei', 'IRI'), merekTipe: 'ARRB', nomorSeri: 'SN-1', penyedia: 'PT Survei', tahunPerolehan: '2024', kondisi: 'Baik', kepemilikan: 'Milik penyedia' });
  const person = rows.find(r => r.category === 'Personel')!;
  assert.deepEqual(person.fields, { penyedia: 'PT Survei', pendidikan: 'S1', pengalamanTahun: '6' });
  assert.equal(rows.some(r => r.recordState === 'Referensi lokal'), false);
});

test('server survey types keep the built-in identity, so KAK details and parameters still apply', () => {
  const rows = serverMasterRows(data);
  const iri = rows.find(r => r.category === 'Jenis survei')!;
  assert.equal(iri.id, builtinMasterId('Jenis survei', 'IRI'));
  assert.equal(iri.recordState, 'Referensi bawaan');
  assert.equal(iri.fields.metode, 'NAASRA');
  assert.ok(masterSourceParameterRows(rows).some(r => r.id === 'KAK2026-PARAM-IRI-A'));
});

test('loadServerMaster reads /admin/data-master and rejects a wrong shape', async () => {
  const paths: string[] = [];
  const ok = async <T,>(path: string) => { paths.push(path); return { data } as T; };
  assert.equal((await loadServerMaster(ok)).alat.length, 1);
  assert.deepEqual(paths, ['/admin/data-master']);
  await assert.rejects(loadServerMaster(async <T,>() => ({ data: { balai: [] } }) as T), /kontrak/);
});
