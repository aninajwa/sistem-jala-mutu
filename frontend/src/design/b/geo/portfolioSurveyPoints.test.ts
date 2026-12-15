import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assignedMapPackages, readPortfolioSurveyPoints } from './portfolioSurveyPoints';
import { INITIAL_WORKFLOW } from '../../../workflow/model';
import type { Principal } from '../../../workflow/repository/contracts';

test('Directorate sees its complete assigned list and PIC cannot inherit other packages', () => {
  const packages = Object.fromEntries(['2','3','8'].map(id => [id,{...INITIAL_WORKFLOW,project:{...INITIAL_WORKFLOW.project,id}}]));
  const principal:Principal = {id:'fixture',role:'Direktorat / Pusat',source:'server',packageIds:['2','3','99'],balaiIds:[]};
  assert.deepEqual(assignedMapPackages(principal,packages),['2','3']);
  assert.deepEqual(assignedMapPackages({...principal,role:'PIC Balai / Pengguna Jasa',packageIds:['3']},packages),['3']);
  assert.deepEqual(assignedMapPackages({...principal,role:'Admin'},packages),[]);
});

test('portfolio joins scoped daily record, object and road and reports partial unavailability', async () => {
  const results = await readPortfolioSurveyPoints(['2','3','4'],new AbortController().signal,async <T>(path:string) => {
    const id=Number(path.split('/')[2]);
    if (id===4) throw new Error('unavailable');
    const row={lokasi_id:5,paket_id:id,ruas_id:6,jenis_survei_id:7,semester:1,jembatan_id:null,lereng_id:null,nomor_ruas:'006',nama_ruas:'Fixture',kode_survei:'IRI',nama_survei:'IRI',selectable:true};
    const object={objek_id:8,lokasi_id:5,versi:1,aktif:true,linked:true,referensi_objek:'Objek fixture',referensi_sumber:'Kontrak fixture',varian:'Kelas 1'};
    if (path.endsWith('lokasi-pekerjaan')) return {data:[row]} as T;
    if (path.endsWith('objek-pekerjaan')) return {enabled:true,data:{paket_id:id,scope_version:1,locations:[row],objects:[object]}} as T;
    return {data:[{sesi_id:9,ruas_id:6,jenis_kode:'IRI',data:{locationId:5,objectId:8,technicalData:{latitude:'-7.08',longitude:'112.07'}}},
      {sesi_id:10,ruas_id:123,jenis_kode:'IRI',data:{locationId:5,objectId:8,technicalData:{latitude:'-7.08',longitude:'112.07'}}}]} as T;
  });
  assert.deepEqual(results.points.map(p=>[p.id,p.road,p.objectId]),[['2:9','006 Fixture',8],['3:9','006 Fixture',8]]);
  assert.deepEqual(results.unavailable,['4']);
});
