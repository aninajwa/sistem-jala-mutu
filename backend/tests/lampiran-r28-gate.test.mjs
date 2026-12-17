import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const route = await readFile(new URL('../src/routes/lampiran-r28.ts', import.meta.url), 'utf8');
const readme = await readFile(new URL('../../README.md', import.meta.url), 'utf8');
const envExample = await readFile(new URL('../.env copy.example', import.meta.url), 'utf8');

test('R28 attachment routes are fail-closed behind LAMPIRAN_R28_RPC', () => {
  assert.match(route, /process\.env\.LAMPIRAN_R28_RPC !== 'true'/);
  const routes = route.split(/\r?\n/).filter(l => /^router\.(get|post|put|patch|delete)\(/.test(l));
  assert.equal(routes.length, 7);
  for (const line of routes) { assert.match(line, /lampiranGate/, line); if (line.includes('/riwayat')) assert.match(line, /riwayatGate/, line); }
  assert.match(route, /router\.use\(denyAdminWorkflowWrites\)/);
});

test('R28 attachment uploads accept only PDF, JPG and PNG up to 10 MB and check the file content', () => {
  assert.match(route, /const MAX = 10 \* 1024 \* 1024/);
  assert.deepEqual([...route.matchAll(/^  '([a-z/]+)': \{ ext:/gm)].map(m => m[1]), ['application/pdf', 'image/jpeg', 'image/png']);
  assert.match(route, /type\.magic\(file\.buffer\)/);
});

test('R28 attachment gate is documented', () => {
  assert.match(readme, /\| `LAMPIRAN_R28_RPC` \|/);
  assert.match(envExample, /^LAMPIRAN_R28_RPC=(true|false)$/m);
});
