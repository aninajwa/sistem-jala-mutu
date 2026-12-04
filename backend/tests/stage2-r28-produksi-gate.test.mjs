import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const route = await readFile(new URL('../src/routes/stage2-r28.ts', import.meta.url), 'utf8');
const readme = await readFile(new URL('../../README.md', import.meta.url), 'utf8');
const envExample = await readFile(new URL('../.env copy.example', import.meta.url), 'utf8');

test('R28 production routes are fail-closed behind STAGE2_R28_PRODUKSI_RPC', () => {
  assert.match(route, /process\.env\.STAGE2_R28_PRODUKSI_RPC === 'true'/);
  for (const [method, path] of [['get', ''], ['put', '/produksi'], ['post', '/pengajuan'], ['post', '/review'], ['put', '/catatan']]) {
    const start = route.indexOf(`router.${method}('/paket/:id/tahap2-r28${path}`);
    assert.notEqual(start, -1, `${method} handler missing`);
    assert.match(route.slice(start, route.indexOf('});', start)), /r28ProductionGate/);
  }
  assert.match(route, /ApiError\(503,/);
});

test('R28 production gate is documented', () => {
  assert.match(readme, /\| `STAGE2_R28_PRODUKSI_RPC` \|/);
  assert.match(envExample, /^STAGE2_R28_PRODUKSI_RPC=(true|false)$/m);
});
