import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, MutationOutcomeUnknown } from '../auth/client';
import { readLendutanForms,mutateLendutanForm,lendutanSource,type LendutanForm } from '../pages/serverLendutanAcceptance';
import type { ApiRequest } from '../pages/serverPreparation';
import { blankPackageState } from './packageStore';
import { attachmentLocked } from './attachmentLock';
import type { CorrectionCase } from './model';
import { downloadHistoricalAttachment,loadAttachmentHistory,type HistoricalAttachment } from './repository/serverAttachmentHistory';
import { auditAnswerNeedsNote } from './auditItemReview';
import { PartialRecordHold,runServerActions } from '../pages/serverWorkflow';
import { filledSourceFixture } from './testing/sourceFixture';
import { sourceDocument } from './sourceDocumentModel';
import { workflowFormIssues } from './repository/workflowReconciliation';
import { PCI_CALIBRATION_METHOD_KEY } from './pciCalibrationMethod';
import { acceptanceActions,runAcceptanceActions,applyServerAcceptance } from '../pages/serverStage6Acceptance';

const formId='11111111-1111-4111-8111-111111111111';
const answers={'t47:r1:c2':'FWD','value:t48:r2:c5':'1,25','value:t48:r2:c6':'20'};
const row:LendutanForm={formulir_id:formId,...lendutanSource,versi:1,jawaban:answers,lengkap:false,terkunci:false,
 belum_diisi:[{kunci:'t48',label:'Rincian data'}],catatan_kurang:[],diubah_pada:'2026-12-17'};
test('Lendutan sends the complete map and reconciles committed timeout with one GET and no duplicate PUT',async()=>{
 const calls:string[]=[];
 const request:ApiRequest=async <T>(url:string,init?:RequestInit)=>{
  calls.push(`${init?.method??'GET'} ${url}`);
  if(init?.method==='PUT'){
   assert.deepEqual(JSON.parse(String(init.body)),{expected_version:0,...lendutanSource,jawaban:answers});
   throw new MutationOutcomeUnknown();
  }
  return {data:[row]} as T;
 };
 const result=await mutateLendutanForm('45',formId,0,answers,request);
 assert.equal(result.confirmed,true);
 assert.deepEqual(calls,[`PUT /paket/45/tahap6-r28/formulir/LENDUTAN/${formId}`,'GET /paket/45/tahap6-r28/formulir/LENDUTAN']);
});
test('conflicting different answers are returned for inspection without claiming persistence',async()=>{
 const request:ApiRequest=async <T>(_url:string,init?:RequestInit)=>{
  if(init?.method==='PUT')throw new ApiError(409,'Versi basi');
  return {data:[{...row,jawaban:{'t47:r1:c2':'LWD'}}]} as T;
 };
 const result=await mutateLendutanForm('45',formId,0,answers,request);
 assert.equal(result.confirmed,false);
 assert.equal(result.message,'Versi basi');
 assert.equal(result.forms[0].jawaban['t47:r1:c2'],'LWD');
});
test('cancellation uses a version query and checks the non-cancelled list afterwards',async()=>{
 const request:ApiRequest=async <T>(url:string,init?:RequestInit)=>{
  if(init?.method==='DELETE'){
   assert.ok(url.endsWith(`/${formId}?versi=1`));
   return {data:{formulir_id:formId}} as T;
  }
  return {data:[]} as T;
 };
 assert.equal((await mutateLendutanForm('45',formId,1,null,request)).confirmed,true);
 const gated:ApiRequest=async()=>{throw new ApiError(503,'Formulir penerimaan belum diaktifkan');};
 await assert.rejects(readLendutanForms('45',undefined,gated),{status:503});
});
test('accepted evidence reopens only the matching case, stage, survey, record or period',()=>{
 const base=blankPackageState();base.project.id='45';base.acceptance.finalAcceptance=true;
 base.corrections=[{id:'17',status:'Disetujui',surveyType:'PCI',blockedStage:'Verval 14 hari',cyclePeriod:2,linkedRecordId:'SESI-3'} as CorrectionCase];
 assert.equal(attachmentLocked(base,'45::correction::17:photo'),false);
 assert.equal(attachmentLocked(base,'45::correction::18:photo'),true);
 assert.equal(attachmentLocked(base,'45:stage3b-2'),false);
 assert.equal(attachmentLocked(base,'45:stage3b-1'),true);
 assert.equal(attachmentLocked(base,'45:harian:SESI-3'),false);
 assert.equal(attachmentLocked(base,'45:harian:SESI-31'),true);
 assert.equal(attachmentLocked(base,'45:stage6-report'),true);
 base.corrections[0].status='Ditutup';
 assert.equal(attachmentLocked(base,'45:stage3b-2'),true);
 base.acceptance.finalAcceptance=false;
 assert.equal(attachmentLocked(base,'45:stage6-report'),false);
});
test('attachment history keeps replacement metadata, downloads by numeric id, rejects foreign packages and wrong size',async()=>{
 const item:HistoricalAttachment={lampiran_id:8,kunci:'45:stage6-report:documents:1',nama_file:'laporan.pdf',
  mime:'application/pdf',ukuran:3,sha256:'abc',alasan:'DIGANTI',pengganti:{lampiran_id:10,nama_file:'baru.pdf',sha256:'xyz',diunggah_pada:'2026-12-18'},
  diunggah_pada:'2026-12-17',dihapus_pada:'2026-12-18',diunggah_oleh_peran:['penyedia_jasa'],dihapus_oleh_peran:['penyedia_jasa']};
 const request:ApiRequest=async <T>(url:string)=>{assert.equal(url,'/paket/45/lampiran/riwayat');return {data:[item]} as T;};
 assert.equal((await loadAttachmentHistory('45',undefined,request))[0].pengganti?.lampiran_id,10);
 const file=await downloadHistoricalAttachment('45',item,async url=>{assert.ok(url.endsWith('/riwayat/8/berkas'));return new Blob(['123']);});
 assert.equal(file.name,'laporan.pdf');
 await assert.rejects(downloadHistoricalAttachment('46',item,async()=>new Blob(['123'])),/paket/);
 await assert.rejects(downloadHistoricalAttachment('45',item,async()=>new Blob(['12'])),/Ukuran/);
});
test('audit has semantic exemptions and no positive mandatory note',()=>{
 const key='t3:r2:c3';
 for(const value of ['Tidak Ada Data','Tidak Relevan','Tidak Diperlukan','Sesuai','Ya'])
  assert.equal(auditAnswerNeedsNote('PCI',key,value,{}),false);
 for(const value of ['Tidak','Tidak Sesuai','Belum','Rusak','Terlambat','Perlu Perbaikan','Ditolak'])
  assert.equal(auditAnswerNeedsNote('PCI',key,value,{}),true);
 assert.equal(auditAnswerNeedsNote('PCI',key,'Tidak',{'applicable:t3:r2':'no'}),false);
 assert.equal(auditAnswerNeedsNote('PCI','t11:r2:c4','Tidak',{}),false);
});
test('record hold stops after confirmed partial commit and does not retry failed write',async()=>{
 const urls:string[]=[];
 const request:ApiRequest=async <T>(url:string)=>{
  urls.push(url);if(url.endsWith('/2'))throw new MutationOutcomeUnknown();
  return {data:{}} as T;
 };
 const action={stage:'daily',hold:[{kind:'period',periode:1,expected_version:2,siklus:{heldRecordIds:['SESI-1','SESI-2']},jawaban:{}}],
  actions:[1,2,3].map(n=>({kind:'update',sesiId:n,expected_version:3,data:{state:'Ditahan'}}))} as unknown as Parameters<typeof runServerActions>[1];
 await assert.rejects(runServerActions('45',action,request),(error:unknown)=>error instanceof PartialRecordHold&&error.confirmed===1&&error.total===3);
 assert.deepEqual(urls,['/paket/45/tahap3b-r28/periode/1','/paket/45/tahap3a-r28/1','/paket/45/tahap3a-r28/2']);
});
test('PCI Manual and AI keep server-backed calibration and real acceptance adapter request shape',async()=>{
 for(const manual of [true,false]){
  const base=blankPackageState();
  base.project.id='45';base.project.surveyTypes=['PCI','Lendutan'];base.role='PIC Balai / Pengguna Jasa';
  base.calibrationChecklist.PCI=true;base.productionTests.PCI.pciManual=manual;
  const doc=sourceDocument('PCI','calibration',manual)!;
  base.serverStage1Review={versions:{PCI:2},submittedAnswers:{PCI:{...filledSourceFixture(doc),[PCI_CALIBRATION_METHOD_KEY]:manual?'manual':'ai'}}};
  const current=applyServerAcceptance(base,{versi:8,termin:[],data:{}});
  assert.equal(workflowFormIssues(current).some(issue=>issue.message.startsWith('PCI:')),false);
  const updated={...current,acceptance:{...current.acceptance,finalAcceptance:true,acceptanceDecision:'Diterima' as const,finalAcceptanceBa:'BA-uji'}};
  const request:ApiRequest=async <T>(url:string,init?:RequestInit)=>{
   assert.equal(url,'/paket/45/tahap6-r28');assert.equal(init?.method,'PUT');
   const body=JSON.parse(String(init?.body));assert.equal(body.expected_version,8);assert.equal(body.data.finalAcceptance,true);
   return {data:{versi:9}} as T;
  };
  await runAcceptanceActions('45',acceptanceActions(current,updated)!,request);
 }
});
