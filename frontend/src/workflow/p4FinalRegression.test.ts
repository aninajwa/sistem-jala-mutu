import assert from 'node:assert/strict';
import test from 'node:test';
import { buildAuditSamplePlan, buildDirectorateScopePlan } from './auditSamplePlan';
import { auditSampleIntegrity } from './auditSampleIntegrity';
import { expandAuditUnits } from './auditSampleUnits';
import { createDemoWorkflow } from './demoScenario';
import { evaluateLrsGate, type DailySurveyRecord, type SurveyType } from './model';
import { sourceDocument } from './sourceDocumentModel';
import { sourceFieldRules } from './sourceFormValidation';
import { termOutputChecklist } from './termOutputChecklist';
import { acceptanceRecordCandidates } from './ba/acceptanceRecordSelection';

const types: SurveyType[] = ['IRI','PCI','Lendutan','RNI','Jembatan','Lereng','Drainase','Lalu Lintas'];
const demo = createDemoWorkflow('complete');
const seed = demo.dailyRecords[0];
const fixture = (surveyType:SurveyType, id:string, values:Partial<DailySurveyRecord> = {}) =>
  ({...seed, id, surveyType, road:'R-1', state:'Tercatat', date:'2026-06-01', time:'08:00', lengthKm:0, technicalData:{}, ...values} as DailySurveyRecord);

test('paket delapan survei memakai unit dan dasar sampling yang sesuai dengan jenis dan tingkat', () => {
  const segments = (type:SurveyType) => fixture(type,type,{technicalData:{auditUnits:JSON.stringify(
    Array.from({length:20},(_,i)=>({id:`${type}-seg-${i}`,key:`STA-${i}`,type:'segment',lengthKm:1}))) }});
  const records = [
    ...(['IRI','PCI','RNI','Drainase'] as const).map(segments),
    fixture('Lendutan','Lendutan',{technicalData:{pointIds:Array.from({length:20},(_,i)=>`PT-${i}`).join(',')}}),
    fixture('Lereng','Lereng',{technicalData:{objectId:'LG-1',auditUnits:'[{"key":"LG-1","groupKey":"Longsor"}]'}}),
    fixture('Jembatan','B-rutin',{technicalData:{inspection:'Rutin',assetId:'B-1'}}),
    fixture('Jembatan','B-detail',{technicalData:{inspection:'Detail',assetId:'B-1'}}),
    fixture('Lalu Lintas','Lalin',{trafficDurationMinutes:48*60}),
  ];
  const input = { packageId:'fixture-p4', surveyTypes:types, routes:['R-1'], records };
  const a1=buildAuditSamplePlan({...input,auditLevel:1});
  assert.deepEqual(a1.issues,[]);
  assert.equal(a1.sampleIds.length,records.length);
  const a2=buildAuditSamplePlan({...input,auditLevel:2});
  assert.deepEqual(a2.issues,[]);
  for(const type of ['IRI','PCI','RNI','Drainase'] as const) assert.equal(a2.coverage[type]?.sampleKm,1);
  assert.equal(a2.coverage.Lendutan?.sampleUnits,1);
  assert.equal(a2.coverage.Lereng?.sampleUnits,1);
  assert.deepEqual(a2.coverage.Jembatan?.bridgeGroups,{Rutin:{populationUnits:1,sampledUnits:1},Detail:{populationUnits:1,sampledUnits:1}});
  assert.equal(a2.coverage['Lalu Lintas']?.sampleUnits,3);
  const a3=buildDirectorateScopePlan({...input, counts:Object.fromEntries(types.map(t=>[t,1])),basisReference:'SURAT-QA'});
  assert.deepEqual(a3.issues,[]);
  assert.equal(a3.coverage.Jembatan?.sourceUnits,1);
  assert.equal(a3.sampleUnits.length,8);
  const stamps=a2.sampleUnits.map(unit=>({...unit,reviewStatus:'Valid' as const,evidenceReference:'QA'}));
  assert.deepEqual(auditSampleIntegrity({...input,audit:{level:2,sampleIds:a2.sampleIds,sampleUnits:stamps}}),[]);
});
test('pemeriksaan trafik menolak jam/durasi yang hilang dan tidak menempatkan seluruh sampel multi-hari pada hari pertama', () => {
  assert.equal(expandAuditUnits(fixture('Lalu Lintas','tanpa-jam',{time:'',trafficDurationMinutes:30})).units.length,0);
  assert.equal(expandAuditUnits(fixture('Lalu Lintas','durasi-invalid',{trafficDurationMinutes:Infinity})).units.length,0);
  const actual=expandAuditUnits(fixture('Lalu Lintas','lintas-hari',{time:'23:40',trafficDurationMinutes:40}));
  assert.deepEqual(actual.units.map(u=>u.date),['2026-06-01','2026-06-01','2026-06-02','2026-06-02']);
});
test('RNI/LRS menahan tanggal yang dinormalisasi kalender secara diam-diam dan topologi yang belum diperiksa', () => {
  const input = {...demo.submission,rniValidatedDate:'2026-02-30',topologyErrors:undefined};
  const checks=evaluateLrsGate(input,'2026-03-12');
  assert.equal(checks.passed,false);
  assert.equal(checks.checks.find(row=>row.label.includes('topologi'))?.pass,false);
  assert.equal(checks.checks.find(row=>row.label.includes('hari sebelum'))?.pass,false);
});
test('dokumen audit dapat ditelusuri untuk masing-masing tingkat dan metode PCI', () => {
  for(const type of types) for(const manual of type==='PCI'?[true,false]:[true]) {
    const staged=sourceDocument(type,'staged',manual);
    if(type==='Lendutan') assert.equal(staged,undefined);
    else assert.ok(staged && sourceFieldRules(staged).length>0,type);
    for(const level of [1,2,3]) {
      const audit=sourceDocument(type,'audit',manual,level);
      assert.ok(audit && sourceFieldRules(audit).length>0,`${type}/${level}`);
      if(type==='Lendutan') assert.equal(audit.auditLevel,level);
    }
  }
});
test('cakupan penerimaan mempertahankan ruang lingkup paket dan tidak menyatakan periode dari tanggal tidak sah', () => {
  demo.project.surveyTypes=['Jembatan'];
  demo.project.routes=['R-1'];
  demo.dailyRecords=[fixture('Jembatan','valid',{objectId:4}),fixture('Jembatan','tanggal-tidak-sah',{date:'2026-06-31'}),fixture('IRI','bukan-lingkup')];
  assert.deepEqual(acceptanceRecordCandidates(demo,'Jembatan').map(r=>r.id),['valid']);
  assert.equal(termOutputChecklist(demo,'T4').filter(row=>row.status==='Tidak berlaku').length,5);
  assert.equal(termOutputChecklist(demo,'T2').filter(row=>row.id.startsWith('kumpul-')).length,1);
});
