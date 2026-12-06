import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { CalibrationRecord } from './model';
import { dailyAssignedPeople } from './dailyAssignedPeople';
const row = (personInCharge: string, surveyType?: CalibrationRecord['surveyType']): CalibrationRecord =>
  ({personInCharge, surveyType} as CalibrationRecord);
test('daily suggestions use only the selected survey assignment snapshots', () => {
  assert.deepEqual(dailyAssignedPeople([row('A','IRI'),row('B','PCI'),row('C'),row(' A ','IRI'),row('','IRI')],'IRI'), ['A']);
});
test('no assignment does not invent an operator', () => {
  assert.deepEqual(dailyAssignedPeople([row('A','PCI')],'IRI'), []);
});
