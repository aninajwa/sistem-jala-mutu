import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const route = await read('../src/routes/impor-csv-r28.ts');
const readme = await read('../../README.md');
const envExample = await read('../.env copy.example');

test('CSV import routes are fail-closed behind IMPOR_CSV_R28_RPC', () => {
  assert.match(route, /process\.env\.IMPOR_CSV_R28_RPC === 'true'/);
  const lines = route.split(/\r?\n/).filter(l => /^router\.(get|post|put|patch|delete)\(/.test(l));
  assert.equal(lines.length, 2);
  for (const line of lines) assert.match(line, /importGate/, line);
  assert.match(route, /ApiError\(503,/);
});

test('CSV import gate is documented and off until its SQL is installed', () => {
  assert.match(readme, /\| `IMPOR_CSV_R28_RPC` \|/);
  assert.match(envExample, /^IMPOR_CSV_R28_RPC=false$/m);
});
