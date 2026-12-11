import test from 'node:test';
import assert from 'node:assert/strict';
import {INITIAL_WORKFLOW} from '../model';
import {STAGE3B_DOCX_CANDIDATES} from '../stage3bChecklistData.docx-candidate';
import {documentSourceSnapshot} from './documentSourceSnapshot';
import type {BaIdentity} from './documentRepository';
test('snapshot BA PCI AI mengikuti checklist AI, bukan checklist Manual',()=>{
 const memory=new Map<string,string>();Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(k:string)=>memory.get(k)??null,setItem:(k:string,v:string)=>memory.set(k,v),removeItem:(k:string)=>memory.delete(k)}});
 const state=structuredClone(INITIAL_WORKFLOW);state.project.id='isolated';state.productionTests.PCI.pciManual=false;
 const joint:BaIdentity={packageId:'isolated',kind:'duaMingguan',period:1,survey:'PCI',auditLevel:1};
 const ai=STAGE3B_DOCX_CANDIDATES.find(t=>t.survey==='PCI AI'&&t.phase==='periodic14')!;const manual=STAGE3B_DOCX_CANDIDATES.find(t=>t.survey==='PCI Manual'&&t.phase==='periodic14')!;
 const key='jala-mutu-stage3b-docx-isolated-v1';const before=documentSourceSnapshot(state,joint);
 localStorage.setItem(key,JSON.stringify({[`isolated::${manual.id}::test`]:'manual'}));assert.deepEqual(documentSourceSnapshot(state,joint),before);
 localStorage.setItem(key,JSON.stringify({[`isolated::${ai.id}::test`]:'ai'}));assert.notDeepEqual(documentSourceSnapshot(state,joint),before);
 assert.deepEqual(Object.values(documentSourceSnapshot(state,joint).legacyAnswers),['ai']);
});

import {PCI_CALIBRATION_METHOD_KEY} from '../pciCalibrationMethod';
import {sourceDocument,sourceDocumentKey} from '../sourceDocumentModel';
test('P2 calibration BA uses submitted server answers and explicit PCI method, not browser draft or production selector',()=>{
 const memory=new Map<string,string>();Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(k:string)=>memory.get(k)??null,setItem:(k:string,v:string)=>memory.set(k,v),removeItem:(k:string)=>memory.delete(k)}});
 const state=structuredClone(INITIAL_WORKFLOW);state.project.id='server-ba';state.productionTests.PCI.pciManual=true;
 const ai=sourceDocument('PCI','calibration',false)!;localStorage.setItem(sourceDocumentKey('server-ba',ai.id),JSON.stringify({'q:1':'local draft'}));
 const identity:BaIdentity={packageId:'server-ba',kind:'kalibrasi',period:0,survey:'PCI',auditLevel:1};
 state.serverStage1Review={surveyVersions:{PCI:2},reviewVersions:{},submittedAnswers:{PCI:{[PCI_CALIBRATION_METHOD_KEY]:'ai','q:1':'submitted'}},konfirmasi:{status:'DRAFT',versi:1,catatan:null,snapshot_sesuai:false,stage2_allowed:false}};
 const result=documentSourceSnapshot(state,identity);assert.equal(result.sourceTemplateHash,ai.sha256);assert.equal((result.answers as Record<string,string>)['q:1'],'submitted');
 state.serverStage1Review.submittedAnswers={PCI:{'q:1':'unidentified'}};const legacy=documentSourceSnapshot(state,identity);assert.equal(legacy.sourceTemplateHash,undefined);assert.deepEqual(legacy.answers,{});
});

import {updateEvidenceLink} from '../repository/evidenceLinks';
import {itemEvidenceScope,itemEvidencePrefix} from '../repository/itemEvidence';
test('P3 periodic BA only includes active item links in its own period',()=>{
 const memory=new Map<string,string>();Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(k:string)=>memory.get(k)??null,setItem:(k:string,v:string)=>memory.set(k,v),removeItem:(k:string)=>memory.delete(k)}});
 const state=structuredClone(INITIAL_WORKFLOW);state.project.id='scope-p3';
 const source=sourceDocument('Jembatan','periodic14')!;
 const scope=`scope-p3::period-2:form-${source.id}`,other=`scope-p3:form-${source.id}`;
 const id='bridge-photo',key=itemEvidencePrefix(scope,id)+'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',pending=itemEvidencePrefix(scope,id)+'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',foreign=itemEvidencePrefix(other,id)+'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
 const meta={name:'Bukti.pdf',size:1,mimeType:'application/pdf',digest:'abc',updatedAt:'2026-12-11'};
 localStorage.setItem('jala-local-attachment-index-v1',JSON.stringify({[key]:meta,[pending]:meta,[foreign]:meta}));
 updateEvidenceLink(itemEvidenceScope(scope,id),key,{category:'Foto',items:[id],status:'Tersedia'},'Tautkan');
 updateEvidenceLink(itemEvidenceScope(other,id),foreign,{category:'Foto',items:[id],status:'Tersedia'},'Tautkan');
 const identity:BaIdentity={packageId:'scope-p3',kind:'duaMingguan',period:2,survey:'Jembatan',auditLevel:1};
 assert.deepEqual(Object.keys(documentSourceSnapshot(state,identity).attachments),[key]);
 updateEvidenceLink(itemEvidenceScope(scope,id),key,{detached:true},'Lepaskan');
 assert.deepEqual(documentSourceSnapshot(state,identity).attachments,{});
});

test('P3 Lendutan BA includes only linked evidence for its own period',()=>{
 const memory=new Map<string,string>();Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(k:string)=>memory.get(k)??null,setItem:(k:string,v:string)=>memory.set(k,v),removeItem:(k:string)=>memory.delete(k)}});
 const state=structuredClone(INITIAL_WORKFLOW);state.project.id='lendutan-p3';const scope='lendutan-p3::period-2:lendutan-periodic14';const id='sample-list';const key=itemEvidencePrefix(scope,id)+'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';const pending=itemEvidencePrefix(scope,id)+'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';const foreign=itemEvidencePrefix('lendutan-p3:lendutan-periodic14',id)+'cccccccc-cccc-4ccc-8ccc-cccccccccccc';const meta={name:'Daftar.pdf',size:1,mimeType:'application/pdf',digest:'abc',updatedAt:'2026-12-11'};localStorage.setItem('jala-local-attachment-index-v1',JSON.stringify({[key]:meta,[pending]:meta,[foreign]:meta}));updateEvidenceLink(itemEvidenceScope(scope,id),key,{category:'Daftar titik sampel',items:[id],status:'Tersedia'},'Tautkan');const identity:BaIdentity={packageId:'lendutan-p3',kind:'duaMingguan',period:2,survey:'Lendutan',auditLevel:1};assert.deepEqual(Object.keys(documentSourceSnapshot(state,identity).attachments),[key]);updateEvidenceLink(itemEvidenceScope(scope,id),key,{detached:true},'Lepaskan');assert.deepEqual(documentSourceSnapshot(state,identity).attachments,{});
});
