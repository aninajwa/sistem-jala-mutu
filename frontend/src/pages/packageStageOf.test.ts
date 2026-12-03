import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDemoWorkflow } from '../workflow/demoScenario';
import { derivePackageStage } from '../workflow/packageStore';
import { packageStageOf } from './packageStageOf';

test('server stage wins over the locally derived stage', () => {
  const state = createDemoWorkflow('start'); state.project.id = '3';
  const stages = { 3: { paket_id: 3, tahap: 'Tahap 5', keterangan: 'Audit', status_paket: 'AKTIF' } } as never;
  assert.equal(packageStageOf(state, stages), 'Tahap 5');
  assert.equal(packageStageOf(state, null), derivePackageStage(state));
  assert.equal(packageStageOf(state, {}), derivePackageStage(state));
});
