import test from 'node:test';import assert from 'node:assert/strict';
import {workflowTrail,proposalSnapshot,trailDisplayFields} from './adminTrail';import type {OperationalWorkflowState} from '../workflow/model';
test('journal projects actual package events and never invents server login or result',()=>{
 const p={project:{id:'P1',packageName:'Paket A'},events:[{id:'E1',date:'2026-11-30',actor:'PIC Balai / Pengguna Jasa',action:'Review',object:'BA',oldValue:'Draft',newValue:'Diajukan'}]} as OperationalWorkflowState;
 const rows=workflowTrail({P1:p});assert.equal(rows.length,1);assert.equal(rows[0].hasil,'Tercatat');assert.equal(rows[0].oldValue,'Draft');assert.equal(rows[0].newValue,'Diajukan');assert.equal(workflowTrail({}).length,0);
});
test('proposal snapshots redact credentials and email',()=>{const d={id:'d',createdAt:'now',username:'uji',organization:'Uji',email:'secret@example.invalid',assignments:[],password:'secret'};const x=proposalSnapshot(d)!;assert.ok(x.includes('uji'));assert.ok(!x.includes('secret'));assert.equal(proposalSnapshot(undefined),undefined);});

test('snapshot presentation labels fields, resolves references, retains plain text and missing states',()=>{
 const raw=JSON.stringify({username:'ketua.uji',organization:'PT Uji',assignments:[{role:'Penyedia',scopeType:'paket',scopeRef:'P1'}]});
 const rows=trailDisplayFields(raw,(k,v)=>k==='scopeRef'?'Paket Uji':v);
 assert.deepEqual(rows[0],{label:'Username',value:'ketua.uji'});
 assert.ok(rows.some(x=>x.value==='Paket Uji'&&x.label.includes('Penugasan')));
 assert.deepEqual(trailDisplayFields('Draft'),[{label:'',value:'Draft'}]);
 assert.equal(trailDisplayFields(undefined)[0].value,'Tidak tercatat');
 assert.equal(trailDisplayFields('{"password":"secret","username":"uji"}').length,1);
 assert.equal(trailDisplayFields('false')[0].value,'Tidak');
});
