import assert from 'node:assert/strict';
import test from 'node:test';
import { createDemoWorkflow } from '../demoScenario';
import { acceptanceRecordCandidates, filterAcceptanceRecords } from './acceptanceRecordSelection';

test('cakupan hanya memuat rekaman unik dari ruas dan survei paket', () => {
  const state = createDemoWorkflow('complete');
  state.project.surveyTypes = ['IRI'];
  state.project.routes = ['Ruas A', 'Ruas B'];
  const first = { ...state.dailyRecords[0], id: '1', surveyType: 'IRI' as const, road: 'Ruas A', state: 'Tercatat' as const, date: '2026-05-01', objectId: 8 };
  state.dailyRecords = [
    first, { ...first, id: '2', objectId: 9 }, { ...first, id: '3', date: '2026-05-03' },
    { ...first, id: '4', road: 'Ruas B' }, { ...first, id: '5', road: 'Di luar paket' },
    { ...first, id: '6', state: 'Ditahan' }, { ...first, id: '7' }, { ...first, id: '7', surveyType: 'PCI' },
  ];
  const candidates = acceptanceRecordCandidates(state, 'IRI');
  assert.deepEqual(candidates.map(record => record.id), ['1', '2', '3', '4']);
  assert.deepEqual(acceptanceRecordCandidates(state, 'PCI'), []);
  const result = filterAcceptanceRecords(candidates, { road: 'Ruas A', object: '8', from: '2026-05-01', to: '2026-05-01' });
  assert.deepEqual(result.map(record => record.id), ['1']);
});
