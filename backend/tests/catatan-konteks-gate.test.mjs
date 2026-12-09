import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const route = await readFile(new URL('../src/routes/catatan-konteks.ts', import.meta.url), 'utf8');
const readme = await readFile(new URL('../../README.md', import.meta.url), 'utf8');
const envExample = await readFile(new URL('../.env copy.example', import.meta.url), 'utf8');

test('R28 context note routes are fail-closed behind CATATAN_KONTEKS_RPC', () => {
  assert.match(route, /process\.env\.CATATAN_KONTEKS_RPC === 'true'/);
  for (const line of route.split(/\r?\n/).filter(l => /^router\.(get|post|put|patch|delete)\(/.test(l))) {
    assert.match(line, /catatanGate/, line);
  }
  assert.equal(route.split(/\r?\n/).filter(l => /^router\.(get|post|put|patch)\(/.test(l)).length, 5);
  assert.match(route, /ApiError\(503,/);
});

test('R28 context note gate is documented', () => {
  assert.match(readme, /\| `CATATAN_KONTEKS_RPC` \|/);
  assert.match(envExample, /^CATATAN_KONTEKS_RPC=(true|false)$/m);
});
