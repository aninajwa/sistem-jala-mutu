import test from 'node:test';
import assert from 'node:assert/strict';
import {createDemoWorkflow} from '../demoScenario';
import {canAutofillLiveSource,scopedSourceRecords} from './scopedSource';
import type {BaIdentity} from './documentIdentity';
const state=createDemoWorkflow('complete');
const record=state.dailyRecords.find(r=>r.state==='Tercatat')!;
const id:BaIdentity={packageId:state.project.id,kind:'penerimaan',period:0,survey:record.surveyType,auditLevel:1,acceptanceScope:'T2'};
test('explicit source selection returns only the named recorded survey records without changing state',()=>{const before=JSON.stringify(state);const result=scopedSourceRecords(state,id,{reference:'BA T2',recordIds:[record.id]});assert.deepEqual(result.errors,[]);assert.deepEqual(result.records,[record]);assert.equal(JSON.stringify(state),before);});
test('missing, duplicated, foreign or held records never produce partial selection',()=>{for(const recordIds of [[],[record.id,record.id],['missing'],[record.id,'missing']])assert.deepEqual(scopedSourceRecords(state,id,{reference:'BA T2',recordIds}).records,[]);assert.ok(scopedSourceRecords(state,{...id,packageId:'other'},{reference:'BA T2',recordIds:[record.id]}).errors.length);assert.ok(scopedSourceRecords(state,id,{reference:' ',recordIds:[record.id]}).errors.length);const held=structuredClone(state);held.dailyRecords.find(r=>r.id===record.id)!.state='Ditahan';assert.ok(scopedSourceRecords(held,id,{reference:'BA T2',recordIds:[record.id]}).errors.length);});
test('scoped archive cannot borrow whole-package autofill, legacy document remains unchanged',()=>{assert.equal(canAutofillLiveSource(id),false);assert.equal(canAutofillLiveSource({...id,acceptanceScope:undefined,kind:'bertahap',activityRef:'review_1'}),false);assert.equal(canAutofillLiveSource({...id,acceptanceScope:undefined}),true);});

import {captureScopedEvidence} from './scopedSource';
const reviewer={id:'balai-test',role:'PIC Balai / Pengguna Jasa' as const,packageIds:[id.packageId],balaiIds:[],source:'local-test' as const};
const reviewState={...state,role:reviewer.role};
const selection={reference:'BA T2',recordIds:[record.id]};
test('captured evidence is independent of later source edits and never changes workflow decisions',()=>{const s=structuredClone(reviewState);const before=JSON.stringify(s);const evidence=captureScopedEvidence(s,id,selection,reviewer,'2026-11-30T12:00:00Z');assert.equal(JSON.stringify(s),before);s.dailyRecords.find(r=>r.id===record.id)!.state='Ditahan';assert.equal(evidence.records[0].state,'Tercatat');assert.equal(evidence.actorId,reviewer.id);});
test('capture rejects wrong role, package, missing scope and invalid timestamp',()=>{for(const p of [{...reviewer,packageIds:[]},{...reviewer,role:'Admin' as const}])assert.throws(()=>captureScopedEvidence(reviewState,id,selection,p,'2026-11-30'));assert.throws(()=>captureScopedEvidence(reviewState,{...id,acceptanceScope:undefined},selection,reviewer,'2026-11-30'));assert.throws(()=>captureScopedEvidence(reviewState,id,selection,reviewer,'invalid'));});

test('BA cannot select an out-of-contract road even when the record ID and survey match',()=>{const foreign=structuredClone(state);foreign.dailyRecords.find(r=>r.id===record.id)!.road='OUTSIDE-CONTRACT';assert.ok(scopedSourceRecords(foreign,id,selection).errors.length);assert.deepEqual(scopedSourceRecords(foreign,id,selection).records,[]);});
