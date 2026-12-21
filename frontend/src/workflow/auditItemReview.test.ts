import test from 'node:test';
import assert from 'node:assert/strict';
import catalog from './sourceChecklistCatalog.json';
import {documentQuestions,sourceDocument,type SourceDocument} from './sourceDocumentModel';
import {auditNoteKey,auditEvidenceTarget,missingAuditNotes} from './auditItemReview';
test('audit notes are required for applicable problem answers, not inactive questions or whitespace',()=>{
 const d=sourceDocument('PCI','audit')!, q=documentQuestions(d).find(q=>q.options.includes('Tidak')&& !/^t11:r[2-7]:c4$/.test(q.id))!, a={[q.id]:'Tidak'};
 assert.equal(missingAuditNotes(d,a,new Set([q.id])).length,1);
 assert.equal(missingAuditNotes(d,a,new Set()).length,0);
 a[auditNoteKey(d,q)]='  ';assert.equal(missingAuditNotes(d,a,new Set([q.id])).length,1);
 a[auditNoteKey(d,q)]='Diperiksa';assert.equal(missingAuditNotes(d,a,new Set([q.id])).length,0);
});
test('audit note identities unique within each source; selective evidence exists for every audit source',()=>{
 for(const d of (catalog as SourceDocument[]).filter(d=>d.phase==='audit')){
  const qs=documentQuestions(d),keys=qs.map(q=>auditNoteKey(d,q));assert.equal(new Set(keys).size,keys.length,d.id);
  const targets=qs.map(q=>auditEvidenceTarget(d,q)).filter(Boolean);assert.ok(targets.length>0,d.id);assert.ok(targets.length<qs.length,d.id);
  assert.equal(new Set(targets.map(t=>t!.id)).size,targets.length,d.id);
 }
});
test('Lendutan audit evidence stays scoped to actual level-specific source',()=>{
 const ids=[1,2,3].map(l=>{const d=sourceDocument('Lendutan','audit',true,l)!;return documentQuestions(d).flatMap(q=>auditEvidenceTarget(d,q)?.id??[]);});
 assert.equal(ids.length,3);assert.ok(ids.every(x=>x.length>0));assert.equal(new Set(ids.flat()).size,ids.flat().length);
});
test('not an audit phase: no additional notes or upload policy',()=>{
 const d=sourceDocument('IRI','calibration')!,q=documentQuestions(d)[0];assert.equal(auditEvidenceTarget(d,q),undefined);assert.deepEqual(missingAuditNotes(d,{},new Set([q.id])),[]);
});
