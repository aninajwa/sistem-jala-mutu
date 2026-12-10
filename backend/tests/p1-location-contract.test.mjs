import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read=path=>readFile(new URL(path,import.meta.url),'utf8');
const sql=await read('../proposals/package-road-membership-assignment-candidate.sql');
const route=await read('../src/routes/ruas-jalan.ts');
const auth=await read('../src/middleware/auth.ts');
const spec=await read('../openapi.yaml');
test('static: write checks scope version and membership under package lock before insert',()=>{
 const start=sql.indexOf('create or replace function app_private.tambah_lokasi_ruas_paket_berversi');
 const end=sql.indexOf('-- The original RPC',start);
 const fn=sql.slice(start,end);
 const lock=fn.indexOf('for update;'); const version=fn.indexOf('p_expected_scope_version <> v_scope_version'); const scope=fn.indexOf('from public.paket_survei_kontrak ps'); const insert=fn.indexOf('insert into public.lokasi_pekerjaan');
 assert.ok(lock>=0&&version>lock&&scope>version&&insert>scope);
 assert.match(fn,/errcode = 'PT409'/);
});
test('static: legacy wrapper, new wrapper and RPC grants remain explicit',()=>{
 assert.match(sql,/select app_private\.tambah_lokasi_ruas_paket_berversi\(\$1,\$2,\$3,\$4,null::integer\)/);
 assert.match(sql,/revoke all on function public\.tambah_lokasi_ruas_paket_berversi\(integer,integer,integer,integer,integer\) from public, anon/);
 assert.match(sql,/grant execute on function public\.baca_lokasi_paket_p1\(integer\) to authenticated/);
 assert.doesNotMatch(sql,/grant\s+(insert|update|delete|all)\s+on\s+(table\s+)?public\.lokasi_pekerjaan/i);
});
test('static: PIC scope and active identity remain checked; location read reuses package authorization',()=>{
 assert.match(sql,/for share of u/);assert.match(sql,/r\.nama = 'admin'/);assert.match(sql,/pp\.scope_balai_id = p_balai_id/);assert.match(sql,/perform app_private\.baca_scope_survei_kontrak\(array\[p_paket_id\]\)/);
});
test('static: API fails closed on old option contract and uses versioned RPC',()=>{
 assert.match(route,/hasOwnProperty\.call\(data, 'scope_version'\)/);assert.match(route,/readDeclaredSurveyScopes/);assert.match(route,/p_expected_scope_version: scope\.version/);assert.match(route,/rpc\/tambah_lokasi_ruas_paket_berversi/);
});
test('static: new API documented and sensitive identity reads bypass cache',()=>{
 assert.match(spec,/\/paket\/\{id\}\/lokasi-pekerjaan:/);assert.match(spec,/expected_scope_version: \{ type: integer/);assert.match(auth,/resolveIdentity\(token, false\)/);assert.match(auth,/if \(cache\) rememberIdentity\(identity\)/);
});
