import test from 'node:test';
import assert from 'node:assert/strict';
import { balaiRowsToLocations, scopedBalaiLocations } from './adapter';

const rows = [
  { balai_id: 9, kode: 'BBPJN_SUMUT', nama: 'BBPJN Sumatera Utara', lat: 3.58333, lon: 98.66667 },
  { balai_id: 10, kode: 'BPJN_ACEH', nama: 'BPJN Aceh', lat: '5.55000', lon: '95.31667' },
  { balai_id: 11, kode: 'BPJN_BABEL', nama: 'BPJN Bangka Belitung', lat: null, lon: null },
  { balai_id: 12, kode: 'X', nama: '', lat: 1, lon: 100 },
];

test('server balai rows become sourced map points; rows without a point are skipped', () => {
  const points = balaiRowsToLocations(rows);
  assert.deepEqual(points, [
    { id: 'balai-9', label: 'BBPJN Sumatera Utara', latitude: 3.58333, longitude: 98.66667, sourceId: 'BBPJN_SUMUT', sourceSystem: 'jala-mutu.balai', balai: 'BBPJN Sumatera Utara' },
    { id: 'balai-10', label: 'BPJN Aceh', latitude: 5.55, longitude: 95.31667, sourceId: 'BPJN_ACEH', sourceSystem: 'jala-mutu.balai', balai: 'BPJN Aceh' },
  ]);
  assert.deepEqual(balaiRowsToLocations('bad'), []);
});

test('scoped locations keep every balai when no scope is given', () => {
  const points = balaiRowsToLocations(rows);
  assert.equal(scopedBalaiLocations(points, null).length, 2);
  assert.deepEqual(scopedBalaiLocations(points, new Set(['BPJN Aceh'])).map(point => point.balai), ['BPJN Aceh']);
});
