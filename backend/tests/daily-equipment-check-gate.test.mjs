import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const route = await readFile(new URL('../src/routes/survei.ts', import.meta.url), 'utf8');
const readme = await readFile(new URL('../../README.md', import.meta.url), 'utf8');
const envExample = await readFile(new URL('../.env copy.example', import.meta.url), 'utf8');

function handler(method) {
  const start = route.indexOf(`router.${method}('/paket/:id/pemeriksaan-harian-alat'`);
  assert.notEqual(start, -1, `${method} handler missing`);
  const next = route.indexOf('router.', start + 10);
  return route.slice(start, next === -1 ? undefined : next);
}

test('daily equipment check routes are fail-closed behind DAILY_EQUIPMENT_CHECK_RPCS', () => {
  assert.match(route, /process\.env\.DAILY_EQUIPMENT_CHECK_RPCS === 'true'/);
  for (const method of ['get', 'post']) {
    const body = handler(method);
    const gate = body.indexOf('dailyEquipmentCheckEnabled()');
    const rpc = body.indexOf('supabaseRequest(');
    assert.ok(gate !== -1 && gate < rpc, `${method} must check the gate before calling Supabase`);
    assert.match(body, /ApiError\(503,/);
  }
});

test('daily equipment check gate is documented', () => {
  assert.match(readme, /\| `DAILY_EQUIPMENT_CHECK_RPCS` \|/);
  assert.match(envExample, /^DAILY_EQUIPMENT_CHECK_RPCS=(true|false)$/m);
});
