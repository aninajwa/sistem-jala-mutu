import test from 'node:test';
import assert from 'node:assert/strict';
import {sourceQuestionConcern,sourceQuestionNeedsAttention} from './sourceConcernEvaluation';
import catalog from './sourceChecklistCatalog.json';
import type {SourceDocument} from './sourceDocumentModel';
import decisions from './testing/ea01DecisionFixtures.json';
import {documentQuestions,sourceDocument} from './sourceDocumentModel';
import {sourcePolicy} from './sourceFormValidation';
const groups=[
 {survey:"PCI",phase:"staged",level:1,pciManual:false,rows:Object.fromEntries([2,3].flatMap(t=>[2,3,4,5,6].map(r=>[`t${t}:r${r}:c6`,["Deviasi Minor","Deviasi Major"]])))},
 {survey:"Lendutan",phase:"consistency",level:1,rows:{"t15:r4:c4":["> 5%"]}},
 {survey:'Lalu Lintas',phase:'staged',level:1,rows:{'t6:r8:c3':['Ada']}},
 {survey:'Lalu Lintas',phase:'internal',level:1,rows:{'t8:r5:c3':['Ada'],'t9:r6:c3':[],'t9:r7:c3':[],'t9:r8:c3':[],'t12:r5:c3':['Ada'],'t12:r6:c3':['Ada'],'t14:r3:c3':['Ada']}},
 ...([2,3] as const).map(level=>({survey:'Lendutan',phase:'audit',level,rows:Object.fromEntries([2,3,4,5,6].map(row=>[`t${level===2?30:40}:r${row}:c3`,['Ada & Tidak Sesuai','Tidak Ada']]))}))
];
for(const group of groups){const doc=sourceDocument(group.survey,group.phase,group.pciManual??true,group.level)!;for(const [id,expected] of Object.entries(group.rows))test(`${doc.id} ${id} all source options`,()=>{
 const q=documentQuestions(doc).find(q=>q.id===id)!;assert.ok(q);const mapping=sourcePolicy(doc)?.concernValues?.[id];assert.deepEqual(mapping,expected);
 for(const option of q.options){assert.equal(sourceQuestionConcern(q,option,true,mapping),expected.includes(option));assert.equal(sourceQuestionConcern(q,option,false,mapping),false);}
 assert.equal(sourceQuestionConcern(q,'invalid',true,mapping),false);
});}
test('multiple selections use exact options and preserve explicit empty rule',()=>{
 const q={id:'sample',label:'Test',number:'',options:['Data Mentah','Data Terproses','Tidak Sesuai'],multiple:true,table:1,row:2};
 const value=JSON.stringify(['Data Mentah','Tidak Sesuai']);assert.equal(sourceQuestionConcern(q,value,true),true);assert.equal(sourceQuestionConcern(q,value,true,[]),false);assert.equal(sourceQuestionConcern(q,value,false),false);assert.equal(sourceQuestionConcern(q,'["invalid"]',true),false);
});

// Source anchors and options independently checked against the corresponding DOCX assets.
for(const row of decisions)test(`EA01 ${row.document}/${row.id}: ${row.kind}`,()=>{
 const doc=(catalog as SourceDocument[]).find(d=>d.id===row.document)!;assert.ok(doc);
 const question=documentQuestions(doc).find(q=>q.id===row.id)!;assert.ok(question);assert.deepEqual(question.options,row.options);
 const policy=sourcePolicy(doc);const concerns=policy?.concernValues?.[row.id],attention=policy?.attentionValues?.[row.id];
 assert.deepEqual(concerns,row.concern);assert.deepEqual(attention??[],row.attention);
 for(const option of row.options){
  const value=question.multiple?JSON.stringify([option]):option;
  assert.equal(sourceQuestionConcern(question,value,true,concerns),row.concern.includes(option));
  assert.equal(sourceQuestionNeedsAttention(question,value,true,concerns,attention),row.concern.includes(option)||row.attention.includes(option));
  assert.equal(sourceQuestionNeedsAttention(question,value,false,concerns,attention),false);
 }
 assert.equal(sourceQuestionNeedsAttention(question,'invalid',true,concerns,attention),false);
});
