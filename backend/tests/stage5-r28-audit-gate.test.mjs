import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const route = await readFile(new URL('../src/routes/stage5-r28.ts', import.meta.url), 'utf8');
const readme = await readFile(new URL('../../README.md', import.meta.url), 'utf8');
const envExample = await readFile(new URL('../.env copy.example', import.meta.url), 'utf8');

test('R28 audit routes are fail-closed behind STAGE5_R28_AUDIT_RPC', () => {
  assert.match(route, /process\.env\.STAGE5_R28_AUDIT_RPC === 'true'/);
  for (const line of route.split(/\r?\n/).filter(l => /^router\.(get|post|put|patch|delete)\(/.test(l))) {
    assert.match(line, /r28AuditGate/, line);
  }
  assert.equal(route.split(/\r?\n/).filter(l => /^router\.(get|post|put)\(/.test(l)).length, 2);
  assert.match(route, /ApiError\(503,/);
});

test('R28 audit gate is documented', () => {
  assert.match(readme, /\| `STAGE5_R28_AUDIT_RPC` \|/);
  assert.match(envExample, /^STAGE5_R28_AUDIT_RPC=(true|false)$/m);
});
