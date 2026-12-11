import test from 'node:test';
import assert from 'node:assert/strict';
import {noteAuthoringPolicy,type NoteContext} from './comments/noteAuthoringPolicy';
import {periodicGeneralUploadCategories} from './p3PeriodicEvidence';
import {sourceDocument} from './sourceDocumentModel';
test('P3 note contexts retain separate author and recipient roles',()=>{
 const base={eligible:true,recipientEligible:true,hasResult:true,hasDailyRecord:true};
 for(const context of ['stage0','stage1','stage3a','stage3b','stage4','audit2'] as NoteContext[]){
  assert.equal(noteAuthoringPolicy({...base,context,role:'Direktorat / Pusat'}).canWrite,true);
  assert.equal(noteAuthoringPolicy({...base,context,role:'PIC Balai / Pengguna Jasa'}).canWrite,false);
  assert.equal(noteAuthoringPolicy({...base,context,role:'Admin'}).canWrite,false);
 }
 assert.equal(noteAuthoringPolicy({...base,context:'stage3a-field',role:'PIC Balai / Pengguna Jasa'}).canWrite,true);
 assert.equal(noteAuthoringPolicy({...base,context:'stage3a-field',role:'PIC Balai / Pengguna Jasa',hasResult:false,hasDailyRecord:false}).canWrite,false);
 assert.equal(noteAuthoringPolicy({...base,context:'stage3a-field',role:'Direktorat / Pusat'}).canWrite,false);
});
test('P3 bridge documentation uses mapped photo items without duplicate new upload categories',()=>{
 const doc=sourceDocument('Jembatan','internal')!;
 const categories=['Dokumentasi foto jembatan','Foto-foto kerusakan utama','Sketsa lokasi kerusakan','Hasil validasi data di sistem INVI-J'];
 assert.deepEqual(periodicGeneralUploadCategories(doc,categories,[]),['Sketsa lokasi kerusakan','Hasil validasi data di sistem INVI-J']);
 assert.equal(categories.length,4);
 const other=sourceDocument('Jembatan','consistency')!;
 assert.deepEqual(periodicGeneralUploadCategories(other,categories,[]),categories);
});
