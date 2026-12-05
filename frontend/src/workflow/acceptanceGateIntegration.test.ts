import test from 'node:test';
import assert from 'node:assert/strict';
import {createDemoWorkflow} from './demoScenario';
import {CALIBRATION_REVIEW_SUBJECTS,calibrationSourceSignature} from './calibrationReview';
import {sourceDocument,sourceDocumentKey} from './sourceDocumentModel';
import {sourceFormFixture} from './testing/sourceFormFixture';
import {periodRange} from './stages/periodSchedule';
import {finalAcceptanceBlockers} from './acceptanceReadiness';
import {evaluateStageGate} from './workflowGate';
import {balaiReviewQueue} from './balaiReviewQueue';
import {journeyGateSnapshot} from '../../scripts/journeyGateSnapshot';
import {effectiveProductionApproval} from './productionReadiness';

test('X02/X03: complete synthetic IRI acceptance requires effective evidence and a recorded decision',()=>{
 const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 const memory=new Map<string,string>();
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(k:string)=>memory.get(k)??null,setItem:(k:string,v:string)=>memory.set(k,v),removeItem:(k:string)=>memory.delete(k)}});
 try{
  const s=createDemoWorkflow('complete');s.project.id='TEST-ACCEPTANCE-IRI';s.project.surveyTypes=['IRI'];s.simulationDate='2027-11-25';
  s.calibrations=s.calibrations.filter(c=>c.surveyType==='IRI');s.calibrations[0].lastCalibrated='2027-07-05';s.productionTestDates={...s.productionTestDates,IRI:'2027-07-07'};
  const record=s.dailyRecords.find(r=>r.surveyType==='IRI')!;s.dailyRecords=[{...record,date:'2027-07-08'}];
  s.acceptance.partialReceipts=['T1','T2','T3','T4'].map(id=>`BA penerimaan ${id}`);
  const seed=(phase:string,scope=s.project.id,level=1,project=s.project)=>{const doc=sourceDocument('IRI',phase,true,level)!;assert.ok(doc,phase);memory.set(sourceDocumentKey(scope,doc.id),JSON.stringify(sourceFormFixture(doc,project)));};
  seed('calibration');seed('staged');for(const audit of s.audits)seed('audit',`${s.project.id}::audit-${audit.level}`,audit.level);
  const range=periodRange(s.project.id,1,s.project.surveyStartDate,s.project.surveyEndDate);
  for(const phase of ['consistency','internal','periodic14'])seed(phase,s.project.id,1,{...s.project,periodStart:range.start,periodEnd:range.end} as typeof s.project);
  const entry={result:'Sesuai' as const,note:'Fixture terisolasi',evidenceReference:'TEST-CAL',reviewedAt:s.simulationDate,reviewer:'PIC Balai / Pengguna Jasa' as const,sourceSignature:calibrationSourceSignature(s,'IRI')};
  s.calibrationReviews={IRI:{...entry,subject:'Hasil kalibrasi',sections:Object.fromEntries(CALIBRATION_REVIEW_SUBJECTS.map(subject=>[subject,entry]))}};
  assert.equal(effectiveProductionApproval(s),true);assert.deepEqual(finalAcceptanceBlockers(s),[]);
  const gate=()=>evaluateStageGate(s,'Tahap 6');const row=()=>balaiReviewQueue({[s.project.id]:s}).find(r=>r.stage==='Tahap 6')!;
  assert.equal(gate().readyToComplete,true,gate().blockers.join('; '));assert.equal(row().status,'Selesai/Lulus');
  const captured=Object.fromEntries(memory);const descriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  assert.equal(journeyGateSnapshot(s,'Tahap 6',captured).readyToComplete,true);
  assert.equal(journeyGateSnapshot(s,'Tahap 6',{}).readyToComplete,false);
  assert.equal(Object.getOwnPropertyDescriptor(globalThis,'localStorage')?.value,descriptor?.value);
  assert.deepEqual(Object.fromEntries(memory),captured);
  s.acceptance.finalAcceptance=false;s.acceptance.acceptanceDecision='Belum Diperiksa';s.acceptance.finalAcceptanceBa='';
  assert.equal(gate().readyToComplete,false);assert.equal(row().status,'Perlu Review');
  s.acceptance.finalAcceptance=true;s.acceptance.acceptanceDecision='Diterima';assert.equal(gate().readyToComplete,false);
  s.acceptance.finalAcceptanceBa='TEST-BA';s.acceptance.partialReceipts.pop();assert.equal(gate().readyToComplete,false);assert.equal(row().status,'Menunggu');
  assert.equal(s.acceptance.finalAcceptance,true);assert.equal(s.acceptance.acceptanceDecision,'Diterima');
 }finally{if(old)Object.defineProperty(globalThis,'localStorage',old);else Reflect.deleteProperty(globalThis,'localStorage');}
});
