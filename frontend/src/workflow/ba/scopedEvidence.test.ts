import {scopedVolumeRules} from './scopedVolume';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createDemoWorkflow} from '../demoScenario';
import {appendScopedEvidence,scopedEvidenceFor,scopedEvidenceMutationError,type ScopedEvidenceInput} from './scopedEvidence';
import {workflowMutationError as stageGuard} from '../workflowMutationPermissions';
import {workflowMutationError as storeGuard} from '../access/workflowMutationGuard';
const state={...createDemoWorkflow('complete'),role:'PIC Balai / Pengguna Jasa' as const};
const record=state.dailyRecords.find(r=>r.state==='Tercatat')!;
const input:ScopedEvidenceInput={identity:{packageId:state.project.id,kind:'bertahap',period:0,survey:record.surveyType,auditLevel:1,activityRef:'review_1'},reference:'review_1',recordIds:[record.id],volume:'',unit:'',note:'Cakupan pemeriksaan uji'};
const stage='/entry:Gerbang RNI/LRS';
test('append scoped evidence preserves prior workflow and captures immutable records',()=>{const next=appendScopedEvidence(state,input);assert.deepEqual({...next,baScopedEvidence:undefined},{...state,baScopedEvidence:undefined});const restored=JSON.parse(JSON.stringify(next));assert.deepEqual(scopedEvidenceFor(restored,input.identity)?.records,[record]);assert.equal(scopedEvidenceFor(next,{...input.identity,activityRef:'review_2'}),undefined);const edited=structuredClone(next);edited.dailyRecords.find(r=>r.id===record.id)!.state='Ditahan';assert.equal(scopedEvidenceFor(edited,input.identity)?.records[0].state,'Tercatat');});
test('both mutation guards accept exact append only, reject wrong stage and forged source',()=>{const next=appendScopedEvidence(state,input);assert.equal(stageGuard(state,next,stage),undefined);assert.equal(storeGuard(state,next,state.role),undefined);assert.ok(stageGuard(state,next,'/reports:Penerimaan & termin'));const forged=structuredClone(next);forged.baScopedEvidence![0].records[0].id='forged';assert.ok(storeGuard(state,forged,state.role));const mixed={...next,productionApproval:'Ditolak' as const};assert.ok(storeGuard(state,mixed,state.role));});
test('reject duplicate, deletion, overwrite and unauthorized writer',()=>{const next=appendScopedEvidence(state,input);assert.throws(()=>appendScopedEvidence(next,input));assert.ok(scopedEvidenceMutationError(next,state));const altered=structuredClone(next);altered.baScopedEvidence![0].note='changed';assert.ok(scopedEvidenceMutationError(next,altered));for(const role of ['Admin','Direktorat / Pusat','Penyedia Jasa / Ketua Tim'] as const)assert.throws(()=>appendScopedEvidence({...state,role},input));});
test('acceptance requires source receipt, valid volume and unit',()=>{const id={...input.identity,kind:'penerimaan' as const,activityRef:undefined,acceptanceScope:'T2' as const};const receiptState=structuredClone(state);receiptState.acceptance.partialReceipts.push('BA penerimaan T2');const receipt={...input,identity:id,reference:'BA penerimaan T2',volume:'10',unit:scopedVolumeRules[record.surveyType].unit,...(record.surveyType==='Jembatan'?{bridgeLength:'10'}:{})};assert.throws(()=>appendScopedEvidence({...receiptState,acceptance:{...receiptState.acceptance,partialReceipts:[]}},receipt));assert.throws(()=>appendScopedEvidence(receiptState,{...receipt,volume:'0'}));assert.throws(()=>appendScopedEvidence(receiptState,{...receipt,unit:''}));const next=appendScopedEvidence(receiptState,receipt);assert.equal(scopedEvidenceFor(next,id)?.volume,'10');assert.deepEqual(next.acceptance,receiptState.acceptance);assert.equal(storeGuard(receiptState,next,state.role),undefined);});
import {loadWorkflowPackageStore,PACKAGE_STORE_KEY} from '../packageStore';
import {retainDecisionHistory} from '../workflowRevisions';
import {localPersistence} from '../repository/localPersistence';
test('journaled capture survives actual package store reload',()=>{
 const next=appendScopedEvidence(state,input);
 const journaled={...retainDecisionHistory(state,next),events:[{id:'evidence-test',date:state.simulationDate,actor:state.role,action:'Catat bukti kegiatan',object:input.reference,oldValue:'',newValue:'Bukti'},...state.events]};
 assert.equal(storeGuard(state,journaled,state.role),undefined);
 const oldGet=localPersistence.getItem;const oldWindow=Object.getOwnPropertyDescriptor(globalThis,'window');
 try{Object.defineProperty(globalThis,'window',{configurable:true,value:{}});localPersistence.getItem=key=>key===PACKAGE_STORE_KEY?JSON.stringify({activeRole:state.role,activePackageId:state.project.id,packages:{[state.project.id]:journaled}}):null;const loaded=loadWorkflowPackageStore();assert.deepEqual(loaded.packages[state.project.id].baScopedEvidence,journaled.baScopedEvidence);assert.deepEqual(loaded.packages[state.project.id].acceptance,state.acceptance);}
 finally{localPersistence.getItem=oldGet;if(oldWindow)Object.defineProperty(globalThis,'window',oldWindow);else Reflect.deleteProperty(globalThis,'window');}
});
import {documentIdentityErrors} from './documentContext09';
import {documentActionErrors,documentFingerprint} from './documentWorkflow';
import {documentSourceSnapshot} from './documentSourceSnapshot';
test('stored scoped evidence unlocks drafting but not unverified submission or approval',()=>{
 const next=appendScopedEvidence(state,input);assert.deepEqual(documentIdentityErrors(next,input.identity),[]);
 assert.ok(documentActionErrors({...next,role:'Penyedia Jasa / Ketua Tim'},input.identity,'submit',undefined,0,'').length);
 assert.ok(documentActionErrors(next,input.identity,'approve',undefined,0,'').length);
 assert.ok(documentIdentityErrors(next,{...input.identity,activityRef:'missing'}).length);
});
test('scoped fingerprint and snapshot are independent of later live survey changes',()=>{
 const next=appendScopedEvidence(state,input);const fingerprint=documentFingerprint(next,input.identity);const snapshot=documentSourceSnapshot(next,input.identity);
 const edited=structuredClone(next);edited.dailyRecords.find(r=>r.id===record.id)!.state='Ditahan';
 assert.equal(documentFingerprint(edited,input.identity),fingerprint);assert.deepEqual(documentSourceSnapshot(edited,input.identity),snapshot);
 assert.notEqual(documentFingerprint(edited,{...input.identity,activityRef:'missing'}),fingerprint);
});
import {scopedAutofill} from './scopedAutofill';
import {BA_TEMPLATES} from './baTemplateModel';
test('scoped autofill uses only recorded roads and dates and does not invent volume',()=>{
 const next=appendScopedEvidence(state,input);const template=BA_TEMPLATES.find(t=>t.id==='bertahap')!;
 const values=scopedAutofill(template,next,input.identity);assert.equal(values['word/document.xml:p78:m0'],record.road);assert.equal(values['word/document.xml:p80:m0'],record.date);assert.equal(values['word/document.xml:p79:m0'],undefined);assert.equal(values['word/document.xml:p83:m0'],undefined);
 const changed=structuredClone(next);changed.dailyRecords.find(r=>r.id===record.id)!.road='OTHER ROAD';assert.deepEqual(scopedAutofill(template,changed,input.identity),values);
});

test('evidence correction appends a revision without overwriting old sources, requires exact version and reason',()=>{
 const before=appendScopedEvidence(state,input);
 const correction={...input,supersedesRevision:1,correctionReason:'Perbaiki catatan pemeriksaan',note:'Catatan diperbarui'};
 const after=appendScopedEvidence(before,correction);
 assert.deepEqual(after.baScopedEvidence![0],before.baScopedEvidence![0]);assert.equal(after.baScopedEvidence!.length,2);
 assert.equal(scopedEvidenceFor(after,input.identity)?.note,'Catatan diperbarui');
 assert.equal(stageGuard(before,after,stage),undefined);assert.equal(storeGuard(before,after,state.role),undefined);
 assert.throws(()=>appendScopedEvidence(after,correction));assert.throws(()=>appendScopedEvidence(before,{...correction,correctionReason:' '}));
 assert.notEqual(documentFingerprint(before,input.identity),documentFingerprint(after,input.identity));
 const forged=structuredClone(after);forged.baScopedEvidence![1].supersedesRevision=2;assert.equal(scopedEvidenceFor(forged,input.identity),undefined);assert.ok(storeGuard(before,forged,state.role));
});
