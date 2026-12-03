import test from 'node:test';
import assert from 'node:assert/strict';
import { providerLabel, roadsLabel } from './serverPackageIdentity';

test('provider label uses the server provider name, with the id as fallback', () => {
  const providers = [{ penyedia_id: 2, nama: 'PT Survei Jalan' }, { penyedia_id: 5, nama: ' ' }];
  assert.equal(providerLabel(2, providers), 'PT Survei Jalan');
  assert.equal(providerLabel(5, providers), 'Penyedia #5');
  assert.equal(providerLabel(9, providers), 'Penyedia #9');
  assert.equal(providerLabel(null, providers), 'Belum ditetapkan');
  assert.equal(providerLabel(2, null), 'Penyedia #2');
  assert.equal(providerLabel(2, 'bad'), 'Penyedia #2');
});

test('roads label lists number and name, sorted, and limits long lists', () => {
  assert.equal(roadsLabel(null), 'Memuat');
  assert.equal(roadsLabel([]), 'Belum ditetapkan');
  assert.equal(roadsLabel([
    { ruas_id: 2, balai_id: 1, nomor_ruas: '002', nama_ruas: 'Jalan B' },
    { ruas_id: 1, balai_id: 1, nomor_ruas: '001', nama_ruas: null },
  ]), '001, 002 Jalan B');
  const many = Array.from({ length: 7 }, (_, index) => ({ ruas_id: index + 1, balai_id: 1, nomor_ruas: `R${index + 1}` }));
  assert.equal(roadsLabel(many), 'R1, R2, R3, R4, R5 dan 2 ruas lain');
});
