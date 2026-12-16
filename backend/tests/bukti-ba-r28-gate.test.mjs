import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const at = path => new URL(path, import.meta.url);
const read = path => readFileSync(at(path), 'utf8');
const route = read('../src/routes/bukti-ba-r28.ts');
const lampiran = read('../src/routes/lampiran-r28.ts');
const sql = read(existsSync(at('../db-reference/r28-3-bukti-dan-celah-applied.sql'))
  ? '../db-reference/r28-3-bukti-dan-celah-applied.sql' : '../proposals/r28-3-bukti-dan-celah-candidate.sql');

test('BA activity evidence is fail-closed, read-only for Admin and documented', () => {
  assert.match(route, /process\.env\.BUKTI_BA_R28_RPC !== 'true'/);
  assert.match(route, /router\.use\(denyAdminWorkflowWrites\)/);
  const lines = route.split(/\r?\n/).filter(l => /^router\.(get|post|put|patch|delete)\(/.test(l));
  assert.equal(lines.length, 2);
  for (const line of lines) assert.match(line, /buktiGate/, line);
  assert.match(lampiran, /process\.env\.BUKTI_BA_R28_RPC !== 'true'/, 'versioned links need the same SQL');
  assert.match(read('../../README.md'), /\| `BUKTI_BA_R28_RPC` \|/);
  assert.match(read('../.env copy.example'), /^BUKTI_BA_R28_RPC=false$/m);
});

test('evidence table is closed to direct access and is only appended to', () => {
  assert.match(sql, /alter table public\.bukti_ba_r28 enable row level security/);
  assert.match(sql, /revoke all on public\.bukti_ba_r28 from public, anon, authenticated/);
  assert.doesNotMatch(sql, /(update|delete from) public\.bukti_ba_r28/);
});
