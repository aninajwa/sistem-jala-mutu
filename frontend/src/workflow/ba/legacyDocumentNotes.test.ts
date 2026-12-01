import { test } from 'node:test';
import assert from 'node:assert/strict';
import { legacyDocumentNoteKey, legacyDocumentNotes } from './legacyDocumentNotes';
import type { BaIdentity } from './documentIdentity';
const identity: BaIdentity = {packageId:'PK-TEST', kind:'audit', period:0, survey:'IRI', auditLevel:2};
test('old notes are exact to package, survey and audit level and read-only', () => {
  const key = legacyDocumentNoteKey(identity);
  assert.equal(key,'jala-ba-draft-v1:PK-TEST:audit:p0:IRI:audit-2');
  const input = new Map([[key!,JSON.stringify({nomor:'BA-OLD',catatan:'Catatan asli',kosong:' '})]]);
  const store = {getItem:(id:string)=>input.get(id) ?? null};
  assert.deepEqual(legacyDocumentNotes(identity,store),[{label:'Nomor BA',value:'BA-OLD'},{label:'Catatan tambahan',value:'Catatan asli'}]);
  assert.deepEqual(legacyDocumentNotes({...identity,auditLevel:3},store),[]);
  assert.deepEqual(legacyDocumentNotes({...identity,packageId:'PK-LAIN'},store),[]);
  assert.equal(input.size,1);
});
test('scoped activities and receipts do not borrow ambiguous legacy notes', () => {
  assert.equal(legacyDocumentNoteKey({...identity,kind:'bertahap',activityRef:'ACT-1'}),undefined);
  assert.equal(legacyDocumentNoteKey({...identity,kind:'penerimaan',acceptanceScope:'T1'}),undefined);
});
test('invalid or empty stored notes are not rendered', () => {
  for(const raw of ['{}','null','[]','invalid','{"catatan":42}']) assert.deepEqual(legacyDocumentNotes(identity,{getItem:()=>raw}),[]);
});
