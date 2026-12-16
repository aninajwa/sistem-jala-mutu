import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_WORKFLOW, type DailySurveyRecord } from './model';
import { uniqueAuditLevel, auditLevelPassed } from './auditCompletion';
import { auditReviewEligibility } from './auditReviewEligibility';
import { termReadiness } from './flowRules';
const fresh = () => structuredClone(INITIAL_WORKFLOW);
test('audit identity is independent of ordering; duplicate and missing levels fail closed',()=>{
 const state=fresh(); const [a,b,c]=state.audits; a.status='Lulus'; b.status='Belum Dimulai';
 assert.equal(uniqueAuditLevel([c,b,a],1),a);
 assert.equal(auditLevelPassed([c,b,a],1),true);
 assert.equal(auditLevelPassed([a,a,c],1),false);
 assert.equal(uniqueAuditLevel([b,c],1),undefined);
});
test('Balai cannot use a duplicate or missing internal audit as prerequisite',()=>{
 const state=fresh(); state.submission.reviewHandoverReference='SURAT-1';
 state.audits[0].status='Lulus'; state.audits[0].requiresReview=false;
 assert.equal(auditReviewEligibility(state,2,true).canStart,true);
 const [a,b,c]=state.audits;
 state.audits=[c,b,a]; assert.equal(auditReviewEligibility(state,2,true).canStart,true);
 state.audits=[a,a,b]; assert.equal(auditReviewEligibility(state,2,true).canStart,false);
 state.audits=[a,c,c]; assert.equal(auditReviewEligibility(state,2,true).canStart,false);
});
test('Termin II requires actual in-scope records for every survey, not a single unrelated record',()=>{
 const state=fresh(); state.corrections=[]; state.cycle.requiresReview=false; state.cycleHistory={};
 state.cycle.certificateId='BA-TEST'; state.cycle.consistency='Konsisten'; state.cycle.heldRecordIds=[];
 state.project.surveyTypes=['IRI','PCI']; state.project.routes=['RUAS-TEST'];
 const seed:DailySurveyRecord={id:'TEST-RAW',date:'2027-06-10',time:'08:00',surveyType:'IRI',road:'RUAS-TEST',lengthKm:1,trafficDurationMinutes:0,lane:'1',direction:'Normal',weather:'Cerah',surfaceDry:true,glareFree:true,speedAndLaneCompliant:true,tool:'TEST',operator:'TEST',driver:'TEST',poi:'',disturbances:'',eventNotes:'',dailyToolCheck:{},rawValue:'4.5',cleanedValue:'4.5',cleaningReason:'',state:'Tercatat'};
 state.dailyRecords=[{...seed,surveyType:'IRI',road:'RUAS-TEST',state:'Tercatat'},{...seed,id:'pci',surveyType:'PCI',road:'OTHER',state:'Tercatat'}];
 assert.ok(termReadiness(state,'T2').some(x=>x.includes('PCI')));
 state.dailyRecords[1].road='RUAS-TEST'; assert.deepEqual(termReadiness(state,'T2'),[]);
 state.project.surveyTypes=[]; assert.ok(termReadiness(state,'T2').length);
});

test('T1 explicitly identifies unapproved preliminary report',()=>{const s=fresh();s.corrections=[];s.project.preparation.reportApproval='Draft';assert.deepEqual(termReadiness(s,'T1'),['Laporan pendahuluan belum disetujui Pengguna Jasa']);});

import {lrsFindingScope} from './lrsFindingScope';
import {defaultCase} from './correctionDefaults';
test('LRS finding requires actual road and survey scope, no default RNI or first road',()=>{
 const s=fresh();s.project.surveyTypes=['RNI','IRI'];s.project.routes=['A','B'];s.corrections=[];
 assert.equal(lrsFindingScope(s,'',''),undefined);assert.equal(lrsFindingScope(s,'PCI','A'),undefined);assert.equal(lrsFindingScope(s,'IRI','OTHER'),undefined);
 const c={...defaultCase(s,'lrs-a'),source:'Validasi sistem LRS',road:'A',surveyType:'RNI' as const};s.corrections=[c];
 assert.equal(lrsFindingScope(s,'RNI','A')?.existing,c);assert.equal(lrsFindingScope(s,'IRI','A')?.existing,undefined);assert.equal(lrsFindingScope(s,'RNI','B')?.existing,undefined);
 s.project.surveyTypes=['IRI'];s.project.routes=['B'];assert.equal(lrsFindingScope(s,'','')?.surveyType,'IRI');assert.equal(lrsFindingScope(s,'','')?.road,'B');
 s.project.routes=[];assert.equal(lrsFindingScope(s,'',''),undefined);
});
