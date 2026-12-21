import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError } from '../auth/client';
import { applyServerPreparation, editPreparationAnswer, preparationActions, preparationAnswerChoices, type ApiRequest, type ServerChecklist } from '../pages/serverPreparation';
import { applyServerVerval, isActiveVervalFormEdit, vervalFormActions } from '../pages/serverStage3Periodic';
import { loadServerCorrections } from '../pages/serverCorrections';
import { blankPackageState } from './packageStore';
import { sourceDocument, sourceDocumentKey } from './sourceDocumentModel';
import { workflowFormIssues } from './repository/workflowReconciliation';
import { PCI_CALIBRATION_METHOD_KEY } from './pciCalibrationMethod';
import { filledSourceFixture } from './testing/sourceFixture';
import { applySubmissionEdit } from './submissionEdit';
import { workflowMutationError } from './workflowMutationPermissions';
import { checkOrSaveSurveyCsv, readImportBatches } from './intake/serverSurveyCsv';
import { readScopedEvidence, saveScopedEvidence } from './ba/serverScopedEvidence';
import { filterReport } from '../reports/query';
import { EMPTY_FILTER, type ReportRow } from '../reports/model';
import { setServerAttachmentTransport } from './repository/serverAttachments';
import { writeHandovers } from './stage6HandoverStore';
import type { HandoverRecord } from './stage6Handover';
import type { OperationalWorkflowState } from './model';

const store=new Map<string,string>();
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
  getItem:(key:string)=>store.get(key)??null,setItem:(key:string,value:string)=>store.set(key,value),
}});
const state=()=>{const base=blankPackageState();return {...base,project:{...base.project,id:'45'}};};
const preparation={paket_id:45,status:'DRAFT',versi:27,review:null};

test('PCI Manual and AI use the submitted form on a clean device and preserve method and missing-answer gates',()=>{
 for (const manual of [true,false]) {
  store.clear();
  const base=state();
  base.project.surveyTypes=['PCI','Lendutan'];
  base.calibrationChecklist.PCI=true;
  base.productionTests.PCI.pciManual=manual;
  const document=sourceDocument('PCI','calibration',manual)!;
  const answers={...filledSourceFixture(document),[PCI_CALIBRATION_METHOD_KEY]:manual?'manual':'ai'};
  const current:OperationalWorkflowState={...base,serverStage1Review:{versions:{PCI:3},submittedAnswers:{PCI:answers}}};
  assert.deepEqual(workflowFormIssues(current).filter(x=>x.message.startsWith('PCI:')),[]);
  assert.ok(workflowFormIssues({...current,serverStage1Review:{versions:{PCI:3},submittedAnswers:{PCI:{[PCI_CALIBRATION_METHOD_KEY]:manual?'manual':'ai'}}}}).some(x=>x.stage==='Tahap 1'));
  current.productionTests.PCI.pciManual=!manual;
  assert.ok(workflowFormIssues(current).some(x=>x.stage==='Tahap 2'&&x.message.includes('metode')));
 }
});

test('only a scoped Balai staged review can withdraw VALID, with its generated reason',()=>{
 const base=state();
 base.role='PIC Balai / Pengguna Jasa';
 base.project.surveyTypes=['Lendutan'];
 base.submission={...base.submission,validationStatus:'VALID',stagedReviews:{Lendutan:{decision:'Sesuai',note:'Sudah diperiksa',reviewedAt:'2026-12-17'}}};
 const next=applySubmissionEdit(base,{stagedReviews:{Lendutan:{decision:'Belum Diperiksa',note:'Ulangi pemeriksaan',reviewedAt:''}}});
 const route='/entry:Gerbang RNI/LRS';
 assert.equal(workflowMutationError(base,next,route),undefined);
 assert.ok(workflowMutationError(base,{...next,submission:{...next.submission,validationMessage:'Bukti unggah baru'}},route));
 assert.ok(workflowMutationError({...base,acceptance:{...base.acceptance,finalAcceptance:true}},next,route));
 assert.ok(workflowMutationError({...base,role:'Direktorat / Pusat'},next,route));
});

test('Tahap 1 and other-package changes do not schedule period writes; explicit draft retains expected version',()=>{
 store.clear();
 const base=state();
 base.role='Penyedia Jasa / Ketua Tim';
 base.project.surveyTypes=['Lendutan'];
 const seeded=applyServerVerval(base,{jadwal:{mulai:'2026-12-01',selesai:'2027-01-02',versi:1},periode:[]});
 assert.equal(isActiveVervalFormEdit(seeded,{scope:'45',phase:'calibration'}),false);
 assert.equal(isActiveVervalFormEdit(seeded,{scope:'46',phase:'consistency'}),false);
 assert.equal(isActiveVervalFormEdit(seeded,{scope:'45::period-2',phase:'consistency'}),false);
 assert.equal(isActiveVervalFormEdit(seeded,{scope:'45',phase:'consistency'}),true);
 const document=sourceDocument('Lendutan','consistency')!;
 if(document.derivedFrom)localStorage.setItem(sourceDocumentKey('45',document.derivedFrom),JSON.stringify({derived:'Ada'}));
 const ready={...seeded,serverStage2Production:{versions:{},submissionVersion:1,status:'DISETUJUI',efektif:true}};
 assert.equal(vervalFormActions(ready),null);
 localStorage.setItem(sourceDocumentKey('45',document.id),JSON.stringify({explicit:'Ada'}));
 assert.equal(vervalFormActions(seeded),null);
 assert.equal(vervalFormActions(ready)?.[0]?.kind,'period');
 assert.deepEqual(vervalFormActions(ready)?.[0],{kind:'period',periode:1,expected_version:0,siklus:{},jawaban:{'Lendutan:consistency':{explicit:'Ada'}}});
});

test('Tahap 0 encodes special answers atomically and uses the refreshed version for a second edit',()=>{
 const base=state();
 const label='Peta dan gambar jembatan';
 const key='sourceReviews:'+label;
 const data={paket_id:45,pengisian:{status:'DRAFT',versi:27},items:[]} as ServerChecklist;
 const actualLabel=Object.keys(base.project.preparation.sourceReviews)[1];
 assert.ok(actualLabel || label);
 const itemLabel=actualLabel || 'Peta dan data jembatan';
 const sourceKey='sourceReviews:'+itemLabel;
 const hydrated=applyServerPreparation(base,data,preparation);
 const prev={...hydrated,serverPreparation:{...hydrated.serverPreparation!,itemIds:{[sourceKey]:2},answers:{[sourceKey]:{answer:'Ya' as const,note:''}}}};
 assert.throws(()=>editPreparationAnswer(prev,'sourceReviews',itemLabel,'Tidak Ada',''),/alasan/);
 assert.deepEqual(preparationActions(prev,editPreparationAnswer(prev,'sourceReviews',itemLabel,'Tidak Ada','Arsip belum tersedia')),
 [{kind:'checklist',expected_version:27,jawaban:[{item_id:2,jawaban:'Tidak Ada',keterangan:'Arsip belum tersedia'}]}]);
 const current={...prev,serverPreparation:{...prev.serverPreparation,version:28}};
 assert.deepEqual(preparationActions(current,editPreparationAnswer(current,'sourceReviews',itemLabel,'Ya','Catatan setelah centang'))?.[0],
 {kind:'checklist',expected_version:28,jawaban:[{item_id:2,jawaban:'Ya',keterangan:'Catatan setelah centang'}]});
 const bridge={...current,project:{...current.project,surveyTypes:['Jembatan' as const]}};
 assert.ok(!preparationAnswerChoices(bridge,'sourceReviews',itemLabel).includes('Tidak Berlaku'));
 assert.ok(key);
});

test('history distinguishes empty, inaccessible, and failed reads',async()=>{
 for(const status of [200,403,503]) {
  const request:ApiRequest=async <T>(path:string)=>{
   if(path.endsWith('/riwayat')&&status!==200)throw new ApiError(status,'Fixture');
   return {data:[]} as T;
  };
  assert.equal((await loadServerCorrections(state(),undefined,request)).serverCorrectionHistory,
   ({200:'loaded',403:'denied',503:'failed'} as Record<number,string>)[status]);
 }
});

test('road constraint excludes unassigned and package-level rows',()=>{
 const row={key:'1',packageId:'45',packageName:'Paket',balai:'Balai',survey:'PCI',date:'',dateBasis:'',status:'Tercatat',reference:'1',context:'',road:'A'} satisfies ReportRow;
 assert.deepEqual(filterReport([row,{...row,road:'B'},{...row,road:undefined}],{...EMPTY_FILTER,road:'A'}),[row]);
});

test('CSV preserves server issue rows, zero-based mapping and confirmed history',async()=>{
 const calls:unknown[]=[];
 const request:ApiRequest=async <T>(path:string,init?:RequestInit)=>{
  assert.equal(path,'/paket/45/impor-csv-r28');
  if(!init?.method)return {data:[{impor_id:7,nama_file:'data.csv',jumlah_baris:2,diimpor_pada:'2026-12-17'}]} as T;
  calls.push(JSON.parse(String(init.body)));
  throw new ApiError(422,'Bermasalah',{disimpan:false,impor_id:null,jumlah_baris:2,jumlah_bermasalah:1,masalah:[{baris:3,masalah:['Ruas di luar paket']}]});
 };
 const result=await checkOrSaveSurveyCsv(45,'data.csv','a,b,c,d',{package:0,balai:1,road:2,survey:3,semester:-1,object:-1},true,request);
 assert.deepEqual(calls,[{nama_file:'data.csv',isi:'a,b,c,d',kolom:{paket_id:0,balai_id:1,ruas_id:2,jenis_survei_id:3},simpan:true}]);
 assert.equal(result.masalah[0].baris,3);
 assert.equal((await readImportBatches(45,undefined,request))[0].impor_id,7);
});

test('activity BA uses server revision, strips browser snapshot fields and reads append-only history',async()=>{
 const input={identity:{packageId:'45',kind:'bertahap' as const,period:0,survey:'PCI' as const,auditLevel:1 as const,activityRef:'PCI_01'},reference:'PCI_01',recordIds:['SESI-1'],note:'Catatan',volume:'',unit:'',supersedesRevision:1,correctionReason:'Perbaiki cakupan'};
 const row={kunci:'45:bertahap:0:PCI:1:activity-PCI_01',revisi:2,data:{...input,records:[],recordedAt:'2026-12-17',actor:'PIC Balai / Pengguna Jasa'}};
 const request:ApiRequest=async <T>(path:string,init?:RequestInit)=>{
  assert.equal(path,'/paket/45/bukti-ba');
  if(!init?.method)return {data:[row]} as T;
  assert.deepEqual(JSON.parse(String(init.body)),{versi:1,data:{kind:'bertahap',survey:'PCI',reference:'PCI_01',recordIds:['SESI-1'],note:'Catatan',activityRef:'PCI_01',correctionReason:'Perbaiki cakupan'}});
  return {data:row} as T;
 };
 assert.equal((await saveScopedEvidence(input,request)).supersedesRevision,1);
 assert.equal((await readScopedEvidence('45',undefined,request)).length,1);
});

test('enabled handover gate uses compare-and-swap and a concurrent same-page write cannot duplicate history',async()=>{
 const entry={id:'a',packageId:'45',survey:'PCI',scope:'Ruas A',evidence:'BA',submittedAt:'2026-12-17',status:'Diajukan',version:1,events:[]} as HandoverRecord;
 let rows:HandoverRecord[]=[];let version=0;let writes=0;
 setServerAttachmentTransport({
  async json<T>(path:string,init?:RequestInit){
   if(path.endsWith('/bukti-ba'))return {data:[]} as T;
   if(init?.method==='PUT'){
    const payload=JSON.parse(String(init.body));assert.equal(payload.versi,version);
    writes++;rows=payload.data.records;version++;
    return {data:{lingkup:'45:stage6-handover',versi:version}} as T;
   }
   return {data:{lampiran:[],tautan:version?[{lingkup:'45:stage6-handover',data:{records:rows},versi:version}]:[]}} as T;
  },
  async blob(){return new Blob();},
 });
 try{
  const saved=writeHandovers('45',[entry],[]);
  await assert.rejects(writeHandovers('45',[entry],[]),/sebelumnya/);
  await saved;
  assert.equal(writes,1);
 } finally {setServerAttachmentTransport(null);}
});

test('transport abort on mutation is unknown and is never retried; the following read can show a committed value',async()=>{
 const {fetchApiResponse,MutationOutcomeUnknown}=await import('../auth/client');
 const original=globalThis.fetch;
 const calls:string[]=[];
 let saved=false;
 const keepAlive=setTimeout(()=>{},1000);
 try{
  globalThis.fetch=async (_url,init)=>{
   const method=init?.method??'GET';calls.push(method);
   if(method==='PUT'){
    saved=true;
    return new Promise((_resolve,reject)=>init?.signal?.addEventListener('abort',()=>reject(init.signal?.reason),{once:true}));
   }
   return Response.json({saved});
  };
  await assert.rejects(fetchApiResponse('http://localhost/test',{method:'PUT'},5),MutationOutcomeUnknown);
  assert.deepEqual(await (await fetchApiResponse('http://localhost/test',{})).json(),{saved:true});
  assert.deepEqual(calls,['PUT','GET']);
 }finally{clearTimeout(keepAlive);globalThis.fetch=original;}
});
