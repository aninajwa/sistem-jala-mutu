import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const route = await readFile(new URL('../src/routes/koreksi-r28.ts', import.meta.url), 'utf8');
const readme = await readFile(new URL('../../README.md', import.meta.url), 'utf8');
const envExample = await readFile(new URL('../.env copy.example', import.meta.url), 'utf8');

test('R28 correction case routes are fail-closed behind KOREKSI_R28_RPC', () => {
  assert.match(route, /process\.env\.KOREKSI_R28_RPC === 'true'/);
  for (const line of route.split(/\r?\n/).filter(l => /^router\.(get|post|put|patch|delete)\(/.test(l))) {
    assert.match(line, /koreksiGate/, line);
  }
  assert.equal(route.split(/\r?\n/).filter(l => /^router\.(get|post|put)\(/.test(l)).length, 3);
  assert.match(route, /ApiError\(503,/);
});

test('R28 correction case gate is documented', () => {
  assert.match(readme, /\| `KOREKSI_R28_RPC` \|/);
  assert.match(envExample, /^KOREKSI_R28_RPC=(true|false)$/m);
});
