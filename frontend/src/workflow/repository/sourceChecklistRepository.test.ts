import {filledSourceFixture} from '../testing/sourceFixture';
import test from 'node:test';import assert from 'node:assert/strict';
import {sourceInspectionStatus} from './sourceChecklistRepository';import {sourceDocument,documentQuestions,sourceDocumentKey} from '../sourceDocumentModel';
test('audit completeness is isolated by package, survey and audit level; no old approval is copied',()=>{
 const memory=new Map<string,string>();Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(key:string)=>memory.get(key)??null,setItem:(key:string,value:string)=>memory.set(key,value)}});
 const document=sourceDocument('PCI','audit')!,answers=filledSourceFixture(document);
 memory.set(sourceDocumentKey('p::audit-1',document.id),JSON.stringify(answers));assert.equal(sourceInspectionStatus('p::audit-1','PCI','audit').complete,true);
 assert.equal(sourceInspectionStatus('p::audit-2','PCI','audit').complete,false);assert.equal(sourceInspectionStatus('q::audit-1','PCI','audit').complete,false);
 assert.equal(sourceInspectionStatus('p::audit-1','IRI','audit').complete,false);
 const question=documentQuestions(document).find(item=>item.options.includes('Tidak'))!;answers[question.id]='Tidak';memory.set(sourceDocumentKey('p::audit-1',document.id),JSON.stringify(answers));assert.ok(sourceInspectionStatus('p::audit-1','PCI','audit').concerns.length>0);
});

test('PCI Manual existing correction status never creates a new concern from Tidak',()=>{
 const memory=new Map<string,string>();Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(key:string)=>memory.get(key)??null,setItem:(key:string,value:string)=>memory.set(key,value)}});
 const document=sourceDocument('PCI','audit',true,1)!,answers=filledSourceFixture(document);
 const questions=documentQuestions(document).filter(q=>q.table===11&&q.label.endsWith('Status Tindakan Perbaikan'));assert.equal(questions.length,6);
 for(const q of questions)answers[q.id]='Tidak';memory.set(sourceDocumentKey('review::audit-1',document.id),JSON.stringify(answers));
 const result=sourceInspectionStatus('review::audit-1','PCI','audit');
 for(const q of questions)assert.ok(!result.concerns.some(v=>v.includes(q.label)),q.label);
});
test('Lendutan no finding is not an adverse acceptance finding; unfinished action remains visible',()=>{
 const memory=new Map<string,string>();Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(key:string)=>memory.get(key)??null,setItem:(key:string,value:string)=>memory.set(key,value)}});
 const document=sourceDocument('Lendutan','acceptance')!,answers=filledSourceFixture(document),id='t49:r5:c3';
 const question=documentQuestions(document).find(q=>q.id===id)!;assert.ok(question);
 for(const [option,expected] of [['Tidak Ada Temuan',false],['Selesai',false],['Belum Ditindaklanjuti',true]] as const){
  answers[id]=option;memory.set(sourceDocumentKey('acceptance',document.id),JSON.stringify(answers));
  const result=sourceInspectionStatus('acceptance','Lendutan','acceptance');
  assert.ok(result.validation?.rules.some(r=>r.id===id));assert.equal(result.concerns.some(v=>v.includes(question.label)),expected);
 }
});

// C02: propagate computed bridge differences to review without making the form incomplete.
test('Jembatan computed Minor/Major are review concerns, not incomplete forms or audit decisions',()=>{
 const memory=new Map<string,string>();Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(key:string)=>memory.get(key)??null,setItem:(key:string,value:string)=>memory.set(key,value)}});
 const document=sourceDocument('Jembatan','calibration')!,answers=filledSourceFixture(document);
 for(const [value,expected] of [['2',''],['3','Minor'],['4','Major']] as const){
  answers['value:t13:r2:c3']='2';answers['value:t13:r2:c4']=value;memory.set(sourceDocumentKey('bridge',document.id),JSON.stringify(answers));
  const result=sourceInspectionStatus('bridge','Jembatan','calibration');
  assert.equal(result.concerns.some(v=>v.startsWith('T13/R2 — ')),!!expected);
  if(expected)assert.ok(result.concerns.some(v=>v.startsWith(`T13/R2 — ${expected}:`)));
  assert.ok(!result.validation?.issues.some(v=>v.id==='value:t13:r2:c5'));
 }
 assert.ok(!sourceInspectionStatus('other-bridge','Jembatan','calibration').concerns.some(v=>v.startsWith('T13/R2 — ')));
});

test('butir penelaahan membawa identitas formulir dan jawaban serta terisolasi per paket dan tingkat',()=>{
 const memory=new Map<string,string>();Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(key:string)=>memory.get(key)??null,setItem:(key:string,value:string)=>memory.set(key,value)}});
 const document=sourceDocument('PCI','audit')!,answers=filledSourceFixture(document);
 const question=documentQuestions(document).find(item=>item.options.includes('Tidak'))!;answers[question.id]='Tidak';
 memory.set(sourceDocumentKey('trace::audit-1',document.id),JSON.stringify(answers));
 const result=sourceInspectionStatus('trace::audit-1','PCI','audit');
 assert.equal(result.documentId,document.id);assert.ok(result.concernItems.some(item=>item.questionId===question.id&&item.answer==='Tidak'));
 assert.equal(sourceInspectionStatus('trace::audit-2','PCI','audit').concernItems.length,0);
 assert.equal(sourceInspectionStatus('other::audit-1','PCI','audit').concernItems.length,0);
});

import {priorAuditFindings} from './sourceChecklistRepository';
import type {OperationalWorkflowState,CorrectionCase,DailySurveyRecord} from '../model';
test('audit brings forward recorded findings only from earlier stages and in-scope surveys',()=>{
 const c=(id:string,blockedStage:string,source=blockedStage,surveyType='IRI',status='Terbuka')=>({id,blockedStage,source,surveyType,status,road:'R1',linkedRecordId:'REC'} as CorrectionCase);
 const state={project:{id:'P',surveyTypes:['IRI'],routes:['R1']},dailyRecords:[{id:'REC',road:'R1',surveyType:'IRI'} as DailySurveyRecord],corrections:[c('cal','Kalibrasi'),c('closed','Verval 14 hari','Verval 14 hari','IRI','Ditutup'),c('a1','Audit tingkat 1'),c('a2','Audit tingkat 2'),c('reminder','Verval 14 hari','Notifikasi H+0'),c('out','Kalibrasi','Kalibrasi','PCI'),c('final','Penerimaan')]} as OperationalWorkflowState;
 assert.deepEqual(priorAuditFindings(state,1).map(x=>x.case.id),['cal','closed']);
 assert.deepEqual(priorAuditFindings(state,2).map(x=>x.case.id),['cal','closed','a1']);
 assert.deepEqual(priorAuditFindings(state,3).map(x=>x.case.id),['cal','closed','a1','a2']);
 assert.equal(priorAuditFindings(state,1)[0].record?.id,'REC');
 state.dailyRecords[0].road='R2';assert.equal(priorAuditFindings(state,1)[0].record,undefined);
});
