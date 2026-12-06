import assert from 'node:assert/strict';
import test from 'node:test';
import { derivePackageStage, packageStatus, packageWaitingFor } from '../workflow/packageStore';
import { serverPackagesToWorkflows, serverPrincipal } from './serverPackages';

const balai = [{ balai_id: 7, nama: 'Balai Jawa Barat' }];

test('server packages become blank Dira packages with server identity only', () => {
  const result = serverPackagesToWorkflows(
    [{ paket_id: 12, nama_paket: 'Paket Server', nomor_kontrak: 'KTR-01', balai_id: 7, status: 'DRAFT' }],
    balai,
    'PIC Balai / Pengguna Jasa',
  );
  const state = result['12'];
  assert.deepEqual(Object.keys(result), ['12']);
  assert.equal(state.role, 'PIC Balai / Pengguna Jasa');
  assert.equal(state.project.id, '12');
  assert.equal(state.project.packageName, 'Paket Server');
  assert.equal(state.project.contractNumber, 'KTR-01');
  assert.equal(state.project.balai, 'Balai Jawa Barat');
  // No demo values leak in: identity fields the server does not send stay empty.
  assert.equal(state.project.contractor, '');
  assert.deepEqual(state.project.routes, []);
  assert.deepEqual(state.project.surveyTypes, []);
  assert.deepEqual(state.calibrations, []);
  assert.deepEqual(state.corrections, []);
  assert.deepEqual(state.acceptance.partialReceipts, []);
  assert.equal(derivePackageStage(state), 'Tahap 0');
});

test('unknown balai is labelled, not guessed', () => {
  const result = serverPackagesToWorkflows([{ paket_id: 3, nama_paket: 'X', balai_id: null }], balai, 'Admin');
  assert.equal(result['3'].project.balai, 'Belum ditentukan');
});

test('server stage drives stage, waiting role and status', () => {
  const rows = [5, 6, 7, 8].map(id => ({ paket_id: id, nama_paket: `P${id}`, balai_id: 7 }));
  const result = serverPackagesToWorkflows(rows, balai, 'Penyedia Jasa / Ketua Tim', {
    '5': { paket_id: 5, tahap: 'Tahap 3B', keterangan: 'Verval 14 hari', koreksi_terbuka: 2 },
    '6': { paket_id: 6, tahap: 'Tahap 4', keterangan: 'Gerbang RNI/LRS', koreksi_terbuka: 0 },
    '7': { paket_id: 7, tahap: 'Selesai', keterangan: '' },
  });
  assert.equal(derivePackageStage(result['5']), 'Tahap 3B');
  assert.equal(packageStatus(result['5']), 'Perlu tindak lanjut');
  assert.equal(packageWaitingFor(result['5']), '-'); // owner depends on submission state the server does not send
  assert.equal(derivePackageStage(result['6']), 'Tahap 4');
  assert.equal(packageStatus(result['6']), 'Berjalan');
  assert.equal(packageWaitingFor(result['6']), 'Penyedia');
  assert.equal(packageStatus(result['7']), 'Diterima');
  assert.equal(packageWaitingFor(result['7']), '-');
  // A package missing from /paket-tahap is not shown as Tahap 0.
  assert.equal(derivePackageStage(result['8']), 'Tahap belum tersedia');
});

test('stage list that failed to load is labelled, not guessed', () => {
  const result = serverPackagesToWorkflows([{ paket_id: 9, nama_paket: 'P9' }], balai, 'Admin', null);
  assert.equal(derivePackageStage(result['9']), 'Tahap belum tersedia');
  assert.equal(packageStatus(result['9']), 'Berjalan');
});

test('server principal sees exactly the packages the server returned', () => {
  const principal = serverPrincipal('Admin', ['3', '12']);
  assert.deepEqual(principal.packageIds, ['3', '12']);
  assert.equal(principal.source, 'server');
});

test('today follows the server date (WIB), not the browser clock', async () => {
  const { localToday } = await import('./serverPackages');
  // 00:30 on 6 Dec in UTC+8 is still 5 Dec 23:30 in Jakarta: the server would refuse 6 Dec as "in the future".
  assert.equal(localToday(new Date('2026-12-05T16:30:00Z')), '2026-12-05');
  assert.equal(localToday(new Date('2026-12-05T17:30:00Z')), '2026-12-06');
});
