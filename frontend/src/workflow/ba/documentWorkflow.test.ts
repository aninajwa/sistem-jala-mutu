import {CALIBRATION_REVIEW_SUBJECTS,calibrationSourceSignature} from '../calibrationReview';
import {filledSourceFixture} from '../testing/sourceFixture';
import {sourceDocumentKey} from '../sourceDocumentModel';
import {STAGE3B_DOCX_CANDIDATES} from '../stage3bChecklistData.docx-candidate';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createDemoWorkflow} from '../demoScenario';
import {documentActionErrors,documentFingerprint} from './documentWorkflow';
import {baDecisionErrors} from './baRules';
import {saveDraftVersion,saveDocumentDraft,transitionDocument as rawTransitionDocument} from '../testing/documentServiceFixture';
import {documentRepository,type BaIdentity} from './documentRepository';
const P='Penyedia Jasa / Ketua Tim' as const,B='PIC Balai / Pengguna Jasa' as const;
const identity:BaIdentity={packageId:'isolated',kind:'audit',period:0,survey:'IRI',auditLevel:1};
import {sourceDocument} from '../sourceDocumentModel';
import {BA_TEMPLATES,fieldsFor} from './baTemplateModel';
import type {SurveyType} from '../model';
function transitionDocument(...args:Parameters<typeof rawTransitionDocument>){const template=BA_TEMPLATES.find(item=>item.id===args[1].kind)!;const filled=Object.fromEntries(fieldsFor(template,args[1].survey as SurveyType).map(field=>[field.id,field.choices?.[0]??'Isian pengujian terisolasi']));args[3]={...filled,...args[3]};return rawTransitionDocument(...args);}
function setup(){const memory=new Map<string,string>();Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(key:string)=>memory.get(key)??null,setItem:(key:string,value:string)=>memory.set(key,value),removeItem:(key:string)=>memory.delete(key)}});const state=createDemoWorkflow('complete');state.role=P;state.project.id=identity.packageId;for(const phase of ['audit','calibration','consistency','internal','periodic14','staged']){const d=sourceDocument('IRI',phase)!;const scope=phase==='audit'?identity.packageId+'::audit-1':identity.packageId;localStorage.setItem(sourceDocumentKey(scope,d.id),JSON.stringify(filledSourceFixture(d)));}return state;}
test('BA submit → revision → resubmit → review retains immutable history and never signs',()=>{
 const state=setup(),fields={name:'Uji'};saveDocumentDraft(state,identity,fields);
 transitionDocument(state,identity,'submit',fields,'hash',0,'',0);
 assert.throws(()=>saveDocumentDraft(state,identity,{name:'changed'}),/terkunci/);
 transitionDocument(state,identity,'revise',fields,'hash',0,'Lengkapi hasil',1);
 saveDocumentDraft(state,identity,{name:'Uji revisi'});
 transitionDocument(state,identity,'submit',{name:'Uji revisi'},'hash',0,'',2);
 transitionDocument(state,identity,'approve',{},'hash',0,'Diperiksa',3);
 const result=documentRepository.read(identity);assert.deepEqual(result.versions.map(v=>v.status),['submitted-local','revision-requested-local','submitted-local','reviewed-local']);
 assert.equal(result.versions[0].fields.name,'Uji');assert.equal(result.versions[3].fields.name,'Uji revisi');assert.ok(result.versions.every(v=>v.officiallySigned===false));
 assert.throws(()=>saveDocumentDraft(state,identity,{}),/terkunci/);
 transitionDocument(state,identity,'reopen',{},'hash',0,'',4);assert.equal(documentRepository.read(identity).versions.length,5);
});
test('Admin and reviewers at another audit level cannot transition documents',()=>{
 const state=setup();for(const role of ['Admin',B,'Direktorat / Pusat'] as const){state.role=role;assert.throws(()=>transitionDocument(state,identity,'submit',{},'hash',0,'',0),/kewenangan/);}
});
test('unsubmitted documents, missing fields, missing reasons and blocked gate cannot be approved',()=>{
 const state=setup();assert.throws(()=>transitionDocument(state,identity,'approve',{},'hash',0,'',0),/diajukan/);
 assert.throws(()=>transitionDocument(state,identity,'submit',{},'hash',1,'',0),/isian/);
 transitionDocument(state,identity,'submit',{},'hash',0,'',0);
 assert.throws(()=>transitionDocument(state,identity,'reject',{},'hash',0,'',1),/alasan/);
 state.audits[0].status='Dalam Review';assert.throws(()=>transitionDocument(state,identity,'approve',{},'hash',0,'',1),/Keputusan audit.*belum tercatat/);
});
test('stale source and stale revision are rejected; rejection preserves the submitted fields',()=>{
 const state=setup();transitionDocument(state,identity,'submit',{result:'lama'},'hash',0,'',0);state.productionTests.IRI.coefficientVariation=20;
 assert.throws(()=>transitionDocument(state,identity,'approve',{},'hash',0,'',1),/berubah/);
 assert.throws(()=>transitionDocument(state,identity,'revise',{},'hash',0,'Perbaiki',0),/tab lain/);
 transitionDocument(state,identity,'reject',{},'hash',0,'Data berubah',1);assert.equal(documentRepository.read(identity).versions[1].fields.result,'lama');
});
test('joint BA allows provider draft and Balai review, without transferring internal editing rights',()=>{
 const state=setup(),joint={...identity,kind:'duaMingguan' as const,period:1};
 transitionDocument(state,joint,'submit',{},'hash',0,'',0);const submitted=documentRepository.read(joint).versions.at(-1)!;
 assert.ok(documentActionErrors(state,joint,'revise',submitted,0,'Perbaiki').length);
 state.role=B;assert.deepEqual(documentActionErrors(state,joint,'revise',submitted,0,'Perbaiki'),[]);
 transitionDocument(state,joint,'revise',{},'hash',0,'Perbaiki',1);
 const before=documentFingerprint(state,joint);state.activeCyclePeriod=2;state.cycleHistory={...state.cycleHistory,'1':state.cycle};assert.equal(documentFingerprint(state,joint),before,'Changing viewing period must not invalidate a document');
});
test('editing linked source answers also makes a submitted BA stale without erasing its snapshot',()=>{
 const state=setup(),joint={...identity,kind:'duaMingguan' as const,period:1};state.role=P;transitionDocument(state,joint,'submit',{},'hash',0,'',0);
 const old=documentRepository.read(joint).versions[0];globalThis.localStorage.setItem('jala-mutu-stage3b-docx-isolated-v1',JSON.stringify({[`isolated::${STAGE3B_DOCX_CANDIDATES.find(t=>t.survey==='IRI'&&t.phase==='periodic14')!.id}::test` ]:'changed'}));state.role=B;
 assert.ok(documentActionErrors(state,joint,'approve',old,0,'').some(text=>text.includes('berubah')));
 assert.ok(Object.keys((old.sourceSnapshot as any).answers).length>0,'Submitted source answers retained');assert.equal(Object.values((old.sourceSnapshot as any).answers).includes('changed'),false);
});
test('attachment replacement changes only the relevant period document fingerprint',()=>{
 const state=setup(),periodOne={...identity,kind:'duaMingguan' as const,period:1},periodTwo={...periodOne,period:2};
 const one=documentFingerprint(state,periodOne),two=documentFingerprint(state,periodTwo);
 globalThis.localStorage.setItem('jala-local-attachment-index-v1',JSON.stringify({'isolated:stage3b-repeatability-2':{name:'uji.pdf',size:5,mimeType:'application/pdf',digest:'changed',updatedAt:'today'}}));
 assert.equal(documentFingerprint(state,periodOne),one);assert.notEqual(documentFingerprint(state,periodTwo),two);
});

test('transaction rejects empty or foreign template answers even when caller reports zero missing',()=>{const state=setup();assert.throws(()=>rawTransitionDocument(state,identity,'submit',{},'hash',0,'',0),/isian/);const template=BA_TEMPLATES.find(item=>item.id===identity.kind)!;const fields=Object.fromEntries(fieldsFor(template,'IRI').map(field=>[field.id,field.choices?.[0]??'Uji']));const choice=fieldsFor(template,'IRI').find(field=>field.choices)!;fields[choice.id]='PILIHAN PALSU';assert.throws(()=>rawTransitionDocument(state,identity,'submit',fields,'hash',0,'',0),/isian/);});

test('detached evidence no longer tracks unrelated later byte replacements while its history remains',()=>{const state=setup(),joint={...identity,kind:'duaMingguan' as const,period:1},doc=sourceDocument('IRI','periodic14')!,linkKey=`isolated:form-${doc.id}:documents:links`;const metadata=(digest:string)=>({'isolated:shared':{name:'proof.pdf',size:3,mimeType:'application/pdf',digest,updatedAt:'same'}});globalThis.localStorage.setItem('jala-local-attachment-index-v1',JSON.stringify(metadata('one')));globalThis.localStorage.setItem(linkKey,JSON.stringify({ref:{fileKey:'isolated:shared',category:'Foto',status:'Tersedia'}}));const active=documentFingerprint(state,joint);globalThis.localStorage.setItem('jala-local-attachment-index-v1',JSON.stringify(metadata('two')));assert.notEqual(documentFingerprint(state,joint),active);globalThis.localStorage.setItem(linkKey,JSON.stringify({ref:{fileKey:'isolated:shared',category:'Foto',status:'Tersedia',detached:true,history:[{action:'Lepaskan'}]}}));const detached=documentFingerprint(state,joint);globalThis.localStorage.setItem('jala-local-attachment-index-v1',JSON.stringify(metadata('three')));assert.equal(documentFingerprint(state,joint),detached);assert.equal(JSON.parse(globalThis.localStorage.getItem(linkKey)!).ref.history.length,1);});

for(const kind of ['duaMingguan','bertahap'] as const){
 test(`BA ${kind}: Penyedia mengajukan, Balai memeriksa, draft tetap kolaboratif`,()=>{
  const state=setup(),joint={...identity,kind,period:kind==='bertahap'?0:1};
  state.role=B;
  assert.ok(documentActionErrors(state,joint,'submit',undefined,0,'').some(message=>message.includes('Penyedia')));
  assert.throws(()=>transitionDocument(state,joint,'submit',{},'hash',0,'',0),/Penyedia/);
  state.role=P;
  transitionDocument(state,joint,'submit',{},'hash',0,'',0);
  const submitted=documentRepository.read(joint).versions.at(-1)!;
  assert.ok(documentActionErrors(state,joint,'approve',submitted,0,'').length);
  state.role=B;
  assert.deepEqual(documentActionErrors(state,joint,'revise',submitted,0,'Lengkapi bukti'),[]);
 });
}


test('final acceptance BA draft readiness follows stage-5 audits, never final acceptance flag',()=>{
 const state=setup(),acceptance={...identity,kind:'penerimaan' as const};
 // Synthetic single-survey acceptance fixture: preserve the real production guard.
 state.project.surveyTypes=['IRI'];
 const review={result:'Sesuai' as const,note:'Pemeriksaan uji',evidenceReference:'BA-UJI',reviewedAt:state.simulationDate,reviewer:B,sourceSignature:calibrationSourceSignature(state,'IRI')};
 state.calibrationReviews={IRI:{...review,subject:'Hasil kalibrasi',sections:Object.fromEntries(CALIBRATION_REVIEW_SUBJECTS.map(subject=>[subject,review]))}};
 state.acceptance.finalAcceptance=false;
 state.submission.validationStatus='VALID';
 state.audits.forEach(a=>{a.status='Lulus';a.requiresReview=false;});
 assert.deepEqual(baDecisionErrors(state,'penerimaan',1),[]);
 const savedReviews=state.calibrationReviews;state.calibrationReviews={};
 assert.ok(baDecisionErrors(state,'penerimaan',1).length>0,'Missing calibration review blocks acceptance');
 state.calibrationReviews=savedReviews;
 state.audits[2].requiresReview=true;
 assert.ok(baDecisionErrors(state,'penerimaan',1).length>0);
 assert.ok(documentActionErrors(state,acceptance,'submit',undefined,0,'').length>0);
 state.audits[2].requiresReview=false;
 state.audits[1].status='Dalam Review';
 assert.ok(baDecisionErrors(state,'penerimaan',1).length>0);
 state.audits[1].status='Lulus';
 state.submission.validationStatus='Draft';
 assert.ok(baDecisionErrors(state,'penerimaan',1).length>0);
});

 test('explicit draft checkpoint persists the exact saved fields',()=>{
 const state=setup();saveDocumentDraft(state,identity,{name:'lama'});
 const saved=saveDraftVersion(state,identity,{name:'baru'},'hash',0);
 assert.deepEqual(documentRepository.read(identity).draft,saved.fields);
 });
 test('review cannot silently substitute the submitted template or source fingerprint',()=>{
 const state=setup();const submitted=transitionDocument(state,identity,'submit',{},'hash',0,'',0);
 assert.throws(()=>transitionDocument(state,identity,'approve',{},'different',0,'',1),/Template BA berubah/);
 state.productionTests.IRI.coefficientVariation=20;
 const rejected=transitionDocument(state,identity,'reject',{},'different',0,'Data berubah',1);
 assert.equal(rejected.templateHash,submitted.templateHash);assert.equal(rejected.sourceFingerprint,submitted.sourceFingerprint);assert.deepEqual(rejected.sourceSnapshot,JSON.parse(JSON.stringify(submitted.sourceSnapshot)));
 });
 test('unknown BA identity cannot save a draft',()=>{
 const state=setup();const invalid={...identity,kind:'unknown'} as unknown as BaIdentity;
 assert.throws(()=>saveDocumentDraft(state,invalid,{}),/Format BA/);
 });


test('DM-01: adverse audit can be recorded without changing audit status or signing the BA',()=>{
 const state=setup();state.audits[0].status='Ditolak';state.audits[0].decisionNote='Temuan sumber harus diperbaiki';
 transitionDocument(state,identity,'submit',{},'hash',0,'',0);
 assert.throws(()=>transitionDocument(state,identity,'approve',{},'hash',0,'',1),/tindak lanjut audit ditolak/);
 const before=JSON.stringify(state);
 const reviewed=transitionDocument(state,identity,'approve',{},'hash',0,'Tindak lanjut temuan',1);
 assert.equal(reviewed.status,'reviewed-local');assert.equal(reviewed.officiallySigned,false);
 assert.equal(state.audits[0].status,'Ditolak');assert.equal(JSON.stringify(state),before);
});
test('DM-01: adverse audit requires a source decision note and current review',()=>{
 const state=setup();state.audits[0].status='Ditolak';state.audits[0].decisionNote='';
 assert.match(baDecisionErrors(state,'audit',1).join(' '),/Alasan/);
 state.audits[0].decisionNote='Temuan';state.audits[0].requiresReview=true;
 assert.match(baDecisionErrors(state,'audit',1).join(' '),/review ulang/);
 state.audits[0].requiresReview=false;assert.deepEqual(baDecisionErrors(state,'audit',1),[]);
});

test('preliminary BA records a local decision before Stage 5 without approving Stage 0 or Stage 6',()=>{
 const state=setup();state.role=B;state.project.preparation.reportApproval='Draft';state.acceptance.finalAcceptance=false;state.audits.forEach(a=>a.status='Belum Dimulai');
 const id:BaIdentity={...identity,kind:'penerimaan',survey:'Survei Pendahuluan'};
 const before=JSON.stringify(state);const template=BA_TEMPLATES.find(t=>t.id==='penerimaan')!;
 const fields={...Object.fromEntries(fieldsFor(template,'Survei Pendahuluan').map(f=>[f.id,f.choices?.[0]??'Data uji'])),__year:'2026'};
 rawTransitionDocument(state,id,'submit',fields,template.sha256,0,'',0);
 rawTransitionDocument(state,id,'approve',fields,template.sha256,0,'Pemeriksaan dokumen',1);
 assert.equal(documentRepository.read(id).versions.at(-1)?.status,'reviewed-local');
 assert.equal(JSON.stringify(state),before);
});
test('preliminary BA fingerprint isolates production and final acceptance changes but detects preparation changes',()=>{
 const state=setup();const id:BaIdentity={...identity,kind:'penerimaan',survey:'Survei Pendahuluan'};
 const before=documentFingerprint(state,id);state.acceptance.finalAcceptance=!state.acceptance.finalAcceptance;state.productionTests.IRI.trialKm+=1;
 assert.equal(documentFingerprint(state,id),before);state.project.preparation.reviewerNote='Perubahan persiapan';assert.notEqual(documentFingerprint(state,id),before);
});

import {assignmentMasterOptions,assignmentToolSnapshot,assignmentPersonSnapshot} from '../../admin/masterOperational';
import {registryRows,changeLocalMasterStatus,updateLocalMasterEntry,MASTER_REGISTRY_KEY,type MasterEntry} from '../../admin/masterRegistry';
import {builtinMasterId} from '../../admin/masterReference';
test('master edits and deactivation do not rewrite submitted BA or package calibration identity',()=>{
 const state=setup();const org=state.project.contractor;
 const entries:MasterEntry[]=[{id:'tool1',category:'Alat survei',name:'Alat Uji',fields:{surveyId:builtinMasterId('Jenis survei','IRI'),nomorSeri:'SERIAL-UJI',penyedia:org},createdAt:'old'},{id:'person1',category:'Personel',name:'Personel Uji',fields:{penyedia:org},createdAt:'old'}];
 const rows=registryRows([],['IRI'],[],entries),opts=assignmentMasterOptions(rows,'IRI',org);
 const original=state.calibrations.find(r=>r.surveyType==='IRI')!;
 // Capture identity, then add explicit test evidence independently of master identity.
 const calibration={...original,...assignmentToolSnapshot(opts.tools[0]),...assignmentPersonSnapshot(opts.people[0]),year:2026,condition:'Baik',lastCalibrated:'2026-01-01',dueDate:'2027-12-31',qualificationValid:true,trainingVerified:true,certificateReference:'BA-UJI',standardReference:'STANDAR-UJI'};
 state.calibrations=state.calibrations.map(r=>r.id===original.id?calibration:r);
 localStorage.setItem(MASTER_REGISTRY_KEY,JSON.stringify(entries));
 const calIdentity={...identity,kind:'kalibrasi' as const};
 const fingerprint=documentFingerprint(state,calIdentity),reviewFingerprint=calibrationSourceSignature(state,'IRI');
 transitionDocument(state,calIdentity,'submit',{serial:'SERIAL-UJI',person:'Personel Uji'},'hash',0,'',0);
 const submitted=structuredClone(documentRepository.read(calIdentity));
 const edited=updateLocalMasterEntry(entries,'tool1',{penyedia:'Organisasi lain'},rows);localStorage.setItem(MASTER_REGISTRY_KEY,JSON.stringify(changeLocalMasterStatus(edited,'person1','Nonaktif')));
 assert.equal(documentFingerprint(state,calIdentity),fingerprint);assert.equal(calibrationSourceSignature(state,'IRI'),reviewFingerprint);
 assert.deepEqual(documentRepository.read(calIdentity),submitted);
 assert.equal(state.calibrations.find(r=>r.id===original.id)?.serialNumber,'SERIAL-UJI');
 assert.equal(state.calibrations.find(r=>r.id===original.id)?.equipmentMasterRef,'tool1');
});
