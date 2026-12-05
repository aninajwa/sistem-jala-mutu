import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const ba = await readFile(new URL('../src/routes/ba-r28.ts', import.meta.url), 'utf8');
const notif = await readFile(new URL('../src/routes/notifikasi-r28.ts', import.meta.url), 'utf8');
const readme = await readFile(new URL('../../README.md', import.meta.url), 'utf8');
const envExample = await readFile(new URL('../.env copy.example', import.meta.url), 'utf8');
const routes = source => source.split(/\r?\n/).filter(l => /^router\.(get|post|put|patch|delete)\(/.test(l));

test('R28 BA routes are fail-closed behind BA_R28_RPC and Admin cannot write', () => {
  assert.match(ba, /process\.env\.BA_R28_RPC !== 'true'/);
  assert.equal(routes(ba).length, 2);
  for (const line of routes(ba)) assert.match(line, /baGate/, line);
  assert.match(ba, /router\.use\(denyAdminWorkflowWrites\)/);
});

test('R28 notification routes are fail-closed behind NOTIFIKASI_R28_RPC and need login', () => {
  assert.match(notif, /process\.env\.NOTIFIKASI_R28_RPC !== 'true'/);
  assert.equal(routes(notif).length, 4);
  for (const line of routes(notif)) assert.match(line, /notifGate, requireAuth/, line);
});

test('R28 BA and notification gates are documented', () => {
  for (const gate of ['BA_R28_RPC', 'NOTIFIKASI_R28_RPC']) {
    assert.match(readme, new RegExp(`\| \`${gate}\` \|`));
    assert.match(envExample, new RegExp(`^${gate}=(true|false)$`, 'm'));
  }
});
