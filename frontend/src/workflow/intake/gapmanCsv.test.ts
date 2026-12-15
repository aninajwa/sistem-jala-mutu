import assert from 'node:assert/strict';
import test from 'node:test';
import { gapmanCsvAdapter as adapter } from './gapmanCsv';

const banner = 'Device: GAPMAN\r\nSerial no: QA\r\nTest time: 01.01.2025\r\n\r\n';
const header = 'Distance (m),Elevation (mm),IRI (mm/m),Latitude,Longitude';

test('GAPMAN export keeps original line and handles the empty trailing instrument column', () => {
  const input = `\uFEFF${banner}${header},\r\n0,-1,1,-6,106,\r\n2,0,2,-6,106,\r\n`;
  assert.equal(adapter.matches(input), true);
  const rows = adapter.validate(adapter.parse(input));
  assert.deepEqual(rows.map(row => row.line), [6, 7]);
  assert.deepEqual(rows.map(row => row.issues), [[], []]);
  assert.equal(adapter.matches('paket_id;balai_id'), false);
});

test('rejects bad numbers, coordinates, duplicate measurements and populated unknown columns', () => {
  const rows = adapter.validate(adapter.parse(`${banner}${header},\n0,1,1,-6,106,\n0.0,1,1,-6,106,\n1,3,abc,-6,106,\n2,3,4,-91,106,\n3,3,4,-6,106,extra\n4,3,-4,-6,106,`));
  assert.deepEqual(rows.map(row => row.issues.length), [0, 1, 1, 1, 1, 1]);
  assert.throws(() => adapter.parse(`${banner}Other Column\n456`), /Judul kolom/);
});
