import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const at = path => new URL(path, import.meta.url);
const read = path => readFileSync(at(path), 'utf8');
const sql = name => read(existsSync(at(`../db-reference/${name}-applied.sql`))
  ? `../db-reference/${name}-applied.sql` : `../proposals/${name}-candidate.sql`);

test('new R28 gates are fail-closed and documented', () => {
  for (const [file, gate] of [['stage6-formulir-r28', 'STAGE6_R28_FORMULIR_RPC'], ['lampiran-r28', 'RIWAYAT_LAMPIRAN_R28_RPC'], ['jatuh-tempo-r28', 'JATUH_TEMPO_R28_RPC']]) {
    assert.match(read(`../src/routes/${file}.ts`), new RegExp(`process\\.env\\.${gate} !== 'true'`), gate);
    assert.match(read('../../README.md'), new RegExp(`\\| \`${gate}\` \\|`), gate);
    assert.match(read('../.env copy.example'), new RegExp(`^${gate}=false$`, 'm'), gate);
  }
  const form = read('../src/routes/stage6-formulir-r28.ts');
  assert.match(form, /router\.use\(denyAdminWorkflowWrites\)/);
  for (const line of form.split(/\r?\n/).filter(l => /^router\.(get|post|put|patch|delete)\(/.test(l))) assert.match(line, /formulirGate/, line);
});

test('the form table is closed to direct access and cancelled forms are kept', () => {
  const form = sql('r28-9-formulir-lendutan');
  assert.match(form, /alter table public\.stage6_r28_formulir enable row level security/);
  assert.match(form, /revoke all on public\.stage6_r28_formulir from public, anon, authenticated/);
  assert.doesNotMatch(form, /delete from public\.stage6_r28_formulir/);
});

test('the nightly reminder job opens no correction cases', () => {
  const due = sql('r28-11-jatuh-tempo');
  assert.doesNotMatch(due, /insert into/i);
  assert.match(due, /set buka_kasus_otomatis = false/);
});
