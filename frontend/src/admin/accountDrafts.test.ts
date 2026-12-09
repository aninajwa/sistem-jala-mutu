import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAccountDraft, parseAccountDrafts, scopeForRole, validateAccountDraft, validateProposalReferences } from './accountDrafts';
const assignment = { role:'PIC Balai / Pengguna Jasa' as const, scopeType:'balai' as const, scopeRef:'BAL-VALIDASI' };
const base = { username:'contoh.admin',email:'contoh@example.org',organization:'Instansi Uji',assignments:[assignment] };
test('ERD username/email required, with case-insensitive duplicates',()=>{
 const saved=createAccountDraft(base,[],'d-1','2026-11-12T01:00:00Z');
 assert.equal(validateAccountDraft({...base,username:'CONTOH.ADMIN'},[saved])?.includes('Username'),true);
 assert.equal(validateAccountDraft({...base,username:'baru',email:'CONTOH@EXAMPLE.ORG'},[saved])?.includes('Email'),true);
 assert.ok(validateAccountDraft({...base,username:'x'},[]));
});
test('Balai and package assignments require scope; admin is not a reviewer',()=>{
 assert.ok(validateAccountDraft({...base,assignments:[{...assignment,scopeRef:''}]},[]));
 assert.ok(validateAccountDraft({...base,assignments:[{...assignment,role:'Admin'}]},[]));
 assert.deepEqual(scopeForRole.Admin,['sistem']);
 assert.equal(validateAccountDraft({...base,assignments:[{role:'Admin',scopeType:'sistem',scopeRef:''}]},[]),null);
});
test('many-to-many roles supported but identical assignments rejected',()=>{
 assert.equal(validateAccountDraft({...base,assignments:[assignment,{role:'Direktorat / Pusat',scopeType:'nasional',scopeRef:''}]},[]),null);
 assert.ok(validateAccountDraft({...base,assignments:[assignment,assignment]},[]));
});
test('no passwords, logins or approved access are created by session drafts',()=>{
 const record=createAccountDraft(base,[],'draft','now');
 assert.deepEqual(Object.keys(record).sort(),['assignments','createdAt','email','id','organization','username'].sort());
 assert.deepEqual(parseAccountDrafts('{broken'),[]);
});
test('invalid persisted records are discarded without destroying valid entries',()=>{
 const record=createAccountDraft(base,[],'draft','now');
 assert.deepEqual(parseAccountDrafts(JSON.stringify([{},record])).map(x=>x.id),['draft']);
});

test('optional personnel reference and assignments are checked against available data',()=>{
 const refs={balai:['BAL-VALIDASI'],paket:[],personnel:['PRS-1']};
 assert.equal(validateProposalReferences({...base,personnelRef:'PRS-1'},refs),null);
 assert.match(validateProposalReferences({...base,personnelRef:'missing'},refs)!,/Personel/);
 assert.match(validateProposalReferences(base,{...refs,balai:[]})!,/Balai/);
 assert.equal(parseAccountDrafts(JSON.stringify([createAccountDraft({...base,personnelRef:'PRS-1'},[],'x','now')]))[0].personnelRef,'PRS-1');
});
test('persisted draft cannot smuggle credentials or access state',()=>{
 const row=createAccountDraft(base,[],'x','now');
 const parsed=parseAccountDrafts(JSON.stringify([{...row,password:'secret',active:true,assignments:[{...assignment,approved:true}]}]))[0];
 assert.equal('password' in parsed,false); assert.equal('active' in parsed,false); assert.equal('approved' in parsed.assignments[0],false);
});

import {finalizeAssignments} from './accountDrafts';
test('save includes pending assignment, preserves saved edit and rejects incomplete pending selection',()=>{
 assert.deepEqual(finalizeAssignments([],assignment,true),[assignment]);
 assert.deepEqual(finalizeAssignments([assignment],{...assignment,scopeRef:''},false),[assignment]);
 assert.throws(()=>finalizeAssignments([assignment],{...assignment,scopeRef:''},true));
 assert.deepEqual(finalizeAssignments([assignment],assignment,true),[assignment]);
});
