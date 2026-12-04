import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const route = await readFile(new URL('../src/routes/admin-data-master.ts', import.meta.url), 'utf8');
const readme = await readFile(new URL('../../README.md', import.meta.url), 'utf8');
const envExample = await readFile(new URL('../.env copy.example', import.meta.url), 'utf8');

test('Admin Data Master read is fail-closed behind ADMIN_MASTER_READ_RPC', () => {
  assert.match(route, /process\.env\.ADMIN_MASTER_READ_RPC !== 'true'/);
  const routes = route.split(/\r?\n/).filter(l => /^router\.(get|post|put|patch|delete)\(/.test(l));
  assert.equal(routes.length, 1);
  for (const line of routes) assert.match(line, /masterGate/, line);
  assert.match(route, /ApiError\(503,/);
});

test('Admin Data Master gate is documented', () => {
  assert.match(readme, /\| `ADMIN_MASTER_READ_RPC` \|/);
  assert.match(envExample, /^ADMIN_MASTER_READ_RPC=(true|false)$/m);
});
