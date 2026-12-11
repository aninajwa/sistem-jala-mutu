import test from 'node:test';import assert from 'node:assert/strict';
import {sourceDocument} from './sourceDocumentModel';
import {calibrationEvidenceTargets,calibrationEvidenceTarget} from './calibrationItemEvidence';
import {productionReferenceUploadAllowed} from './productionEvidencePolicy';
import {PRODUCTION_REFERENCE_CHECKS} from './surveyStandards';
import {personnelRequirement} from './personnelQualification';
test('P2 retains existing evidence identities but removes redundant upload controls',()=>{
 const d=sourceDocument('Jembatan','calibration')!;
 assert.equal(calibrationEvidenceTarget(d,6,7)?.uploadAllowed,false);
 assert.equal(calibrationEvidenceTarget(d,6,5)?.uploadAllowed,true);
 assert.equal(calibrationEvidenceTargets(d).filter(x=>x.table===13&&x.uploadAllowed).length,5);
 assert.equal(calibrationEvidenceTarget(d,6,7)?.id,`${d.id}:t6:r7`);
});
test('P2 reference checks keep evidence selective without changing checklist definitions',()=>{
 assert.equal(productionReferenceUploadAllowed('IRI',PRODUCTION_REFERENCE_CHECKS.IRI[0]),false);
 assert.equal(productionReferenceUploadAllowed('Jembatan',PRODUCTION_REFERENCE_CHECKS.Jembatan[0]),false);
 assert.equal(productionReferenceUploadAllowed('Jembatan',PRODUCTION_REFERENCE_CHECKS.Jembatan[1]),true);
 assert.equal(productionReferenceUploadAllowed('PCI','unrecognized'),false);
});
test('P2 KAK 2026 professional requirements distinguish roles and alternatives',()=>{
 assert.equal(personnelRequirement('IRI'),personnelRequirement('PCI'));
 assert.equal(personnelRequirement('Drainase').role,'Ahli Teknik Jalan');
 assert.match(personnelRequirement('Lereng').credential,/IAGI atau SKK/);
 assert.match(personnelRequirement('Jembatan').credential,/atau SKA/);
 assert.match(personnelRequirement('Lalu Lintas').education,/Transportasi/);
});

test('P2 IRI certificate uses one new upload location and preserves previous evidence identity',()=>{
 const doc=sourceDocument('IRI','calibration')!;const targets=calibrationEvidenceTargets(doc);
 assert.equal(targets.find(x=>x.table===2&&x.row===2)?.uploadAllowed,false);
 assert.equal(targets.find(x=>x.table===5&&x.row===5)?.uploadAllowed,true);
});
