import { CALIBRATION_REVIEW_SUBJECTS, calibrationSourceSignature } from './calibrationReview';
import { PRODUCTION_REFERENCE_CHECKS } from './surveyStandards';
import { withProductionReferences, withSuitableCalibrationReviews } from './testing/productionFixture';
import {filledSourceFixture} from './testing/sourceFixture';
import test from 'node:test';import assert from 'node:assert/strict';
import {sourceDocument} from './sourceDocumentModel';import {bridgeSamplingResult} from './sourceTechnicalEvaluation';import {switchPciMethod} from './pciMethods';import {createDemoWorkflow} from './demoScenario';import {evaluateStageGate} from './workflowGate';
test('bridge sampling evaluates exact source level differences and never guesses missing input',()=>{
 const doc=sourceDocument('Jembatan','calibration')!;
 assert.equal(bridgeSamplingResult(doc,13,2,{})?.label,'Belum dapat dinilai');
 for(const [value,expected] of [['2','Sesuai'],['3','Minor'],['4','Major'],['2.5','Belum dapat dinilai']])assert.equal(bridgeSamplingResult(doc,13,2,{'value:t13:r2:c3':'2','value:t13:r2:c4':value})?.label,expected);
});
test('PCI method drafts are independent, recover previous values and AI cannot use a legacy approval',()=>{
 const state=createDemoWorkflow('complete');state.role='Penyedia Jasa / Ketua Tim';state.productionTests.PCI.pciManual=true;state.productionTests.PCI.evidenceReference='MANUAL-REF';
 const ai=switchPciMethod(state,false);assert.equal(ai.productionTests.PCI.evidenceReference,'');ai.productionTests.PCI.evidenceReference='AI-REF';const manual=switchPciMethod(ai,true);assert.equal(manual.productionTests.PCI.evidenceReference,'MANUAL-REF');
 assert.equal(switchPciMethod(manual,false).productionTests.PCI.evidenceReference,'AI-REF');ai.productionApproval='Disetujui';assert.equal(evaluateStageGate(ai,'Tahap 3A').readyToComplete,false);
 const verified = withProductionReferences(createDemoWorkflow('complete'));
 verified.project.surveyTypes = ['PCI'];
 verified.project.preparation.reportApproval = 'Disetujui';
 verified.calibrationChecklist.PCI = true;
 verified.calibrations = [{ ...verified.calibrations[0], surveyType: 'PCI', condition: 'Baik',
   qualificationValid: true, trainingVerified: true, dueDate: '2099-01-01' }];
 Object.assign(verified.productionTests.PCI, {
   pciManual: false, pciBenchmarkBalanced: true, evidenceReference: 'HASIL-PCI-AI',
   referenceChecks: Object.fromEntries(PRODUCTION_REFERENCE_CHECKS.PCI.map(check => [check, true])),
 });
 const calibrationReview = {
   result: 'Sesuai' as const,
   note: 'Pemeriksaan kalibrasi oleh Balai',
   evidenceReference: 'BA-KALIBRASI-PCI',
   reviewedAt: verified.simulationDate,
   reviewer: 'PIC Balai / Pengguna Jasa' as const,
   sourceSignature: calibrationSourceSignature(verified, 'PCI'),
 };
 verified.calibrationReviews = {
   PCI: {
     ...calibrationReview,
     subject: 'Hasil kalibrasi',
     sections: Object.fromEntries(
       CALIBRATION_REVIEW_SUBJECTS.map(subject => [subject, calibrationReview]),
     ),
   },
 };
 assert.equal(evaluateStageGate(verified, 'Tahap 2').readyToComplete, true);
 state.role='Admin';assert.equal(switchPciMethod(state,false),state);
});

import {semesterTwoApplies,semesterTwoReadiness,termReadiness} from './flowRules';
test('Semester II IRI does not block non-IRI packages and remains required for IRI',()=>{const state=createDemoWorkflow('complete');state.project.surveyTypes=['RNI'];state.acceptance.semesterTwoRevalidation=false;assert.equal(semesterTwoApplies(state),false);assert.deepEqual(semesterTwoReadiness(state),[]);assert.deepEqual(termReadiness(state,'T4'),[]);state.project.surveyTypes=['IRI'];assert.equal(semesterTwoApplies(state),true);assert.ok(termReadiness(state,'T4').includes('Persetujuan revalidasi Semester II wajib'));});

import fs from 'node:fs';import path from 'node:path';import {normalizeWorkflowSelection} from './legacySelection';
test('UTF-8 UI source is clean and existing audit URLs remain usable',()=>{const walk=(dir:string):string[]=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?walk(path.join(dir,entry.name)):/\.tsx?$/.test(entry.name)?[path.join(dir,entry.name)]:[]);for(const file of walk('src'))assert.equal(/[\u00e2][\u20ac\u2020\u2030]|\u00c2[\u00b7\u00b2]/.test(fs.readFileSync(file,'utf8')),false,file);assert.equal(normalizeWorkflowSelection('/verification:Audit tingkat 1\u00e2\u20ac\u201c3'),'/verification:Audit tingkat 1–3');});

import {submissionInputChanged} from './submissionRevisions';
test('confirming an unchanged submission destination does not invalidate the internal audit',()=>{const state=createDemoWorkflow('complete');assert.equal(submissionInputChanged(state.submission,{targetSystems:[...state.submission.targetSystems],validationStatus:'VALID',validationMessage:'Siap'}),false);assert.equal(submissionInputChanged(state.submission,{rawFileName:'berkas lain'}),true);});

import {sourceBound,sourceScalarResult} from './sourceScalarEvaluation';
test('scalar source comparisons use exact row bounds and reject dimensions or missing values',()=>{assert.equal(sourceBound('Min. 800x600'),undefined);assert.equal(sourceBound('0,9'),undefined);assert.equal(sourceBound('0,9','Standar Minimal')?.operator,'>=');const manual=sourceDocument('PCI','consistency',true)!;assert.equal(sourceScalarResult(manual,7,2,{})?.label,'Belum dapat dinilai');assert.equal(sourceScalarResult(manual,7,2,{'value:t7:r2:c2':'5'})?.label,'Sesuai');assert.equal(sourceScalarResult(manual,7,2,{'value:t7:r2:c2':'5.1'})?.label,'Tidak Sesuai');const ai=sourceDocument('PCI','internal',false)!;assert.equal(sourceScalarResult(ai,14,2,{'value:t14:r2:c3':'0.89'})?.label,'Tidak Memenuhi');assert.equal(sourceScalarResult(ai,14,2,{'value:t14:r2:c3':'0.90'})?.label,'Memenuhi');});

import {workflowFormIssues} from './repository/workflowReconciliation';
import {sourceDocumentKey,documentQuestions} from './sourceDocumentModel';
test('legacy approval flags do not conceal missing current forms and reconciliation never resets history',()=>{const memory=new Map<string,string>();Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(key:string)=>memory.get(key)??null,setItem:(key:string,value:string)=>memory.set(key,value)}});const state=createDemoWorkflow('start');state.project.surveyTypes=['RNI'];state.calibrationChecklist.RNI=true;const before=JSON.stringify(state);assert.ok(workflowFormIssues(state).some(issue=>issue.stage==='Tahap 1'));assert.equal(JSON.stringify(state),before);const doc=sourceDocument('RNI','calibration')!;memory.set(sourceDocumentKey(state.project.id,doc.id),JSON.stringify(filledSourceFixture(doc)));assert.equal(workflowFormIssues(state).some(issue=>issue.stage==='Tahap 1'),false);assert.equal(JSON.stringify(state),before);});

import {applySubmissionEdit} from './submissionEdit';
test('Tahap 4: konfirmasi kesiapan lokal tidak memalsukan status VALID atau menghapus audit internal',()=>{
 const before=createDemoWorkflow('start');
 before.role='Penyedia Jasa / Ketua Tim';
 before.submission.validationStatus='Draft';
 before.audits[0].status='Lulus';
 const after=applySubmissionEdit(before,{
   localReadinessConfirmed:true,
   targetSystems:['SMD Jalan'],
   validationMessage:'Kesiapan lokal tercatat, menunggu sistem sumber',
 });
 assert.equal(after.submission.validationStatus,'Draft');
 assert.equal(after.submission.localReadinessConfirmed,true);
 assert.deepEqual(after.audits,before.audits);
 assert.equal(after.submission.targetSystems[0],'SMD Jalan');
 const edited=applySubmissionEdit(after,{rawFileName:'Revisi referensi paket'});
 assert.equal(edited.submission.localReadinessConfirmed,false);
 assert.equal(edited.submission.validationStatus,'Draft');
});

import {workflowMutationError} from './workflowMutationPermissions';
test('Tahap 4: keputusan V&V Balai membatalkan kesiapan lokal tanpa mengambil izin edit Penyedia',()=>{
 const before=createDemoWorkflow('start');
 before.role='PIC Balai / Pengguna Jasa';
 before.project.surveyTypes=['Lendutan'];
 before.submission.localReadinessConfirmed=true;
 const after=applySubmissionEdit(before,{stagedReviews:{Lendutan:{decision:'Temuan',note:'Perlu pemeriksaan ulang',reviewedAt:before.simulationDate}}});
 assert.equal(after.submission.localReadinessConfirmed,false);
 assert.equal(workflowMutationError(before,after,'/entry:Gerbang RNI/LRS'),undefined);
 const unauthorized={...after,submission:{...after.submission,rawFileName:'ubah oleh Balai'}};
 assert.ok(workflowMutationError(before,unauthorized,'/entry:Gerbang RNI/LRS'));
  // A real pre-existing handover reference may be cleared by an authorized Balai review.
  const withHandover={...before,submission:{...before.submission,reviewHandoverReference:'BA-SERAH-012'}};
  const reviewed=applySubmissionEdit(withHandover,{stagedReviews:{Lendutan:{decision:'Temuan',note:'Periksa ulang',reviewedAt:before.simulationDate}}});
  assert.equal(reviewed.submission.reviewHandoverReference,'');
  assert.equal(workflowMutationError(withHandover,reviewed,'/entry:Gerbang RNI/LRS'),undefined);
});

import {auditReviewEligibility} from './auditReviewEligibility';
test('Tahap 5: audit Balai dapat dimulai dengan referensi penyerahan lokal tanpa mengarang status VALID',()=>{
 const state=createDemoWorkflow('start');
 state.submission.validationStatus='Draft';
 state.audits[0].status='Lulus';
 assert.equal(auditReviewEligibility(state,2,true).canStart,false);
 const handed=applySubmissionEdit(state,{reviewHandoverReference:'BA-SERAH-012'});
 assert.equal(handed.submission.validationStatus,'Draft');
 assert.equal(handed.audits[0].status,'Lulus');
 assert.equal(auditReviewEligibility(handed,2,true).canStart,true);
 assert.equal(auditReviewEligibility(handed,3,true).canStart,false);
 handed.audits[1].status='Lulus';
 assert.equal(auditReviewEligibility(handed,3,true).canStart,false);
 handed.submission.validationStatus='VALID';
 assert.equal(auditReviewEligibility(handed,3,true).canStart,true);
 assert.equal(auditReviewEligibility(handed,3,false).canStart,false);
});
test('Tahap 5: perubahan referensi penyerahan menandai audit pemeriksa perlu ditinjau ulang',()=>{
 const state=createDemoWorkflow('start');
 state.submission.reviewHandoverReference='BA-1';
 state.audits[0].status='Lulus';
 state.audits[1].status='Lulus';
 state.audits[2].status='Lulus';
 const next=applySubmissionEdit(state,{reviewHandoverReference:'BA-2'});
 assert.equal(next.audits[0].status,'Lulus');
 assert.equal(next.audits[1].requiresReview,true);
 assert.equal(next.audits[2].requiresReview,true);
 assert.equal(next.submission.validationStatus,state.submission.validationStatus);
 const changed=applySubmissionEdit(next,{rawFileName:'REVISI-SUMBER'});
 assert.equal(changed.submission.reviewHandoverReference,'');
});

test('Tahap 4: revisi V&V bertahap membatalkan referensi serah lokal dan meninjau audit lanjut',()=>{
 const state=createDemoWorkflow('start');
 state.submission.reviewHandoverReference='BA-SERAH-001';
 state.audits[0].status='Lulus';
 state.audits[1].status='Lulus';
 const next=applySubmissionEdit(state,{stagedReviews:{Lendutan:{decision:'Temuan',note:'Pemeriksaan ulang',reviewedAt:state.simulationDate}}});
 assert.equal(next.submission.reviewHandoverReference,'');
 assert.equal(next.audits[0].status,'Lulus');
 assert.equal(next.audits[1].requiresReview,true);
 const actor={...state,role:'PIC Balai / Pengguna Jasa' as const};
 assert.equal(workflowMutationError(actor,{...next,role:actor.role},'/entry:Gerbang RNI/LRS'),undefined);
});
