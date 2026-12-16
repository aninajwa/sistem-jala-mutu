import { test } from 'node:test';
import assert from 'node:assert/strict';
import { packageSurveyPoints } from './packageSurveyPoints';
import type { LocationRow } from '../../../pages/serverPackageLocations';
import type { WorkObjectsSnapshot } from '../../../pages/serverWorkObjects';

const loc: LocationRow = {lokasi_id:4,paket_id:14,ruas_id:7,jenis_survei_id:8,semester:1,kode_survei:'IRI',nama_survei:'IRI',nomor_ruas:null,nama_ruas:null,jembatan_id:null,lereng_id:null};
const snapshot: WorkObjectsSnapshot = {enabled:true,data:{paket_id:14,scope_version:1,locations:[{...loc,selectable:true}],objects:[
  {objek_id:9,lokasi_id:4,versi:1,aktif:true,linked:true,referensi_objek:'Segmen',referensi_sumber:'Registri',varian:'Kelas 1'},
]}};
const data = {locationId:4,objectId:9,technicalData:{latitude:'-7.08',longitude:'112.07'}};
const record = {sesi_id:20,ruas_id:7,jenis_kode:'IRI',data};
test('maps only georeferenced daily records linked to the scoped package, road, survey and object', () => {
  assert.equal(packageSurveyPoints(14,[record,record], [loc], snapshot).length,1);
  for (const rejected of [{...record,ruas_id:99},{...record,jenis_kode:'PCI'},{...record,data:{...data,objectId:11}},
    {...record,data:{...data,technicalData:{latitude:'',longitude:'112.07'}}},{...record,data:{...data,technicalData:{latitude:'0',longitude:'0'}}}])
    assert.deepEqual(packageSurveyPoints(14,[rejected],[loc],snapshot),[]);
  assert.deepEqual(packageSurveyPoints(15,[record],[loc],snapshot),[]);
  assert.deepEqual(packageSurveyPoints(14,[record],[loc],undefined),[]);
});
