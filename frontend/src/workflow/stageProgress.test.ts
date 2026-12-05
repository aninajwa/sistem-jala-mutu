import assert from 'node:assert/strict';
import test from 'node:test';
import { stageProgress } from './stageProgress';

test('stages before the package position are done; the rest have no mark', () => {
  assert.equal(stageProgress('Tahap 2', 'Tahap 0'), 'done');
  assert.equal(stageProgress('Tahap 2', 'Tahap 1'), 'done');
  assert.equal(stageProgress('Tahap 2', 'Tahap 2'), undefined);
  assert.equal(stageProgress('Tahap 2', 'Tahap 3B'), undefined);
});

test('verval 14 hari is running (yellow) while the package is in Tahap 3B, done afterwards', () => {
  assert.equal(stageProgress('Tahap 3A', 'Tahap 3B'), undefined);
  assert.equal(stageProgress('Tahap 3B', 'Tahap 3A'), 'done');
  assert.equal(stageProgress('Tahap 3B', 'Tahap 3B'), 'running');
  assert.equal(stageProgress('Tahap 4', 'Tahap 3B'), 'done');
});

test('a finished package marks every stage done; an unknown position marks none', () => {
  assert.equal(stageProgress('Selesai', 'Tahap 6'), 'done');
  assert.equal(stageProgress('Tahap belum tersedia', 'Tahap 0'), undefined);
});
