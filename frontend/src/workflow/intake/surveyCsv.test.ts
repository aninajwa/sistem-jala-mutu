import assert from 'node:assert/strict';
import test from 'node:test';
import type { LocationRow } from '../../pages/serverPackageLocations';
import { defaultColumnMapping, mappingProblem, parseSurveyCsv, surveyCsvIssues, validateSurveyCsv } from './surveyCsv';

const header = 'paket_id;balai_id;ruas_id;jenis_survei_id;semester;catatan';
const location = (id: number, road: number, survey: number, semester: number | null, packageId = 32): LocationRow => ({
  lokasi_id: id, paket_id: packageId, ruas_id: road, jenis_survei_id: survey, semester,
  jembatan_id: null, lereng_id: null, nomor_ruas: null, nama_ruas: null, kode_survei: null, nama_survei: null,
});
const scope = { packageId: 32, balaiId: 3, locations: [location(1, 9, 4, 1), location(2, 10, 8, null), location(3, 11, 4, 2, 31)] };
const check = (text: string) => {
  const csv = parseSurveyCsv(text);
  return validateSurveyCsv(csv, defaultColumnMapping(csv.headers), scope);
};

test('reads BOM, escaped quotes, delimiters and physical line numbers', () => {
  const csv = parseSurveyCsv(`\uFEFF${header}\r\n32;3;9;4;1;"teks;""a""\r\nb"\r\n32;3;10;8;;ok`);
  assert.equal(csv.records[0].cells[5], 'teks;"a"\nb');
  assert.equal(csv.records[1].line, 4);
  assert.deepEqual(parseSurveyCsv('"A B",D\na,b').headers, ['A B', 'D']);
  assert.deepEqual(parseSurveyCsv('A\tD\na\tb').headers, ['A', 'D']);
});
test('rejects malformed files and enforces processing limits', () => {
  assert.throws(() => parseSurveyCsv('a,b\n2,"3'), /belum ditutup/);
  assert.throws(() => parseSurveyCsv('a,b\n2,"3"x'), /Pemisah/);
  assert.throws(() => parseSurveyCsv('a,b\n2\0,3'), /UTF-8/);
  assert.throws(() => parseSurveyCsv('a,b\n' + '1,2\n'.repeat(10_001)), /10.000/);
  assert.throws(() => parseSurveyCsv('a,'.repeat(128) + 'b\n0,1'), /128/);
});
test('requires explicit mapping where headers are duplicated and prevents reuse', () => {
  const mapping = defaultColumnMapping(['Paket_id', 'paket_id', 'balai_id', 'ruas_id', 'jenis_survei_id']);
  assert.equal(mapping.package, -1);
  assert.match(mappingProblem(mapping, 5), /Pilih kolom/);
  assert.match(mappingProblem({ ...mapping, package: mapping.balai }, 5), /kolom berbeda/);
  assert.equal(mappingProblem({ ...mapping, package: 0 }, 5), '');
});
test('checks package, assigned Balai, road-survey pair and semester in a multisurvey package', () => {
  const result = check(`${header}
32;3;9;4;1;ok
32;3;10;8;;ok
32;3;9;8;;pasangan salah
33;5;11;4;2;asing
32;3;9;4;2;semester salah
32;3;10;8;x;semester bukan ID
;;;;;
32;3;9;4;1`);
  assert.deepEqual(result.map(row => row.issues.length), [0, 0, 1, 3, 1, 1, 3, 1]);
});
test('flags only exact repeated contents and exports no user-supplied cells', () => {
  const result = check(`${header}
32;3;9;4;1;=payload
32;3;9;4;1;lain
32;3;9;4;1;=payload`);
  assert.equal(result[0].issues.length, 0);
  assert.equal(result[1].issues.length, 0);
  assert.deepEqual(surveyCsvIssues(result), [['Baris CSV', 'Masalah identitas atau format'], ['4', 'Isi baris sama dengan baris 2.']]);
});

test('validates optional object against its active assigned location and does not guess a link', () => {
  const csv = parseSurveyCsv(`${header};objek_id\n32;3;9;4;1;ok;21\n32;3;10;8;;salah lokasi;21\n32;3;9;4;1;asing;99`);
  const mapping = defaultColumnMapping(csv.headers);
  const objects = {
    enabled: true as const, data: { paket_id: 32, scope_version: 1, locations: [],
      objects: [{objek_id:21, lokasi_id:1, versi:1, linked:true, referensi_objek:'Segmen', referensi_sumber:'Registry', varian:null, aktif:true}] },
  };
  assert.deepEqual(validateSurveyCsv(csv, mapping, {...scope, objects}).map(row => row.issues.length), [0, 1, 1]);
  assert.match(validateSurveyCsv(csv, mapping, scope)[0].issues[0], /belum tersedia/);
});
