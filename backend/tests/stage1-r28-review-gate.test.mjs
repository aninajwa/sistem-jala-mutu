import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const route = await readFile(new URL('../src/routes/stage1-r28.ts', import.meta.url), 'utf8');
const readme = await readFile(new URL('../../README.md', import.meta.url), 'utf8');
const envExample = await readFile(new URL('../.env copy.example', import.meta.url), 'utf8');

test('R28 review routes are fail-closed behind STAGE1_R28_REVIEW_RPC', () => {
  assert.match(route, /process\.env\.STAGE1_R28_REVIEW_RPC === 'true'/);
  for (const [method, path] of [['get', ''], ['put', '/checklist'], ['put', '/review'], ['post', '/review/:kode/tanggapan']]) {
    const start = route.indexOf(`router.${method}('/paket/:id/tahap1-r28${path}`);
    assert.notEqual(start, -1, `${method} handler missing`);
    assert.match(route.slice(start, route.indexOf('});', start)), /r28ReviewGate/);
  }
  assert.match(route, /ApiError\(503,/);
});

test('R28 review gate is documented', () => {
  assert.match(readme, /\| `STAGE1_R28_REVIEW_RPC` \|/);
  assert.match(envExample, /^STAGE1_R28_REVIEW_RPC=(true|false)$/m);
});
