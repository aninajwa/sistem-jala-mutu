import assert from 'node:assert/strict';
import test from 'node:test';
import {periodicConsistency,periodicHoldIds,periodicMetricStatus} from './p3Consistency';
import type {DailySurveyRecord} from './model';
test('P3 consistency uses identical inclusive limits and rejects invalid numbers',()=>{
 assert.equal(periodicConsistency(['IRI'],5,null,'Sesuai',false),'Konsisten');
 assert.equal(periodicConsistency(['IRI'],5.001,null,'Sesuai',false),'Tidak Konsisten');
 assert.equal(periodicConsistency(['PCI'],null,8,'Sesuai',true),'Konsisten');
 assert.equal(periodicConsistency(['PCI'],null,8.001,'Sesuai',true),'Tidak Konsisten');
 assert.equal(periodicConsistency(['PCI'],null,10,'Sesuai',false),'Konsisten');
 assert.equal(periodicConsistency(['PCI'],null,10.001,'Sesuai',false),'Tidak Konsisten');
 assert.equal(periodicMetricStatus(-1,5),'fail');assert.equal(periodicMetricStatus(NaN,5),'fail');assert.equal(periodicMetricStatus(null,5),'pending');
 assert.equal(periodicConsistency(['IRI'],null,null,'Sesuai',false),'Belum Diperiksa');
 assert.equal(periodicConsistency(['IRI'],null,null,'Tidak Sesuai',false),'Tidak Konsisten');
 assert.equal(periodicConsistency(['Lereng'],null,null,'Sesuai',false),'Konsisten');
});
test('P3 hold matches exact operator or tool, selected survey and period only',()=>{
 const record=(id:string,patch:Partial<DailySurveyRecord>={}):DailySurveyRecord=>({id,surveyType:'PCI',road:'R1',date:'2026-01-05',state:'Tercatat',tool:'Alat A',operator:'Petugas A',...patch} as DailySurveyRecord);
 const rows=[record('a'),record('b',{operator:'Petugas B'}),record('c',{surveyType:'IRI'}),record('d',{date:'2026-01-15'}),record('e',{road:'R2'}),record('f',{state:'Ditahan'})];
 assert.deepEqual(periodicHoldIds(rows,'PCI',['R1'],'2026-01-01','2026-01-14','Petugas A'),['a']);
 assert.deepEqual(periodicHoldIds(rows,'PCI',['R1'],'2026-01-01','2026-01-14','Alat A'),['a','b']);
 assert.deepEqual(periodicHoldIds(rows,'PCI',['R1'],'2026-01-01','2026-01-14','Tidak ada'),[]);
 assert.deepEqual(periodicHoldIds(rows,'PCI',['R1'],'','2026-01-14',''),[]);
});

import {sourceScalarResult} from './sourceScalarEvaluation';
import {sourceDocument} from './sourceDocumentModel';
import {periodicSourceStatusReady} from './periodicDecision';
test('P3 PCI Manual uses exact source percentages for four consistency tables',()=>{
 const doc=sourceDocument('PCI','consistency',true)!;
 for(const [table,col,pass,fail] of [[3,5,'10','10.1'],[4,4,'85','84.9'],[5,4,'85','84.9'],[6,4,'15','15.1']] as const){
  const key=`value:t${table}:r2:c${col}`;
  assert.equal(sourceScalarResult(doc,table,2,{[key]:pass})?.label,'Sesuai');
  assert.equal(sourceScalarResult(doc,table,2,{[key]:fail})?.label,'Tidak Sesuai');
  assert.equal(sourceScalarResult(doc,table,2,{})?.label,'Belum dapat dinilai');
 }
 assert.equal(periodicSourceStatusReady({complete:true,concerns:[],technicalFailures:['Nilai melebihi ambang']},'PCI','consistency'),false);
 assert.equal(periodicSourceStatusReady({complete:true,concerns:[],technicalFailures:[]},'PCI','consistency'),true);
});

import {sourceInspectionStatus} from './repository/sourceChecklistRepository';
test('P3 source review exposes actual numeric failure even with a positive status choice',()=>{
 const result=sourceInspectionStatus('P','PCI','consistency',true,undefined,{'value:t3:r2:c5':'11','t3:r2:c6':'Ya'});
 assert.ok(result.technicalFailures.some(reason=>reason.includes('11%')));
 const invalid=sourceInspectionStatus('P','PCI','consistency',true,undefined,{'value:t4:r2:c4':'101','t4:r2:c5':'Ya'});
 assert.ok(invalid.technicalFailures.some(reason=>reason.includes('Belum dapat dinilai')));
});
