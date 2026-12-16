import test from 'node:test';
import assert from 'node:assert/strict';
import { submissionProblems, canSubmitHandover, canReviewHandover, applyHandoverSubmission, applyHandoverReview, handoverLinkProblems, type HandoverRecord } from './stage6Handover';

const sample:HandoverRecord={id:'x',packageId:'p',survey:'IRI',scope:'Ruas 1',evidence:'BA audit',submittedAt:'2026-11-24T00:00:00Z',status:'Diajukan',version:1,events:[]};
test('Penyerahan per survei mensyaratkan data dan bukti QAQC serta audit yang berlaku',()=>{
 assert.equal(submissionProblems('IRI','Ruas 1','BA',1,true).length,0);
 assert.equal(submissionProblems('IRI','','',0,false).length,4);
 assert.equal(canSubmitHandover('Penyedia Jasa / Ketua Tim',[],undefined),true);
 assert.equal(canSubmitHandover('Penyedia Jasa / Ketua Tim',[],sample),false);
});
test('Penyerahan dapat diajukan ulang setelah dikembalikan tanpa menghapus riwayat',()=>{
 const returned={...sample,status:'Perlu Perbaikan' as const};
 assert.equal(canSubmitHandover('Penyedia Jasa / Ketua Tim',[],returned),true);
 assert.equal(canReviewHandover('PIC Balai / Pengguna Jasa',returned),false);
 assert.equal(canReviewHandover('PIC Balai / Pengguna Jasa',sample),true);
});
test('Admin dan Direktorat tidak bisa mengirim atau memeriksa penyerahan Balai',()=>{
 for(const role of ['Admin','Direktorat / Pusat'] as const){
  assert.equal(canSubmitHandover(role,[],undefined),false);
  assert.equal(canReviewHandover(role,sample),false);
 }
 assert.equal(canReviewHandover('Penyedia Jasa / Ketua Tim',sample),false);
});


test('perjalanan utuh Penyedia → Balai kembalikan → Penyedia ajukan ulang → Balai periksa tidak menghapus riwayat',()=>{
  const first=applyHandoverSubmission({role:'Penyedia Jasa / Ketua Tim',packageId:'p',survey:'IRI',scope:'Ruas A',evidence:'BA IRI',problems:[],at:'2026-11-25T01:00:00Z',eventId:'e1',recordId:'r1'});
  assert.equal(first.status,'Diajukan'); assert.equal(first.version,1);
  const returned=applyHandoverReview({role:'PIC Balai / Pengguna Jasa',record:first,action:'Kembalikan',reason:'Bukti validasi tidak lengkap',at:'2026-11-25T02:00:00Z',eventId:'e2'});
  assert.equal(returned.status,'Perlu Perbaikan'); assert.equal(first.status,'Diajukan');
  const resubmitted=applyHandoverSubmission({role:'Penyedia Jasa / Ketua Tim',packageId:'p',survey:'IRI',scope:'Ruas A diperbaiki',evidence:'BA revisi',problems:[],previous:returned,at:'2026-11-25T03:00:00Z',eventId:'e3',recordId:'unused'});
  assert.equal(resubmitted.id,first.id); assert.equal(resubmitted.version,2); assert.equal(resubmitted.events.length,3);
  assert.deepEqual(resubmitted.events.map(e=>e.action),['Ajukan','Kembalikan','Ajukan']);
  const checked=applyHandoverReview({role:'PIC Balai / Pengguna Jasa',record:resubmitted,action:'Periksa',reason:'Diperiksa bersama lampiran versi 2.',at:'2026-11-25T04:00:00Z',eventId:'e4'});
  assert.equal(checked.status,'Diperiksa'); assert.equal(checked.events.length,4);
  assert.deepEqual(checked.events.slice(0, 2), returned.events);
  assert.deepEqual(checked.events.map(event => event.submissionVersion), [1, 1, 2, 2]);
  assert.equal(checked.events[3].note, 'Diperiksa bersama lampiran versi 2.');
  assert.deepEqual(handoverLinkProblems('p',['IRI'],[checked]),[]);
  assert.equal(checked.status==='Diperiksa',true); // not an official acceptance decision
});

test('keputusan penerimaan akhir prototipe harus mempunyai pengajuan diperiksa untuk semua jenis survei',()=>{
  const checked=applyHandoverReview({role:'PIC Balai / Pengguna Jasa',record:sample,action:'Periksa',reason:'',at:'2026-11-25T02:00:00Z',eventId:'e1'});
  assert.equal(handoverLinkProblems('p',['IRI','PCI'],[checked]).length,2); // sample has no Ajukan event; PCI missing
  const ready=applyHandoverSubmission({role:'Penyedia Jasa / Ketua Tim',packageId:'p',survey:'IRI',scope:'Ruas A',evidence:'BA',problems:[],at:'2026-11-25T01:00:00Z',eventId:'a1',recordId:'a'});
  const verified=applyHandoverReview({role:'PIC Balai / Pengguna Jasa',record:ready,action:'Periksa',reason:'',at:'2026-11-25T02:00:00Z',eventId:'a2'});
  assert.equal(handoverLinkProblems('p',['IRI','PCI'],[verified]).length,1);
  assert.equal(handoverLinkProblems('p',['IRI'],[verified]).length,0);
  assert.equal(handoverLinkProblems('other',['IRI'],[verified]).length,1);
});

test('peran terlarang, duplikat pengajuan, alasan kosong, dan pengajuan beda survei ditolak',()=>{
  const base=applyHandoverSubmission({role:'Penyedia Jasa / Ketua Tim',packageId:'p',survey:'IRI',scope:'Ruas A',evidence:'BA',problems:[],at:'2026-11-25T01:00:00Z',eventId:'a1',recordId:'a'});
  assert.throws(()=>applyHandoverSubmission({role:'Penyedia Jasa / Ketua Tim',packageId:'p',survey:'IRI',scope:'Ruas A',evidence:'BA',problems:[],previous:base,at:'2026-11-25T02:00:00Z',eventId:'a2',recordId:'z'}));
  assert.throws(()=>applyHandoverSubmission({role:'Admin',packageId:'p',survey:'IRI',scope:'Ruas A',evidence:'BA',problems:[],at:'2026-11-25T02:00:00Z',eventId:'a2',recordId:'z'}));
  assert.throws(()=>applyHandoverReview({role:'Direktorat / Pusat',record:base,action:'Periksa',reason:'',at:'2026-11-25T02:00:00Z',eventId:'a2'}));
  assert.throws(()=>applyHandoverReview({role:'PIC Balai / Pengguna Jasa',record:base,action:'Kembalikan',reason:'',at:'2026-11-25T02:00:00Z',eventId:'a2'}));
  const returned=applyHandoverReview({role:'PIC Balai / Pengguna Jasa',record:base,action:'Kembalikan',reason:'Perbaiki data',at:'2026-11-25T02:00:00Z',eventId:'a2'});
  assert.throws(()=>applyHandoverSubmission({role:'Penyedia Jasa / Ketua Tim',packageId:'p',survey:'PCI',scope:'Ruas A',evidence:'BA',problems:[],previous:returned,at:'2026-11-25T02:00:00Z',eventId:'a3',recordId:'a'}));
});

test('penyerahan yang baru dikirim belum cukup untuk penerimaan akhir',()=>{
  const pending=applyHandoverSubmission({role:'Penyedia Jasa / Ketua Tim',packageId:'p',survey:'IRI',scope:'Ruas A',evidence:'BA',problems:[],at:'2026-11-25T01:00:00Z',eventId:'a1',recordId:'a'});
  assert.ok(handoverLinkProblems('p',['IRI'],[pending]).length);
  const returned=applyHandoverReview({role:'PIC Balai / Pengguna Jasa',record:pending,action:'Kembalikan',reason:'Perbaiki bukti',at:'2026-11-25T02:00:00Z',eventId:'a2'});
  assert.ok(handoverLinkProblems('p',['IRI'],[returned]).length);
});

import { auditsComplete, validAuditLevels, auditLevelPassed, directorateVervalRecorded } from './auditCompletion';
import { INITIAL_WORKFLOW } from './model';
import { ACCEPTANCE_CRITERIA } from './acceptanceReadiness';
import { canMarkFinalReport, termReadiness } from './flowRules';

test('P4 V4: audit readiness rejects missing, duplicate and stale levels',()=>{
 const audits=INITIAL_WORKFLOW.audits.map(a=>({...a,status:'Lulus' as const,requiresReview:false}));
 assert.equal(auditsComplete(audits),true);
 assert.equal(auditsComplete([]),false);
 assert.equal(auditsComplete(audits.slice(0,2)),false);
 assert.equal(auditsComplete([audits[0],audits[1],audits[1]]),false);
 assert.deepEqual(validAuditLevels([audits[0],audits[1],audits[1]]),[1]);
 assert.equal(auditsComplete([audits[0],audits[1],{...audits[2],requiresReview:true}]),false);
});
test('P4 V4: final report cannot be marked when prior terms or audit levels are missing',()=>{
 const state=structuredClone(INITIAL_WORKFLOW);
 state.corrections=[]; state.audits=state.audits.map(a=>({...a,status:'Lulus',requiresReview:false})) as typeof state.audits;
 state.acceptance.semesterTwoEvidence={...state.acceptance.semesterTwoEvidence!,finalReportReference:'REF'};
 state.acceptance.terms=[]; assert.equal(canMarkFinalReport(state),false);
 state.submission.validationStatus='VALID'; state.audits[0].status='Belum Dimulai';
 assert.ok(termReadiness(state,'T3').length);
});
test('P4 V4: acceptance requires actual survey scope and explicit reasonableness check',()=>{
 assert.ok(handoverLinkProblems('p',[],[]).length);
 assert.ok(ACCEPTANCE_CRITERIA.includes('Kewajaran data memenuhi ketentuan'));
});


test('P4 V5: Penyedia may submit after internal audit even before Balai and Directorate audit',()=>{
 const audits=INITIAL_WORKFLOW.audits.map(a=>({...a,status:a.level===1?'Lulus' as const:'Belum Dimulai' as const,requiresReview:false}));
 assert.equal(auditsComplete(audits),false);
 assert.deepEqual(submissionProblems('IRI','Ruas A','BA internal',1,auditLevelPassed(audits,1)),[]);
 assert.equal(canReviewHandover('PIC Balai / Pengguna Jasa',sample),true);
 assert.match(submissionProblems('IRI','Ruas A','BA internal',1,auditLevelPassed([{...audits[0],requiresReview:true}],1)).join(' '),/Audit internal/);
 assert.equal(auditLevelPassed([audits[0],audits[0]],1),false);
});
test('P4 V5: Termin III requires actual Directorate BA, not merely passing status',()=>{
 const state=structuredClone(INITIAL_WORKFLOW);
 state.corrections=[];state.submission.validationStatus='VALID';
 state.audits=state.audits.map(a=>({...a,status:'Lulus',requiresReview:false,baNumber:''})) as typeof state.audits;
 assert.equal(directorateVervalRecorded(state.audits),false);
 assert.match(termReadiness(state,'T3').join(' '),/BA verifikasi dan validasi Direktorat/);
 state.audits[2].baNumber='BA-TEST';
 assert.equal(directorateVervalRecorded(state.audits),true);
 assert.deepEqual(termReadiness(state,'T3'),[]);
});

test('duplicate submissions, incorrect actor and stale review do not satisfy acceptance',()=>{
 const first=applyHandoverSubmission({role:'Penyedia Jasa / Ketua Tim',packageId:'p',survey:'IRI',scope:'Ruas A',evidence:'BA',problems:[],at:'2026-11-25T01:00:00Z',eventId:'a1',recordId:'a'});
 const reviewed=applyHandoverReview({role:'PIC Balai / Pengguna Jasa',record:first,action:'Periksa',reason:'',at:'2026-11-25T02:00:00Z',eventId:'a2'});
 assert.deepEqual(handoverLinkProblems('p',['IRI'],[reviewed]),[]);
 assert.ok(handoverLinkProblems('p',['IRI'],[first,reviewed]).length);
 assert.ok(handoverLinkProblems('p',['IRI'],[{...reviewed,events:[{...reviewed.events[0],actor:'Balai'},reviewed.events[1]]}]).length);
 assert.ok(handoverLinkProblems('p',['IRI'],[{...reviewed,events:[...reviewed.events,{...reviewed.events[1],action:'Kembalikan'}]}]).length);
});
