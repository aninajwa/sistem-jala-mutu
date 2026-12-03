import assert from 'node:assert/strict';
import test from 'node:test';
import { derivePackageStage } from '../workflow/packageStore';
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

test('server principal sees exactly the packages the server returned', () => {
  const principal = serverPrincipal('Admin', ['3', '12']);
  assert.deepEqual(principal.packageIds, ['3', '12']);
  assert.equal(principal.source, 'server');
});
