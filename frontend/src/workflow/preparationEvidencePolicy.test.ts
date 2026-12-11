import test from 'node:test';import assert from 'node:assert/strict';
import {preparationSupportingTargets} from './preparationEvidencePolicy';
import {PREPARATION_COORDINATION,PREPARATION_DOCUMENTS,PREPARATION_FIELD_PLAN,PREPARATION_SOURCE_REVIEWS} from './model';
test('P2 preparation evidence is selective and retains four server groups',()=>{
 for(const item of PREPARATION_COORDINATION)assert.deepEqual(preparationSupportingTargets('coordination',item),[]);
 assert.equal(PREPARATION_FIELD_PLAN.filter(x=>preparationSupportingTargets('fieldPlan',x).length).length,1);
 assert.equal(PREPARATION_SOURCE_REVIEWS.filter(x=>preparationSupportingTargets('sourceReviews',x).length).length,4);
 assert.deepEqual(preparationSupportingTargets('documents',PREPARATION_DOCUMENTS[0]),[]);
 assert.deepEqual(preparationSupportingTargets('documents',PREPARATION_DOCUMENTS[1]),[]);
});
test('P2 RMPK remains distinct from Program Mutu; RKK and RMLLP have separate evidence IDs',()=>{
 const a=preparationSupportingTargets('documents',PREPARATION_DOCUMENTS[8]);
 assert.equal(a[0].id,'RMPK');assert.match(a[0].label,/RMPK/);
 assert.equal(preparationSupportingTargets('documents',PREPARATION_DOCUMENTS[9])[0].id,'DOK-10');
 assert.equal(preparationSupportingTargets('documents',PREPARATION_DOCUMENTS[10])[0].id,'DOK-11');
 assert.deepEqual(preparationSupportingTargets('documents','unknown'),[]);
});
