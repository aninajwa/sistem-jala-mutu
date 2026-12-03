import test from 'node:test';import assert from 'node:assert/strict';
import {validateAssignmentConsistency} from './assignmentConsistency';
import type {AccountDraftInput} from './accountDrafts';
const refs={packages:[{id:'P1',contractor:'PT Uji',balai:'Balai Uji'}],balais:[{id:'B1',name:'Balai Uji'}],personnel:[{id:'X',organization:'PT Uji'}]};
const input:AccountDraftInput={username:'uji',email:'uji@example.invalid',organization:'PT Uji',assignments:[{role:'Penyedia Jasa / Ketua Tim',scopeType:'paket',scopeRef:'P1'}],personnelRef:'X'};
test('provider package and personnel organization must match known references',()=>{assert.equal(validateAssignmentConsistency(input,refs),null);assert.match(validateAssignmentConsistency({...input,organization:'PT Lain'},refs)!,/personel/);assert.match(validateAssignmentConsistency({...input,personnelRef:undefined,organization:'PT Lain'},refs)!,/paket/);});
test('Balai scope and package scope match organization',()=>{const b:AccountDraftInput={...input,personnelRef:undefined,organization:'Balai Uji',assignments:[{role:'PIC Balai / Pengguna Jasa',scopeType:'balai',scopeRef:'B1'},{role:'PIC Balai / Pengguna Jasa',scopeType:'paket',scopeRef:'P1'}]};assert.equal(validateAssignmentConsistency(b,refs),null);assert.match(validateAssignmentConsistency({...b,organization:'Balai Lain'},refs)!,/Balai/);});
