import {filledSourceFixture} from '../testing/sourceFixture';
import test from 'node:test';import assert from 'node:assert/strict';
import {sourceInspectionStatus} from './sourceChecklistRepository';import {sourceDocument,documentQuestions,sourceDocumentKey} from '../sourceDocumentModel';
test('switching survey forms preserves package/template drafts without copying answers across surveys',()=>{
 const memory=new Map<string,string>(),iri=sourceDocument('IRI','calibration')!,pci=sourceDocument('PCI','calibration')!;
 const iriKey=sourceDocumentKey('package-8',iri.id),pciKey=sourceDocumentKey('package-8',pci.id);
 assert.notEqual(iriKey,pciKey);assert.match(iriKey,/^jala-source-exact-v1:package-8:/);assert.match(pciKey,/^jala-source-exact-v1:package-8:/);
 memory.set(iriKey,JSON.stringify({iriAnswer:'draft'}));
 assert.equal(memory.get(pciKey),undefined,'switching to PCI starts with its own draft namespace');
 memory.set(pciKey,JSON.stringify({pciAnswer:'other draft'}));
 assert.deepEqual(JSON.parse(memory.get(iriKey)!),{iriAnswer:'draft'},'switching back restores the IRI draft');
 assert.deepEqual(JSON.parse(memory.get(pciKey)!),{pciAnswer:'other draft'},'PCI stays isolated from IRI answers');
});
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
