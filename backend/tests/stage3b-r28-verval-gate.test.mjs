import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const route = await readFile(new URL('../src/routes/stage3b-r28.ts', import.meta.url), 'utf8');
const readme = await readFile(new URL('../../README.md', import.meta.url), 'utf8');
const envExample = await readFile(new URL('../.env copy.example', import.meta.url), 'utf8');

test('R28 verval routes are fail-closed behind STAGE3B_R28_VERVAL_RPC', () => {
  assert.match(route, /process\.env\.STAGE3B_R28_VERVAL_RPC === 'true'/);
  for (const line of route.split(/\r?\n/).filter(l => /^router\.(get|post|put|patch|delete)\(/.test(l))) {
    assert.match(line, /r28VervalGate/, line);
  }
  assert.equal(route.split(/\r?\n/).filter(l => /^router\.(get|post|put)\(/.test(l)).length, 3);
  assert.match(route, /ApiError\(503,/);
});

test('R28 verval gate is documented', () => {
  assert.match(readme, /\| `STAGE3B_R28_VERVAL_RPC` \|/);
  assert.match(envExample, /^STAGE3B_R28_VERVAL_RPC=(true|false)$/m);
});
