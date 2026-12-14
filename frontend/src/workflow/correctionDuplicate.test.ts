import test from 'node:test';
import assert from 'node:assert/strict';
import {possibleCorrectionDuplicates} from './correctionDuplicate';
import type {CorrectionCase} from './model';
const c = {id:'A',status:'Terbuka',source:'Verval 14 hari',blockedStage:'Verval',road:'R1',surveyType:'IRI',cyclePeriod:1,linkedRecordId:'REC', originReference:'Ref butir C12', rejectionReason:'Butir C12 tidak sesuai'} as CorrectionCase;
test('identical free text and record produce a warning within the same active scope', () => {
 const candidate = {...c, id:'B'};
 assert.deepEqual(possibleCorrectionDuplicates(c, [c, candidate]), [candidate]);
 for (const change of [{cyclePeriod:2}, {road:'R2'}, {surveyType:'PCI' as const}, {status:'Ditutup' as const}]) {
   assert.deepEqual(possibleCorrectionDuplicates(c, [{...candidate, ...change}]), []);
 }
});
test('reference wording only affects the advisory comparison', () => {
 const a = {...c, linkedRecordId:undefined, originReference:' Form A '};
 assert.equal(possibleCorrectionDuplicates(a, [{...a, id:'B', originReference:'form a'}]).length, 1);
 assert.equal(possibleCorrectionDuplicates(a, [{...a, id:'B', originReference:'form b'}]).length, 0);
});
