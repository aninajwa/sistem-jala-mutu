import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toVolumeRows } from './serverVolume';
import { projectVolume } from './volumeProgress';

test('server volume targets become Dirah volume rows without a realization', () => {
  const rows = toVolumeRows('3', [{ lokasi_id: 1, jenis_kode: 'IRI', semester: 1, satuan: 'km', target_volume: '12.5', lampiran: null }]);
  assert.deepEqual(rows, [{ packageId: '3', locationId: '1', surveyType: 'IRI', semester: 'Semester 1', unit: 'km', target: 12.5, realized: null, sourceId: 'lokasi_pekerjaan:1', verified: false }]);
  const projected = projectVolume(rows, new Set(['3']));
  assert.equal(projected.length, 1);
  assert.equal(projected[0].percent, null);
});

test('rows without a usable target or unit are dropped', () => {
  assert.deepEqual(toVolumeRows('3', [{ lokasi_id: 2, jenis_kode: 'IRI', semester: 1, satuan: null, target_volume: 5, lampiran: null }]), []);
  assert.deepEqual(toVolumeRows('3', null), []);
});
