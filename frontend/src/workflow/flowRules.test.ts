import { termOutputChecklist } from './termOutputChecklist';
import { ACCEPTANCE_CRITERIA, finalAcceptanceBlockers } from './acceptanceReadiness';
import { CALIBRATION_REVIEW_SUBJECTS, calibrationSourceSignature } from './calibrationReview';
import { effectiveProductionApproval } from './productionReadiness';
import { correctionVerificationMetadataFor } from "./correctionVerificationEvidence";
import {withProductionReferences} from './testing/productionFixture';
import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_WORKFLOW, evaluateProductionTest, evaluateLrsGate, notificationsFor, type DailySurveyRecord, type CorrectionCase } from './model';
import { fieldReadiness, canMarkFinalReport, correctionClosureErrors, applyClosedCorrection, dueScheduledBackup, semesterTwoReadiness, termReadiness, workflowDocumentReferences } from './flowRules';
import { pairStatistics, repeatStatistics, f1 } from './measurements';
import { specialCorrectionErrors } from './correctionRules';
import { PRODUCTION_REFERENCE_CHECKS, dailyChecks, dailyFields, dailyProductionMethodError, evaluateDailySurvey, legacyRoutineFields } from './surveyStandards';

const fresh=()=>{
  const state=structuredClone(INITIAL_WORKFLOW);
  state.productionApproval='Disetujui';
  state.productionApprovalBa='BA-UJI-SIMULASI';
  state.bridgeInspectionPermit=true;
  for(const type of state.project.surveyTypes){
    state.productionTests[type].evidenceReference='BA-UJI-SIMULASI';
    state.productionTests[type].referenceChecks=Object.fromEntries(PRODUCTION_REFERENCE_CHECKS[type].map(key=>[key,true]));
  }
  return withProductionReferences(state);
};
// Explicit synthetic review evidence for positive readiness tests only.
function withApprovedCalibration(state: ReturnType<typeof fresh>) {
  for (const type of state.project.surveyTypes) {
    if (!state.calibrations.some(c=>c.surveyType===type)) state.calibrations.push({...state.calibrations[0],id:`TEST-CAL-${type}`,surveyType:type});
    const entry={result:'Sesuai' as const,note:'Fixture pengujian',evidenceReference:'TEST-BA',reviewedAt:state.simulationDate,reviewer:'PIC Balai / Pengguna Jasa' as const,sourceSignature:calibrationSourceSignature(state,type)};
    state.calibrationReviews={...state.calibrationReviews,[type]:{...entry,subject:'Hasil kalibrasi',sections:Object.fromEntries(CALIBRATION_REVIEW_SUBJECTS.map(subject=>[subject,entry]))}};
  }
  return state;
}
const record:DailySurveyRecord={id:'TEST-RAW',date:'2027-06-10',time:'08:00',surveyType:'IRI',road:'Medan – Binjai',lengthKm:1,trafficDurationMinutes:0,lane:'1',direction:'Normal',weather:'Cerah',surfaceDry:true,glareFree:true,speedAndLaneCompliant:true,tool:'Profilometer Laser',operator:'Surveyor demo',driver:'Pengemudi demo',poi:'',disturbances:'',eventNotes:'',dailyToolCheck:{},rawValue:'4.5',cleanedValue:'4.5',cleaningReason:'',state:'Tercatat'};
const correction:CorrectionCase={id:'TEST-CASE',source:'Audit tingkat 2',blockedStage:'Audit tingkat 2',road:record.road,stationing:'0+000',rejectionReason:'Bukti pemrosesan perlu diperiksa',severity:'Mayor',owner:'PIC demo',dueDate:'2027-06-12',rootCause:'Pemrosesan',fieldDataValid:'Ya',surveyType:'IRI',actionType:'Koreksi pemrosesan dengan bukti',evidence:'Video dan foto referensi demo',originalValue:'4.5',proposedValue:'4.2',approval:'Disetujui',retest:'Lulus',status:'Verifikasi Ulang',returnStage:'Audit tingkat 2',linkedRecordId:record.id,verification:{surveyor:true,teamLeader:true,balai:true},reviewNote:'Bukti cocok'};

test('baseline delapan jenis dan rentang angka',()=>{
  const state=fresh();
  state.project.surveyTypes.forEach(type=>assert.equal(evaluateProductionTest(type,state.productionTests[type]).passed,true,type));
  assert.equal(evaluateProductionTest('IRI',{...state.productionTests.IRI,coefficientVariation:-1}).passed,false);
  assert.equal(evaluateProductionTest('PCI',{...state.productionTests.PCI,f1After:1.2}).passed,false);
});
test('PCI AI memerlukan enam benchmark, kategori dan lima ulangan',()=>{
  const pci=fresh().productionTests.PCI;
  for(const patch of [{sections:5},{repeats:4},{pciBenchmarkBalanced:false},{f1Before:.79},{f1After:.89},{segmentsWithinFive:50},{segmentsAtLeastFifteen:13}])assert.equal(evaluateProductionTest('PCI',{...pci,...patch}).passed,false);
  assert.equal(evaluateProductionTest('PCI',{...pci,pciManual:true,f1Before:0,f1After:0,meanAveragePrecision:0}).passed,true);
});
test('bukti sumber wajib; angka jenis lain tidak mempengaruhi IRI; blank aman setelah reload',()=>{
  assert.equal(evaluateProductionTest('IRI',INITIAL_WORKFLOW.productionTests.IRI).passed,false);
  const iri=fresh().productionTests.IRI;
  assert.equal(evaluateProductionTest('IRI',{...iri,f1After:-5,fwdLoad:-1}).passed,true);
  assert.equal(evaluateProductionTest('IRI',{...iri,sectionLengthKm:.6}).passed,false);
  const blank=JSON.parse(JSON.stringify({...iri,coefficientVariation:NaN}));
  assert.equal(evaluateProductionTest('IRI',blank).passed,false);
});
test('PCI manual memerlukan pembanding dan pemeriksaan antar-rater; ambang AI tidak diterapkan',()=>{
  const pci={...fresh().productionTests.PCI,pciManual:true,standardDeviation:99,f1After:-1};
  assert.equal(evaluateProductionTest('PCI',pci).passed,true);
  // KAK 11.2.4 puts the numeric 50%/12% criteria under AI, not under manual rating.
  assert.equal(evaluateProductionTest('PCI',{...pci,segmentsWithinFive:0,segmentsAtLeastFifteen:99}).passed,true);
  assert.equal(evaluateProductionTest('PCI',{...pci,ratersAgree:false}).passed,false);
  assert.equal(evaluateProductionTest('PCI',{...pci,productionDetails:{...pci.productionDetails,pciComparisonReference:''}}).passed,false);
});
test('LWD bukan FWD; korelasi 3 titik dan pengulangan diperiksa',()=>{
  const lwd={...fresh().productionTests.Lendutan,deflectionMethod:'LWD' as const,fwdLoad:10,lwdCorrelationPoints:3,lwdRepeats:3,lwdDifferenceMicrons:19,lwdDifferencePercent:12};
  assert.equal(evaluateProductionTest('Lendutan',lwd).passed,true);
  assert.equal(evaluateProductionTest('Lendutan',{...lwd,lwdCorrelationPoints:2}).passed,false);
  assert.equal(evaluateProductionTest('Lendutan',{...lwd,lwdDifferenceMicrons:20}).passed,false);
});
test('IRI harian memeriksa personel, pemanasan, kecepatan dan kelas alat',()=>{
  const r={...record,technicalData:{assetId:'STA-01',longitude:'98',latitude:'3',evidence:'RAW-DEMO',iriClass:'Kelas 1',crew:'3',recorder:'Pencatat',targetSpeed:'50',actualSpeed:'52.5',longWarmup:'Tidak',warmup:'5'}};
  r.dailyToolCheck=Object.fromEntries(dailyChecks(r).map(k=>[k,true]));
  assert.deepEqual(evaluateDailySurvey(r),[]);
  assert.ok(evaluateDailySurvey({...r,technicalData:{...r.technicalData,actualSpeed:'53'}}).length);
  assert.ok(evaluateDailySurvey({...r,weather:'Hujan'}).length);
  assert.ok(evaluateDailySurvey({...r,weather:'Hujan',technicalData:{...r.technicalData,longWarmup:'Ya',warmup:'15'}}).some(e=>e.includes('Profilometer optik')));
  assert.ok(evaluateDailySurvey({...r,surfaceDry:false}).some(e=>e.includes('Profilometer optik')));
  assert.equal(dailyChecks({...r,technicalData:{iriClass:'Kelas 3'}}).includes('Bounce test'),false);
});
test('lalu lintas memisahkan data hilang dari volume nol, hujan bukan blok umum',()=>{
  const r={...record,surveyType:'Lalu Lintas' as const,tool:'Traffic Counter',lengthKm:0,weather:'Hujan' as const,rawValue:'0',trafficDurationMinutes:85,technicalData:{assetId:'POS-1',longitude:'98',latitude:'3',evidence:'RAW',trafficMethod:'Durasi pendek',classification:'BM',plannedMinutes:'100',maxGap:'15',logbook:'LOG'}};
  r.dailyToolCheck=Object.fromEntries(dailyChecks(r).map(k=>[k,true]));
  assert.deepEqual(evaluateDailySurvey(r),[]);
  assert.ok(evaluateDailySurvey({...r,trafficDurationMinutes:84}).length);
  assert.ok(evaluateDailySurvey({...r,technicalData:{...r.technicalData,maxGap:'120'}}).length);
});
test('RNI menggunakan decameter dan formulir sumber 42 parameter',()=>{
  const r={...record,surveyType:'RNI' as const,tool:'Video Log',technicalData:{assetId:'LINK-1',longitude:'98',latitude:'3',evidence:'RAW',fromSta:'0',toSta:'100',laneCode:'L1',surfaceType:'21',surfaceYear:'2026',laneWidth:'3.5',surfaceWidth:'7',inventoryForm:'RNI-42'}};
  r.dailyToolCheck=Object.fromEntries(dailyChecks(r).map(k=>[k,true]));
  assert.deepEqual(evaluateDailySurvey(r),[]);
  assert.ok(evaluateDailySurvey({...r,lengthKm:100}).length);
});
test('LWD harian memerlukan seating, tiga pengukuran dan konfigurasi sensor',()=>{
  const r={...record,surveyType:'Lendutan' as const,tool:'LWD',lengthKm:0,technicalData:{assetId:'LWD-1',longitude:'98',latitude:'3',evidence:'RAW',method:'LWD',station:'5',temperature:'35',drops:'5',load:'12',slope:'4',geophones:'0,200,900',repeatDifferenceMicrons:'19',repeatDifferencePercent:'11'}};
  r.dailyToolCheck=Object.fromEntries(dailyChecks(r).map(k=>[k,true]));
  assert.deepEqual(evaluateDailySurvey(r),[]);
  assert.ok(evaluateDailySurvey({...r,technicalData:{...r.technicalData,drops:'4'}}).length);
  assert.ok(evaluateDailySurvey({...r,technicalData:{...r.technicalData,geophones:'0,200'}}).length);
});
test('jembatan khusus memerlukan rencana khusus dan objek tidak dipaksa memiliki km',()=>{
  const r={...record,surveyType:'Jembatan' as const,tool:'Formulir Survei',lengthKm:0,weather:'Hujan' as const,technicalData:{assetId:'BR-1',longitude:'98',latitude:'3',evidence:'FOTO',inspection:'Khusus',condition:'2',elementForm:'EL-1',specialPlan:'NDT-PLAN'}};
  r.dailyToolCheck=Object.fromEntries(dailyChecks(r).map(k=>[k,true]));
  assert.deepEqual(evaluateDailySurvey(r),[]);
  assert.ok(evaluateDailySurvey({...r,technicalData:{...r.technicalData,specialPlan:''}}).length);
});
test('lereng: urutan KM, keunikan ID inventarisasi dan rujukan inspeksi',()=>{
  const r={...record,surveyType:'Lereng' as const,tool:'GPS Navigasi',lengthKm:0,slopeFailureType:'Longsoran',technicalData:{assetId:'SL-1',longitude:'98',latitude:'3',evidence:'FOTO',activity:'Inventarisasi baru',kmStart:'5',kmEnd:'5.1',middleCoordinate:'98.001,3.001',endCoordinate:'98.002,3.002',riskForm:'RISK'}};
  r.dailyToolCheck=Object.fromEntries(dailyChecks(r).map(k=>[k,true]));
  assert.deepEqual(evaluateDailySurvey(r),[]);
  assert.ok(evaluateDailySurvey(r,[{...r,id:'EXISTING'}]).length);
  assert.ok(evaluateDailySurvey({...r,technicalData:{...r.technicalData,activity:'Inspeksi rutin'}}).length);
});
test('PCI harian manual tidak memakai larangan silau umum, tetapi nilai PCI dibatasi',()=>{
  const r={...record,surveyType:'PCI' as const,tool:'Formulir Survei',glareFree:false,technicalData:{assetId:'PCI-1',longitude:'98',latitude:'3',evidence:'FORM',pciMethod:'Manual',pci:'100',sampleUnit:'SU-1',distressForm:'DISTRESS'}};
  r.dailyToolCheck=Object.fromEntries(dailyChecks(r).map(k=>[k,true]));
  assert.deepEqual(evaluateDailySurvey(r),[]);
  assert.ok(evaluateDailySurvey({...r,technicalData:{...r.technicalData,pci:'101'}}).length);
  assert.ok(evaluateDailySurvey({...r,surfaceDry:false}).some(e=>e.includes('permukaan kering')));
});
test('laporan jembatan dan LRS drainase adalah gerbang nyata',()=>{
  const s=fresh();assert.equal(evaluateProductionTest('Jembatan',{...s.productionTests.Jembatan,bridgeTrialReportComplete:false}).passed,false);
  assert.equal(evaluateProductionTest('Drainase',{...s.productionTests.Drainase,stationingConsistent:false}).passed,false);
});
test('gerbang akhir periode, PIC, lokasi dan cakupan jembatan',()=>{
  const s=fresh();s.project.surveyTypes=['IRI'];s.dailyRecords=[record];withApprovedCalibration(s);
  assert.ok(fieldReadiness(s).length);
  Object.assign(s.cycle,{certificateId:'BA-DEMO',periodCompleted:true,userReview:'Sesuai',finalPeriodValidation:true,finalValidationLocation:'Lokasi kontrol',finalToolUnchanged:true});
  assert.deepEqual(fieldReadiness(s),[]);
  s.project.surveyTypes.push('Jembatan');withApprovedCalibration(s);s.dailyRecords.push({...record,id:'BRIDGE',surveyType:'Jembatan'});
  s.cycle.bridgeValidatedPercent=9;s.cycle.bridgeValidationReport='FRM-02-DEMO';
  assert.ok(fieldReadiness(s).some(m=>m.includes('≥10%')));
  s.cycle.bridgeValidatedPercent=10;assert.deepEqual(fieldReadiness(s),[]);
});
test('upload mengharuskan ikatan koordinat LRS dan Glossary',()=>{
  const s=fresh();Object.assign(s.submission,{rniValidatedDate:'2027-06-03'});
  assert.equal(evaluateLrsGate(s.submission,s.simulationDate).passed,false);
  Object.assign(s.submission,{coordinatesBoundToLrs:true,formatGlossaryCompliant:true});
  assert.equal(evaluateLrsGate(s.submission,s.simulationDate).passed,true);
});
test('laporan akhir tidak menunggu T4 yang memerlukannya',()=>{
  const s=fresh();s.acceptance.terms=s.acceptance.terms.map(t=>({...t,complete:t.id!=='T4'}));
  s.audits=s.audits.map(a=>({...a,status:'Lulus'})) as typeof s.audits;
  s.acceptance.semesterTwoEvidence={calibrationDate:'',calibrationReference:'',validationDate:'',validationReference:'',uploadDate:'',uploadValid:false,objectionsClosed:false,finalReportReference:'LAP-AKHIR-DEMO'};
  assert.equal(canMarkFinalReport(s),true);
});
test('Semester I tidak dapat dianggap sebagai siklus Semester II',()=>{
  const s=fresh();s.acceptance.semesterTwoRevalidation=true;
  assert.ok(semesterTwoReadiness(s).length);assert.ok(termReadiness(s,'T4').length);
});
test('bukti Semester II ditopang kalibrasi, uji baru dan rekaman',()=>{
  const s=fresh();s.simulationDate='2027-11-28';s.project.surveyTypes=['IRI'];
  s.acceptance.semesterTwoEvidence={calibrationDate:'2027-07-01',calibrationReference:'CAL-II',validationDate:'2027-07-02',validationReference:'BA-II',uploadDate:'2027-11-20',uploadValid:true,objectionsClosed:true,finalReportReference:'LAP-II'};
  s.calibrations[0].lastCalibrated='2027-07-01';s.productionTestDates={IRI:'2027-07-02'};
  s.dailyRecords=[{...record,date:'2027-07-03'}];withApprovedCalibration(s);
  assert.deepEqual(semesterTwoReadiness(s),[]);
  s.productionTestDates.IRI='2027-06-10';assert.ok(semesterTwoReadiness(s).length);
});
test('penutupan koreksi tidak mengubah nilai survei sumber; persetujuan lama ditinjau ulang',()=>{
  const s=fresh();s.dailyRecords=[structuredClone(record)];s.corrections=[{...correction,executionReference:'SMD-RESURVEY-TEST',retestReference:'BA-RETEST-TEST'}];s.submission.validationStatus='VALID';s.acceptance.finalAcceptance=true;
  assert.ok(correctionClosureErrors(s,s.corrections[0]).some(reason=>reason.includes('Surveyor')));
  const testCase = s.corrections[0];
  testCase.verificationEvidence = {
    surveyor: correctionVerificationMetadataFor(testCase, 'surveyor', 1, {reviewerIdentity:'Surveyor uji',reviewedAt:'2027-06-10T08:00:00+07:00',dataVersionReference:'CLEANED-UJI',evidenceReference:'DOK-S-UJI'}),
    teamLeader: correctionVerificationMetadataFor(testCase, 'teamLeader', 1, {reviewerIdentity:'Ketua Tim uji',reviewedAt:'2027-06-10T09:00:00+07:00',dataVersionReference:'CLEANED-UJI',evidenceReference:'DOK-TL-UJI'}),
    balai: correctionVerificationMetadataFor(testCase, 'balai', 1, {reviewerIdentity:'Balai uji',reviewedAt:'2027-06-10T10:00:00+07:00',dataVersionReference:'CLEANED-UJI',evidenceReference:'DOK-B-UJI'}),
  };
  assert.deepEqual(correctionClosureErrors(s,testCase),[]);
  const next=applyClosedCorrection(s,s.corrections[0]);
  assert.equal(next.dailyRecords[0].rawValue,'4.5');assert.equal(next.dailyRecords[0].cleanedValue,'4.5');
  assert.equal(s.dailyRecords[0].cleanedValue,'4.5');assert.equal(next.submission.validationStatus,'Draft');assert.equal(next.acceptance.finalAcceptance,false);
  assert.equal(next.corrections[0].status,'Ditutup');assert.equal(next.dailyRecords[0].cleaningReason,'');
  assert.equal(next.corrections[0].executionReference,'SMD-RESURVEY-TEST');
  assert.equal(next.corrections[0].retestReference,'BA-RETEST-TEST');
});
test('raw tidak cocok atau verifikasi tidak lengkap menahan penutupan',()=>{
  const s=fresh();s.dailyRecords=[record];
  assert.ok(correctionClosureErrors(s,{...correction,originalValue:'9'}).length);
  assert.ok(correctionClosureErrors(s,{...correction,verification:{surveyor:true,teamLeader:false,balai:false}}).length);
  assert.ok(correctionClosureErrors(s,{...correction,executionReference:'',retestReference:''}).some(reason=>reason.includes('referensi')));
  assert.throws(()=>applyClosedCorrection(s,{...correction,retest:'Gagal'}));
});
test('aturan khusus IRI, lendutan dan pemutakhiran jembatan',()=>{
  assert.ok(specialCorrectionErrors({...correction,rejectionReason:'speedhump'}).length);
  assert.ok(specialCorrectionErrors({...correction,ruleScenario:'Speedhump / oprit / jembatan',ruleChecks:{'Raw 10 m tetap utuh':true},ruleNumbers:{'Panjang dieliminasi per 100 m':41,'Sisa panjang valid (m)':59}}).length);
  assert.deepEqual(specialCorrectionErrors({...correction,ruleScenario:'Speedhump / oprit / jembatan',ruleChecks:{'Raw 10 m tetap utuh':true,'Segmen <60 m ditandai dan tidak dirata-ratakan':true},ruleNumbers:{'Panjang dieliminasi per 100 m':40,'Sisa panjang valid (m)':59}}),[]);
  assert.ok(specialCorrectionErrors({...correction,surveyType:'Lendutan',ruleScenario:'Nilai ekstrem',ruleNumbers:{'Jumlah konfirmasi':2}}).length);
  assert.ok(specialCorrectionErrors({...correction,surveyType:'Jembatan',ruleScenario:'Pemutakhiran setelah verval Direktorat',ruleChecks:{'Bencana / FHO dan perubahan dijelaskan':true}}).length);
});
test('statistik dihitung dari pengamatan; masukan rusak ditolak',()=>{
  const p=pairStatistics('1,1.1\n2,2.1\n3,3.1');assert.ok(Math.abs(p.coefficientA-1)<1e-9);assert.ok(Math.abs(p.coefficientB-.1)<1e-9);assert.ok(p.rSquared>.999);
  assert.deepEqual(repeatStatistics([2,2,2]),{mean:2,standardDeviation:0,coefficientVariation:0});
  assert.equal(f1(90,5,5),180/190);assert.throws(()=>pairStatistics('1,2\n1,2'));assert.throws(()=>repeatStatistics([0,0]));assert.throws(()=>f1(-1,0,0));
});
test('jadwal backup memerlukan multi-media dan tidak menggandakan snapshot',()=>{
  const s=fresh();s.backupSchedule={enabled:true,intervalDays:7,nextDate:s.simulationDate,media:['Perangkat kerja']};
  assert.equal(dueScheduledBackup(s),s);s.backupSchedule.media.push('Media eksternal');
  const next=dueScheduledBackup(s);assert.equal(next.backups.length,1);assert.equal(next.backupSchedule?.nextDate,'2027-06-17');assert.equal(dueScheduledBackup(next),next);
});
test('pengingat kasus dan milestone semester; referensi dokumen mengikuti status',()=>{
  const s=fresh();s.corrections=[{...correction,status:'Terbuka'}];
  assert.ok(notificationsFor(s).some(n=>n.id===`correction-${correction.id}`));assert.ok(notificationsFor(s).some(n=>n.id==='semester-one-upload'));
  s.simulationDate='2027-11-14';assert.ok(notificationsFor(s).some(n=>n.id==='semester-two-upload'));
  s.productionApproval='Draft';assert.equal(workflowDocumentReferences(s).find(r=>r.name==='BA Persetujuan Alat & Metode')?.status,'Draft');
});

test('referensi BA lama tidak dianggap lulus saat pemeriksaan ulang diperlukan',()=>{
  const s=fresh(); s.cycle.certificateId='BA-VERVAL';s.cycle.requiresReview=true;
  s.audits[1].baNumber='BA-AUDIT';s.audits[1].status='Lulus';s.audits[1].requiresReview=true;
  const rows=workflowDocumentReferences(s);
  assert.equal(rows.find(r=>r.reference==='BA-VERVAL')?.status,'Perlu pemeriksaan ulang');
  assert.equal(rows.find(r=>r.reference==='BA-AUDIT')?.status,'Perlu pemeriksaan ulang');
});
test('dokumen kasus selesai memisahkan bukti usulan, pelaksanaan dan pemeriksaan ulang',()=>{
  const s=fresh();s.corrections=[{...correction,status:'Ditutup',executionReference:'HASIL-01',retestReference:'UJI-01'},{...correction,id:'LEGACY',status:'Ditutup',executionReference:'',retestReference:''}];
  const rows=workflowDocumentReferences(s);
  assert.equal(rows.find(r=>r.reference==='TEST-CASE · HASIL-01')?.name,'Hasil pelaksanaan tindakan perbaikan');
  assert.equal(rows.find(r=>r.reference==='TEST-CASE · UJI-01')?.status,'Lulus');
  assert.equal(rows.filter(r=>r.reference.startsWith('LEGACY ·')).length,1);
});

 test('referensi periode arsip tetap tersedia dan tidak mengikuti keputusan periode aktif',()=>{
 const s=fresh(); s.activeCyclePeriod=2; s.cycle.certificateId='BA-P2'; s.cycle.consistency='Konsisten'; s.cycle.requiresReview=false;
 s.cycleHistory={'1':{...s.cycle,certificateId:'BA-P1',requiresReview:true},'2':{...s.cycle,certificateId:'BA-P2-OLD',requiresReview:true}};
 const rows=workflowDocumentReferences(s);
 assert.equal(rows.find(r=>r.reference==='BA-P1')?.status,'Perlu pemeriksaan ulang');
 assert.equal(rows.find(r=>r.reference==='BA-P2')?.status,'Konsisten');
 assert.ok(!rows.some(r=>r.reference==='BA-P2-OLD'));
 });
 test('BA penerimaan parsial lama tidak tampak berlaku ketika termin dibuka kembali',()=>{
 const s=fresh(); s.acceptance.partialReceipts=['BA penerimaan T1','BA penerimaan T2'];
 s.acceptance.terms=s.acceptance.terms.map(t=>({...t,complete:t.id==='T1'}));
 const rows=workflowDocumentReferences(s);
 assert.equal(rows.find(r=>r.name==='Dokumen pendukung termin'&&r.reference==='Termin T1')?.status,'Tercatat');
 assert.equal(rows.find(r=>r.name==='Dokumen pendukung termin'&&r.reference==='Termin T2')?.status,'Perlu pemeriksaan ulang');
 });

test('laporan validasi jembatan arsip mengikuti periode asal',()=>{
 const s=fresh();s.activeCyclePeriod=2;s.cycle.bridgeValidationReport='J-P2';s.cycle.bridgeFieldValidation=true;s.cycle.requiresReview=false;
 s.cycleHistory={'1':{...s.cycle,bridgeValidationReport:'J-P1',requiresReview:true},'2':{...s.cycle,bridgeValidationReport:'J-P2-OLD'}};
 const rows=workflowDocumentReferences(s);assert.equal(rows.find(r=>r.reference==='J-P1')?.status,'Perlu pemeriksaan ulang');assert.equal(rows.find(r=>r.reference==='J-P2')?.status,'Terverifikasi');assert.ok(!rows.some(r=>r.reference==='J-P2-OLD'));
});

test('Termin I blocks active upstream quality findings but not unrelated later audit findings',()=>{
 const s=fresh();
 for(const blockedStage of ['Persiapan','Kalibrasi','Validasi produksi']) {
  const c={...correction,blockedStage,status:'Terbuka' as const};
  assert.match(termReadiness({...s,corrections:[c]},'T1').join(' '),/Temuan persiapan/);
  assert.deepEqual(termReadiness({...s,corrections:[{...c,status:'Ditutup'}]},'T1'),termReadiness({...s,corrections:[]},'T1'));
 }
 assert.deepEqual(termReadiness({...s,corrections:[{...correction,status:'Terbuka'}]},'T1'),termReadiness({...s,corrections:[]},'T1'));
});

 test('penutupan kasus persiapan mengembalikan laporan pendahuluan dan Termin I untuk evaluasi',()=>{
 const s=fresh();
 s.acceptance.terms=s.acceptance.terms.map(t=>({...t,complete:true}));
 const c:CorrectionCase={...correction,source:'Persiapan',blockedStage:'Persiapan',returnStage:'Persiapan',linkedRecordId:undefined,fieldDataValid:'Tidak Berlaku',actionType:'Pelatihan ulang',executionReference:'DOK-PELAKSANAAN',retestReference:'DOK-UJI'};
 s.corrections=[c];
 assert.deepEqual(correctionClosureErrors(s,c),[]);
 const next=applyClosedCorrection(s,c);
 assert.equal(next.project.preparation.reportApproval,'Perlu Revisi');
 assert.equal(next.acceptance.terms.find(t=>t.id==='T1')?.complete,false);
 assert.equal(next.productionApproval,s.productionApproval);
 assert.equal(next.corrections[0].status,'Ditutup');
 assert.ok(termReadiness(next,'T1').length);
 assert.equal(s.project.preparation.reportApproval,'Disetujui');
 });

test('penutupan pengingat administratif historis tidak mengubah kesiapan mutu',()=>{
 const s=fresh();
 for (const source of ['Notifikasi H+0: pengingat','Pengingat H+0 terlewat']) {
  const c:CorrectionCase={...correction,source,linkedRecordId:undefined,fieldDataValid:'Tidak Berlaku',actionType:'Investigasi keterlambatan dan rencana tindak lanjut',executionReference:'DOK-PELAKSANAAN',retestReference:'DOK-UJI'};
  const before={...s,corrections:[c]};
  assert.deepEqual(correctionClosureErrors(before,c),[]);
  assert.deepEqual(applyClosedCorrection(before,c),{...before,corrections:[{...c,status:'Ditutup'}]});
 }
});

test('X01: persetujuan efektif konsisten; BA hilang, kalibrasi kedaluwarsa dan review usang menahan kesiapan',()=>{
  const s=fresh();s.project.surveyTypes=['IRI'];s.calibrations=s.calibrations.filter(c=>c.surveyType==='IRI');withApprovedCalibration(s);
  assert.equal(effectiveProductionApproval(s),true);
  assert.deepEqual(termReadiness(s,'T1'),[]);
  for(const mutate of [(x:typeof s)=>{x.productionApprovalBa=' ';},(x:typeof s)=>{x.calibrations[0].dueDate='2000-01-01';},(x:typeof s)=>{x.calibrationReviews={};}]){
    const next=structuredClone(s);mutate(next);
    assert.equal(effectiveProductionApproval(next),false);
    assert.ok(fieldReadiness(next).some(m=>m.includes('alat/metode belum efektif')));
    assert.ok(termReadiness(next,'T1').length);
    assert.equal(next.productionApproval,'Disetujui');
  }
});

test('KAK 2026 IRI and PCI limits retain exact inclusive and exclusive boundaries',()=>{
 const {IRI:iri,PCI:pci}=fresh().productionTests;
 assert.equal(evaluateProductionTest('IRI',{...iri,coefficientA:.95,coefficientB:-.25,rSquared:.95,coefficientVariation:5}).passed,true);
 assert.equal(evaluateProductionTest('IRI',{...iri,coefficientA:1.05,coefficientB:.25}).passed,true);
 for(const patch of [{coefficientA:.949},{coefficientA:1.051},{coefficientB:-.251},{coefficientB:.251},{rSquared:.949},{coefficientVariation:5.01}])assert.equal(evaluateProductionTest('IRI',{...iri,...patch}).passed,false);
 assert.equal(evaluateProductionTest('PCI',{...pci,segmentsWithinFive:50.01,segmentsAtLeastFifteen:12,f1Before:.8,f1After:.9}).passed,true);
 for(const patch of [{segmentsWithinFive:50},{segmentsAtLeastFifteen:12.01},{f1Before:.799},{f1After:.899}])assert.equal(evaluateProductionTest('PCI',{...pci,...patch}).passed,false);
});

// KAK 2026 11.4: routine inspection has its own form and follow-up, not a fabricated detail NK.
test('jembatan rutin memakai formulir rutin, tanpa memaksa NK detail',()=>{
 const r={...record,surveyType:'Jembatan' as const,tool:'Formulir Survei',lengthKm:0,technicalData:{assetId:'BR-RUTIN',longitude:'98',latitude:'3',evidence:'FOTO',inspection:'Rutin',routineForm:'INVI-J-RUTIN',routineAdministration:'FORM-ADM',routineSecurity:'Akses terganggu',routineSafety:'Perlu pengamanan',routineComfort:'Gangguan pengguna',routineOngoingWorks:'Rehabilitasi',routineSocial:'Akses warga terganggu',routineInventoryUpdate:'Perlu penelaahan',routineDetailUpdate:'Tidak ada',routineEmergency:'Ya',routineEmergencyReason:'Pengamanan akses',routineSpecial:'Tidak'}};
 r.dailyToolCheck=Object.fromEntries(dailyChecks(r).map(k=>[k,true]));
 assert.deepEqual(evaluateDailySurvey(r),[]);
 assert.ok(evaluateDailySurvey({...r,technicalData:{...r.technicalData,routineForm:''}}).length);
 assert.ok(evaluateDailySurvey({...r,technicalData:{...r.technicalData,inspection:'Detail'}}).length);
});


test('pemeriksaan rutin: seluruh data KAK 11.4 wajib tersedia, kondisi buruk bukan kegagalan survei',()=>{
 const r={...record,surveyType:'Jembatan' as const,tool:'Formulir Survei',lengthKm:0,technicalData:{assetId:'BR-RUTIN',longitude:'98',latitude:'3',evidence:'FOTO',inspection:'Rutin',routineForm:'A.3',routineAdministration:'ADM',routineSecurity:'Rusak',routineSafety:'Tidak aman',routineComfort:'Terganggu',routineOngoingWorks:'Tidak ada',routineSocial:'Keluhan warga',routineInventoryUpdate:'Tidak ada',routineDetailUpdate:'Perlu pembaruan',routineEmergency:'Ya',routineEmergencyReason:'Pengamanan akses',routineSpecial:'Ya',routineSpecialReason:'Evaluasi struktur'}};
 r.dailyToolCheck=Object.fromEntries(dailyChecks(r).map(k=>[k,true]));
 assert.deepEqual(evaluateDailySurvey(r),[]);
 for(const field of dailyFields(r).filter(f=>!f.optional)) assert.ok(evaluateDailySurvey({...r,technicalData:{...r.technicalData,[field.key]:''}}).length,field.key);
 assert.ok(!dailyFields(r).some(f=>f.key==='condition'));
 const noNeeds={...r,technicalData:{...r.technicalData,routineEmergency:'Tidak',routineSpecial:'Tidak',routineEmergencyReason:'',routineSpecialReason:''}};
 assert.deepEqual(evaluateDailySurvey(noNeeds),[]);
 const old={...r,technicalData:{assetId:'BR-RUTIN',longitude:'98',latitude:'3',evidence:'FOTO',inspection:'Rutin',routineForm:'A.3',routineCondition:'Akses terganggu',routineFollowup:'Perlu penelaahan'}};
 const before=structuredClone(old);assert.equal(legacyRoutineFields(old).length,2);assert.ok(evaluateDailySurvey(old).length);assert.deepEqual(old,before);
});

test('metode harian PCI dan lendutan mengikuti metode produksi; FWD tidak menerima alat lain',()=>{
 const tests=fresh().productionTests;
 const pci={surveyType:'PCI' as const,technicalData:{pciMethod:'AI'}};
 assert.equal(dailyProductionMethodError(pci,{...tests,PCI:{...tests.PCI,pciManual:false}}),undefined);
 assert.match(dailyProductionMethodError(pci,{...tests,PCI:{...tests.PCI,pciManual:true}})!,/Manual/);
 const lwd={surveyType:'Lendutan' as const,technicalData:{method:'LWD'}};
 assert.equal(dailyProductionMethodError(lwd,{...tests,Lendutan:{...tests.Lendutan,deflectionMethod:'LWD'}}),undefined);
 assert.match(dailyProductionMethodError(lwd,{...tests,Lendutan:{...tests.Lendutan,deflectionMethod:'FWD'}})!,/FWD/);
 assert.equal(dailyProductionMethodError({...lwd,surveyType:'IRI'},tests),undefined);
 const fwd={...record,surveyType:'Lendutan' as const,tool:'FWD Dynatest',lengthKm:0,technicalData:{assetId:'FWD-1',longitude:'98',latitude:'3',evidence:'RAW',method:'FWD',station:'1',temperature:'27',drops:'2',load:'40',slope:'2',sensors:'7',geophones:'0 200 300 450 600 900 1200'}};
 fwd.dailyToolCheck=Object.fromEntries(dailyChecks(fwd).map(k=>[k,true]));
 assert.deepEqual(evaluateDailySurvey(fwd),[]);
 assert.ok(evaluateDailySurvey({...fwd,tool:'GPS Navigasi'}).some(e=>e.includes('Metode lendutan')));
});


test('nomor ruas dan STA dapat dicatat tanpa menebak identitas atau menolak rekaman lama',()=>{
 const r={...record,technicalData:{assetId:'STA-01',longitude:'98',latitude:'3',evidence:'RAW',iriClass:'Kelas 1',crew:'3',recorder:'Pencatat',targetSpeed:'50',actualSpeed:'50',longWarmup:'Tidak',warmup:'5'}};
 r.dailyToolCheck=Object.fromEntries(dailyChecks(r).map(k=>[k,true]));
 assert.deepEqual(evaluateDailySurvey(r),[]);
 for(const key of ['roadNumber','stationing'])assert.equal(dailyFields(r).find(f=>f.key===key)?.optional,true);
 const filled={...r,technicalData:{...r.technicalData,roadNumber:'R-01',stationing:'10+100'}};
 assert.deepEqual(evaluateDailySurvey(filled),[]);
 assert.equal(Object.hasOwn(r.technicalData,'roadNumber'),false);
});

test('drainase records actual source object and five-class condition without making poor condition a QA failure',()=>{const r={...record,surveyType:'Drainase' as const,technicalData:{assetId:'D-1',longitude:'98.6',latitude:'3.4',evidence:'RAW',drainageObject:'Gorong-gorong',drainageCondition:'Rusak berat',drainageForm:'INDRAIN'}};const ready={...r,dailyToolCheck:Object.fromEntries(dailyChecks(r).map(key=>[key,true]))};assert.deepEqual(evaluateDailySurvey(ready),[]);assert.ok(evaluateDailySurvey({...ready,technicalData:{...ready.technicalData,drainageCondition:'Tidak diketahui'}}).some(e=>e.includes('Kondisi drainase')));});

test('P4 V4: old acceptance criteria need explicit review of reasonableness; historical decision is preserved',()=>{
 const s=fresh();
 s.acceptance.finalAcceptance=true;
 s.acceptance.acceptanceDecision='Diterima';
 s.acceptance.acceptanceCriteria=Object.fromEntries(ACCEPTANCE_CRITERIA.filter(c=>c!=='Kewajaran data memenuhi ketentuan').map(c=>[c,true]));
 s.corrections=[{...correction,source:'Pengingat H+0 terlewat',status:'Terbuka'}];
 const before=structuredClone(s.acceptance);
 const blockers=finalAcceptanceBlockers(s);
 assert.ok(blockers.includes('Kriteria penerimaan belum lengkap.'));
 assert.ok(!blockers.includes('Temuan mutu masih terbuka.'));
 assert.deepEqual(s.acceptance,before);
 s.acceptance.acceptanceCriteria['Kewajaran data memenuhi ketentuan']=true;
 s.corrections=[{...correction,status:'Terbuka'}];
 const next=finalAcceptanceBlockers(s);
 assert.ok(!next.includes('Kriteria penerimaan belum lengkap.'));
 assert.ok(next.includes('Temuan mutu masih terbuka.'));
});

 test('T4 evidence remains visible before upload and objection closure; partial daily data does not certify output',()=>{
  const s=fresh();s.simulationDate='2027-11-28';s.project.surveyTypes=['IRI'];
  s.acceptance.semesterTwoEvidence={calibrationDate:'2027-07-01',calibrationReference:'CAL-II',validationDate:'2027-07-02',validationReference:'BA-II',uploadDate:'',uploadValid:false,objectionsClosed:false,finalReportReference:''};
  s.calibrations[0].lastCalibrated='2027-07-01';s.productionTestDates={IRI:'2027-07-02'};
  s.dailyRecords=[{...record,date:'2027-07-03'}];withApprovedCalibration(s);
  const rows=termOutputChecklist(s,'T4');
  assert.equal(rows.find(r=>r.id==='kalibrasi-ii')?.status,'Tercatat');
  assert.equal(rows.find(r=>r.id==='ba-ii')?.status,'Tercatat');
  assert.equal(rows.find(r=>r.id==='upload-ii')?.status,'Belum tercatat');
  assert.equal(rows.find(r=>r.id==='kumpul-ii')?.status,'Perlu konfirmasi');
  assert.match(rows.find(r=>r.id==='kumpul-ii')?.reference||'',/1 rekaman/);
  assert.ok(semesterTwoReadiness(s).length);
  s.productionTestDates.IRI='2027-06-10';
  assert.equal(termOutputChecklist(s,'T4').find(r=>r.id==='ba-ii')?.status,'Belum tercatat');
});
