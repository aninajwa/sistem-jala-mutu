import test from 'node:test';
import assert from 'node:assert/strict';
import {INITIAL_WORKFLOW} from '../model';
import type {Principal} from '../repository/contracts';
import type {BaIdentity,BaVersion} from '../ba/documentRepository';
import {BALAI,CENTRE,PROVIDER,emptyConfig,documentIdentityKey,type Duty} from './notificationEvents';
import {currentTasks} from './currentTasks';
import {SELECTION} from './notificationRules';
function fixture(){const s=structuredClone(INITIAL_WORKFLOW);s.project.id='PK-A';s.project.balai='B';s.project.surveyTypes=['IRI'];s.project.preparation.reportApproval='Draft';s.productionApproval='Draft';s.cycle.periodCompleted=false;s.cycle.userReview='Belum Diperiksa';s.cycleHistory={};s.activeCyclePeriod=1;s.submission.validationStatus='Draft';s.audits.forEach(a=>{a.status='Belum Dimulai';a.requiresReview=false;});s.acceptance.finalAcceptance=false;s.acceptance.acceptanceDecision='Belum Diperiksa';const cfg=emptyConfig();cfg.members=[PROVIDER,BALAI,CENTRE].map((role,i)=>({id:String(i),name:role,role,active:true,assignments:[{packageId:'PK-A',balai:'B',duties:(i===0?['lead']:i===1?['review','audit']:['audit']) as Duty[]}]}));const principal=(i:number):Principal=>({id:String(i),role:cfg.members[i].role,source:'server',packageIds:['PK-A'],balaiIds:['B']});const tasks=(i:number,docs:Parameters<typeof currentTasks>[3]=[])=>currentTasks({'PK-A':s},cfg,principal(i),docs);return {s,cfg,principal,tasks};}
test('existing submissions appear without history; approval removes work and rejection transfers it',()=>{const {s,tasks}=fixture();s.project.preparation.reportApproval='Diajukan';assert.equal(tasks(1).filter(t=>t.target.module==='workflow'&&t.target.selection===SELECTION.preparation).length,1);assert.equal(tasks(0).length,0);s.project.preparation.reportApproval='Perlu Revisi';assert.equal(tasks(1).length,0);assert.equal(tasks(0).length,1);s.project.preparation.reportApproval='Disetujui';assert.equal(tasks(0).length,0);});
test('period identity and current review are preserved',()=>{const {s,tasks}=fixture();s.activeCyclePeriod=2;s.cycle.periodCompleted=true;s.cycle.userReview='Belum Diperiksa';assert.ok(tasks(1).some(t=>t.target.module==='workflow'&&t.target.period===2));s.cycle.userReview='Temuan';assert.equal(tasks(1).length,0);assert.ok(tasks(0).some(t=>t.target.module==='workflow'&&t.target.period===2));s.cycle.userReview='Sesuai';assert.equal(tasks(0).length,0);});
test('audit 3 queue is gated by audit 2 and scope',()=>{const {cfg,principal}=fixture();const s=preparedAuditFixture();const tasks=(i:number)=>currentTasks({'PK-A':s},cfg,principal(i),[]);s.submission.validationStatus='VALID';s.audits[0].status='Lulus';s.audits[1].status='Lulus';assert.ok(tasks(2).some(t=>t.target.module==='workflow'&&t.target.auditLevel===3));s.audits[1].requiresReview=true;assert.equal(tasks(2).filter(t=>t.target.module==='workflow'&&t.target.auditLevel===3).length,0);assert.ok(tasks(1).some(t=>t.target.module==='workflow'&&t.target.auditLevel===2));cfg.members[1].active=false;assert.equal(tasks(1).length,0);});
test('BA current version moves review to correction and disappears after review',()=>{const {s,cfg,tasks}=fixture();const identity:BaIdentity={packageId:s.project.id,kind:'duaMingguan',period:1,survey:'IRI',auditLevel:1};cfg.documentOwners={[documentIdentityKey(identity)]:['0']};const v={status:'submitted-local',actor:PROVIDER,version:1} as BaVersion;const docs=[{identity,versions:[v]}];assert.equal(tasks(1,docs).filter(t=>t.category==='Dokumen Mutu').length,1);assert.equal(tasks(0,docs).length,0);docs[0].versions.push({...v,version:2,status:'revision-requested-local'});assert.equal(tasks(1,docs).length,0);assert.equal(tasks(0,docs).length,1);docs[0].versions.push({...v,version:3,status:'reviewed-local'});assert.equal(tasks(0,docs).length,0);});
test('no work for unassigned package, inactive member or demo package',()=>{const {s,cfg,principal,tasks}=fixture();s.productionApproval='Diajukan';assert.equal(currentTasks({'PK-A':s},cfg,{...principal(1),packageIds:[]},[]).length,0);cfg.members[1].assignments=[];assert.equal(tasks(1).length,0);s.project.id='PAKET-DEMO-1';cfg.members[1].assignments=[{packageId:s.project.id,balai:'B',duties:['review']}];assert.equal(currentTasks({[s.project.id]:s},cfg,{...principal(1),packageIds:[s.project.id]},[]).length,0);});

import {obligationTasks} from './obligationTasks';
test('confirmed scheduled work does not require inbox delivery; supervision alone cannot act',()=>{
 const {s,cfg,principal}=fixture();s.project.surveyStartDate='2026-11-18';s.project.surveyEndDate='2026-12-01';
 cfg.confirmedDates['PK-A:cycle:1']={date:'2026-12-01',reference:'Fixture jadwal',effectiveFrom:'2026-11-18'};
 cfg.members[1].assignments[0].duties.push('supervise');
 const work=(i:number,day='2026-12-01')=>obligationTasks({'PK-A':s},cfg,principal(i),day);
 assert.equal(work(0,'2026-11-20').length,0);assert.equal(work(0).length,1);assert.equal(work(0)[0].status,'Jatuh tempo hari ini');assert.equal(work(1).length,0);
 assert.equal(work(0,'2026-12-02')[0].id,work(0)[0].id);
 s.cycle.periodCompleted=true;assert.equal(work(0).length,0);
});
test('scheduled work rejects stale confirmation, inactive owner and out-of-scope principal',()=>{
 const {s,cfg,principal}=fixture();s.project.surveyStartDate='2026-11-18';s.project.surveyEndDate='2026-12-01';
 const work=(p=principal(0))=>obligationTasks({'PK-A':s},cfg,p,'2026-12-01');
 cfg.confirmedDates['PK-A:cycle:1']={date:'2026-11-30',reference:'Fixture'};assert.equal(work().length,0);
 cfg.confirmedDates['PK-A:cycle:1'].date='2026-12-01';assert.equal(work().length,1);assert.equal(work({...principal(0),packageIds:[]}).length,0);
 cfg.members[0].active=false;assert.equal(work().length,0);
});

import {createDemoWorkflow} from '../demoScenario';
import {auditPackagePrepared} from '../auditReviewEligibility';
import {finalAcceptanceBlockers} from '../acceptanceReadiness';
test('internal audit queue uses the actual audit workspace preparation gate',()=>{
 const {cfg,principal}=fixture();const s=preparedAuditFixture();
 const work=()=>currentTasks({'PK-A':s},cfg,principal(0),[]).filter(t=>t.target.module==='workflow'&&t.target.auditLevel===1);
 assert.equal(auditPackagePrepared(s),true);assert.equal(work().length,1);
 s.submission.rawFileName='';assert.equal(work().length,0);s.submission.rawFileName='data.csv';s.audits[0].status='Lulus';s.audits[0].requiresReview=false;assert.equal(work().length,0);
});
test('final acceptance decision queue does not precede actual final readiness or belong to provider',()=>{
 const {s,cfg,principal}=fixture();s.submission.validationStatus='VALID';s.audits.forEach(a=>{a.status='Lulus';a.requiresReview=false;});
 assert.ok(finalAcceptanceBlockers(s).length);assert.equal(currentTasks({'PK-A':s},cfg,principal(1),[]).some(t=>t.target.module==='workflow'&&t.target.selection===SELECTION.acceptance),false);
});
test('joint BA revisions are submission work for provider only, even with both draft owners configured',()=>{
 const {s,cfg,tasks}=fixture();for(const kind of ['duaMingguan','bertahap'] as const){const identity:BaIdentity={packageId:s.project.id,kind,period:kind==='duaMingguan'?1:0,survey:'IRI',auditLevel:1};cfg.documentOwners={[documentIdentityKey(identity)]:['0','1']};const docs=[{identity,versions:[{status:'revision-requested-local',actor:BALAI,version:2} as BaVersion]}];assert.equal(tasks(0,docs).filter(t=>t.category==='Dokumen Mutu').length,1);assert.equal(tasks(1,docs).filter(t=>t.category==='Dokumen Mutu').length,0);}
});

import {CALIBRATION_REVIEW_SUBJECTS,calibrationSourceSignature} from '../calibrationReview';
import {withProductionReferences} from '../testing/productionFixture';
import {effectiveProductionApproval} from '../productionReadiness';
import type {OperationalWorkflowState} from '../model';
// Explicit synthetic evidence only for tests of downstream notifications.
function preparedAuditFixture():OperationalWorkflowState{
 const s=withProductionReferences(createDemoWorkflow('audit1-provider'));s.project.id='PK-A';s.project.balai='B';
 for(const type of s.project.surveyTypes){
  if(!s.calibrations.some(c=>c.surveyType===type))s.calibrations.push({...s.calibrations[0],id:`TEST-CAL-${type}`,surveyType:type});
  const entry={result:'Sesuai' as const,note:'Fixture notifikasi',evidenceReference:'TEST-CAL',reviewedAt:s.simulationDate,reviewer:'PIC Balai / Pengguna Jasa' as const,sourceSignature:calibrationSourceSignature(s,type)};
  s.calibrationReviews={...s.calibrationReviews,[type]:{...entry,subject:'Hasil kalibrasi',sections:Object.fromEntries(CALIBRATION_REVIEW_SUBJECTS.map(subject=>[subject,entry]))}};
 }
 assert.equal(effectiveProductionApproval(s),true);assert.equal(auditPackagePrepared(s),true);return s;
}
test('calibration response moves between provider and Balai, stale evidence excluded',()=>{
 const {s,tasks}=fixture();const signature=calibrationSourceSignature(s,'IRI');
 const entry={result:'Perlu klarifikasi' as const,note:'Periksa',evidenceReference:'R',reviewedAt:'2026-11-29',reviewer:BALAI as 'PIC Balai / Pengguna Jasa',sourceSignature:signature};
 s.calibrationReviews={IRI:{...entry,subject:'Alat dan personel',sections:{'Alat dan personel':entry}}};
 const work=(i:number)=>tasks(i).filter(t=>t.target.module==='workflow'&&t.target.selection===SELECTION.calibration);
 assert.equal(work(0).length,1);assert.equal(work(1).length,0);
 s.calibrationReviews.IRI!.sections!['Alat dan personel']!.response={note:'Jawaban',respondedAt:'2026-11-29'};
 assert.equal(work(0).length,0);assert.equal(work(1).length,1);
 s.calibrationReviews.IRI!.sections!['Alat dan personel']!.sourceSignature='stale';assert.equal(work(1).length,0);
});
test('audit queue requires actual preparation and clarification is not a new audit',()=>{
 const {cfg,principal}=fixture();const s=preparedAuditFixture();s.submission.validationStatus='VALID';s.audits[0].status='Lulus';s.audits[0].requiresReview=false;s.audits[1].status='Dalam Review';s.audits[1].requiresReview=false;
 const work=()=>currentTasks({'PK-A':s},cfg,principal(1),[]).filter(t=>t.target.module==='workflow'&&t.target.auditLevel===2);
 assert.equal(work().length,1);s.audits[1].status='Klarifikasi';assert.equal(work().length,1);assert.equal(work()[0].status,'Klarifikasi');assert.match(work()[0].title,/Tinjau klarifikasi/);s.audits[1].status='Dalam Review';s.submission.rawFileName='';assert.equal(work().length,0);
});

test('staged review work is per survey and generic decision removes or transfers only that survey',()=>{
 const {cfg,principal}=fixture();const s=preparedAuditFixture();
 const work=(i:number)=>currentTasks({'PK-A':s},cfg,principal(i),[]).filter(t=>t.title.includes('V&V bertahap'));
 assert.ok(work(1).some(t=>t.title.endsWith('IRI')));assert.ok(work(1).some(t=>t.title.endsWith('Lendutan')));
 s.submission.stagedReviews={Lendutan:{decision:'Temuan',note:'Catatan',reviewedAt:'2026-11-29'}};
 assert.ok(work(0).some(t=>t.title.endsWith('Lendutan')));assert.ok(!work(1).some(t=>t.title.endsWith('Lendutan')));
 s.submission.stagedReviews.Lendutan!.decision='Sesuai';assert.ok(!work(0).some(t=>t.title.endsWith('Lendutan')));assert.ok(work(1).some(t=>t.title.endsWith('IRI')));
});

test('initial calibration review requires available evidence, current assignment and approved preparation',()=>{
 const {s,tasks}=fixture();s.project.preparation.reportApproval='Disetujui';
 const work=()=>tasks(1).filter(t=>t.title.startsWith('Pemeriksaan kalibrasi'));
 assert.ok(work().some(t=>t.title.endsWith('Alat dan personel')));
 assert.ok(!work().some(t=>t.title.endsWith('Sertifikat kalibrasi')));
 const signature=calibrationSourceSignature(s,'IRI');
 const entry={result:'Sesuai' as const,note:'Fixture',evidenceReference:'R',reviewedAt:'2026-11-29',reviewer:BALAI as 'PIC Balai / Pengguna Jasa',sourceSignature:signature};
 s.calibrationReviews={IRI:{...entry,subject:'Alat dan personel',sections:{'Alat dan personel':entry}}};
 assert.ok(!work().some(t=>t.title.endsWith('Alat dan personel')));
 s.calibrations[0].serialNumber+='-updated';
 assert.ok(work().some(t=>t.title.endsWith('Alat dan personel')&&t.status==='Data berubah'));
 s.project.preparation.reportApproval='Draft';assert.equal(work().length,0);
});

import {targetAvailable} from './notificationSchedule';
import {defaultCase} from '../correctionDefaults';
test('current calibration targets retain survey and section and reject stale scope',()=>{
 const {s,tasks}=fixture();s.project.preparation.reportApproval='Disetujui';
 const t=tasks(1).find(t=>t.title.endsWith('Alat dan personel'))!.target;
 assert.equal(t.module,'workflow');if(t.module!=='workflow')return;
 assert.equal(t.survey,'IRI');assert.equal(t.calibrationSubject,'Alat dan personel');assert.ok(targetAvailable(t,s));
 assert.equal(targetAvailable({...t,survey:'PCI'},s),false);
 assert.equal(targetAvailable({...t,selection:SELECTION.submission},s),false);
 assert.equal(targetAvailable({...t,survey:undefined},s),false);
});
test('staged targets preserve survey and reject survey outside package',()=>{
 const {cfg,principal}=fixture();const s=preparedAuditFixture();
 const t=currentTasks({'PK-A':s},cfg,principal(1),[]).find(t=>t.title==='Pemeriksaan V&V bertahap · IRI')!.target;
 assert.equal(t.module,'workflow');if(t.module!=='workflow')return;
 assert.equal(t.survey,'IRI');assert.ok(targetAvailable(t,s));s.project.surveyTypes=s.project.surveyTypes.filter(x=>x!=='IRI');assert.equal(targetAvailable(t,s),false);
});
test('open formal audit rejection case suppresses duplicate generic rejection work',()=>{
 const {s,tasks}=fixture();s.audits[1].status='Ditolak';
 const work=()=>tasks(0).filter(t=>t.title==='Tindak lanjut audit tingkat 2');
 assert.equal(work().length,1);s.corrections=[{...defaultCase(s,'KOR-TEST'),source:'Penolakan audit tingkat 2',blockedStage:'Audit tingkat 2',status:'Terbuka'}];
 assert.equal(work().length,0);s.corrections[0].status='Ditutup';assert.equal(work().length,1);
});

test('clarification is follow-up for the authorized auditor, never a new audit or rejection',()=>{
 const {cfg,principal}=fixture();const s=preparedAuditFixture();s.submission.validationStatus='VALID';
 const work=(i:number)=>currentTasks({'PK-A':s},cfg,principal(i),[]).filter(t=>t.status==='Klarifikasi');
 for(const level of [1,2,3] as const){
  s.audits.forEach((a,i)=>{a.status=i<level-1?'Lulus':'Belum Dimulai';a.requiresReview=false;});
  s.audits[level-1].status='Klarifikasi';s.audits[level-1].requiresReview=true;
  assert.equal(work(level-1).length,1);for(const i of [0,1,2])if(i!==level-1)assert.equal(work(i).length,0);
  const task=work(level-1)[0];assert.equal(task.target.module,'workflow');if(task.target.module==='workflow')assert.equal(task.target.auditLevel,level);
  cfg.members[level-1].active=false;assert.equal(work(level-1).length,0);cfg.members[level-1].active=true;
  s.audits[level-1].status='Lulus';assert.equal(work(level-1).length,0);
 }
});

import {sourceDocument,sourceDocumentKey} from '../sourceDocumentModel';
import {sourceFormFixture} from '../testing/sourceFormFixture';
import {transitionDocument} from '../testing/documentServiceFixture';
import {documentRepository} from '../ba/documentRepository';
import {BA_TEMPLATES,fieldsFor} from '../ba/baTemplateModel';
test('reviewed adverse staged source conclusion remains provider work; raw conclusion alone does not',()=>{
 const {cfg,principal}=fixture();const s=preparedAuditFixture();s.project.surveyTypes=['IRI'];s.role=PROVIDER;
 const memory=new Map<string,string>();const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage');Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(k:string)=>memory.get(k)??null,setItem:(k:string,v:string)=>memory.set(k,v),removeItem:(k:string)=>memory.delete(k)}});
 try{
 const doc=sourceDocument('IRI','staged')!,key=sourceDocumentKey(s.project.id,doc.id),answers=sourceFormFixture(doc,s.project);answers['t14:r2:c2']='Perlu perbaikan sebelum diterima';localStorage.setItem(key,JSON.stringify(answers));
 const id:BaIdentity={packageId:s.project.id,kind:'bertahap',period:0,survey:'IRI',auditLevel:1};const template=BA_TEMPLATES.find(t=>t.id==='bertahap')!;const fields=Object.fromEntries(fieldsFor(template,'IRI').map(f=>[f.id,f.choices?.[0]??'Referensi uji']));fields['word/document.xml:p356:m0']='Perlu perbaikan.';
 const documents=()=>[{identity:id,versions:documentRepository.read(id).versions}];
 cfg.documentOwners={[documentIdentityKey(id)]:['0']};
 const work=(i:number)=>currentTasks({'PK-A':s},cfg,principal(i),documents()).filter(t=>t.title==='Tindak lanjut V&V bertahap · IRI');
 const baWork=()=>currentTasks({'PK-A':s},cfg,principal(0),documents()).filter(t=>t.category==='Dokumen Mutu'&&t.title==='BA Bertahap · IRI');
 assert.equal(baWork()[0]?.status,'Belum diajukan');
 assert.equal(work(0).length,0);transitionDocument(s,id,'submit',fields,template.sha256,0,'',0);s.role=BALAI;transitionDocument(s,id,'approve',{},template.sha256,0,'Perbaiki data.',1);
 assert.equal(work(0)[0]?.status,'Temuan');assert.equal(work(1).length,0);assert.equal(baWork().length,0);answers['t14:r2:c2']='Diterima';localStorage.setItem(key,JSON.stringify(answers));assert.equal(work(0).length,0);assert.equal(baWork()[0]?.status,'Perlu pemeriksaan ulang');
 }finally{if(old)Object.defineProperty(globalThis,'localStorage',old);else Reflect.deleteProperty(globalThis,'localStorage');}
});

test('changed period returns to provider for resubmission and never duplicates an active formal case',()=>{
 const {s,tasks}=fixture();s.activeCyclePeriod=2;s.cycle.periodCompleted=true;s.cycle.userReview='Sesuai';s.cycle.requiresReview=true;s.cycle.providerResubmissionRequired=true;
 const work=(i:number)=>tasks(i).filter(t=>t.target.module==='workflow'&&t.target.period===2);
 assert.equal(work(0)[0]?.title,'Ajukan ulang verval · periode 2');assert.equal(work(1).length,0);
 s.corrections=[{...defaultCase(s,'KOR-PERIOD'),source:'Temuan proses verval',blockedStage:'Verval 14 hari',cyclePeriod:2,status:'Terbuka'}];assert.equal(work(0).length,0);assert.equal(work(1).length,0);
 s.corrections[0].status='Ditutup';assert.equal(work(0).length,1);s.cycle.providerResubmissionRequired=false;assert.equal(work(0).length,0);assert.equal(work(1).length,1);
});
test('explicit draft versions appear only for assigned authorized document submitters',()=>{
 const {s,cfg,tasks}=fixture();const identity:BaIdentity={packageId:s.project.id,kind:'bertahap',period:0,survey:'IRI',auditLevel:1};const docs=[{identity,versions:[{status:'local-draft',actor:BALAI,version:1} as BaVersion]}];
 cfg.documentOwners={[documentIdentityKey(identity)]:['0','1']};assert.equal(tasks(0,docs).filter(t=>t.category==='Dokumen Mutu').length,1);assert.equal(tasks(1,docs).filter(t=>t.category==='Dokumen Mutu').length,0);
 cfg.documentOwners={};assert.equal(tasks(0,docs).filter(t=>t.category==='Dokumen Mutu').length,0);
});
