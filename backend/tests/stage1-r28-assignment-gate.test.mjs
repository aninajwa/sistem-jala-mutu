import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const route = await readFile(new URL('../src/routes/kalibrasi.ts', import.meta.url), 'utf8');
const readme = await readFile(new URL('../../README.md', import.meta.url), 'utf8');
const envExample = await readFile(new URL('../.env copy.example', import.meta.url), 'utf8');

test('R28 assignment routes are fail-closed behind STAGE1_R28_ASSIGNMENT_RPC', () => {
  assert.match(route, /process\.env\.STAGE1_R28_ASSIGNMENT_RPC === 'true'/);
  for (const method of ['post', 'patch']) {
    const start = route.indexOf(`router.${method}('/paket/:id/kalibrasi-r28`);
    assert.notEqual(start, -1, `${method} handler missing`);
    assert.match(route.slice(start, route.indexOf('});', start)), /r28AssignmentGate/);
  }
  assert.match(route, /ApiError\(503,/);
});

test('R28 assignment gate is documented', () => {
  assert.match(readme, /\| `STAGE1_R28_ASSIGNMENT_RPC` \|/);
  assert.match(envExample, /^STAGE1_R28_ASSIGNMENT_RPC=(true|false)$/m);
});
