import test from 'node:test';
import assert from 'node:assert/strict';
const base = {
  id:'1',status:'Terbuka',source:'Temuan Verval Bertahap',blockedStage:'Verval Bertahap',
  road:'R-01',surveyType:'IRI',cyclePeriod:1,stationing:'STA 1+000',
  originReference:'BA-1',rejectionReason:'Tidak sesuai',linkedRecordId:'REK-01',
};
import {possibleCorrectionDuplicates as possible} from './correctionDuplicate.ts';
const warnings = (override, prior={}) => possible({...base,id:'NEW',...override},[{...base,...prior}]).length;
test('advisory catches changed wording and empty references',()=>{assert.equal(warnings({rejectionReason:'Redaksi baru'}),1);assert.equal(warnings({originReference:'',rejectionReason:''}),1);});
test('advisory survives relink with same origin reference',()=>assert.equal(warnings({linkedRecordId:'OTHER'}),1));
test('advisory separates periods and closed cases',()=>{assert.equal(warnings({cyclePeriod:2}),0);assert.equal(warnings({}, {status:'Ditutup'}),0);});
test('calibration advisory survives review revision',()=>assert.equal(warnings({calibrationFinding:{subject:'Alat',reviewedAt:'baru'}},{calibrationFinding:{subject:'Alat',reviewedAt:'lama'}}),1));

test('advisory catches changed locator and relink at same station',()=>assert.equal(warnings({originReference:'NEW',linkedRecordId:'NEW',rejectionReason:'baru'}),1));

test('identical item wording on the same activity still only produces an advisory', () => {
 const finding = {stagedActivityFinding:{activityRef:'ACT',evidenceRevision:1}, rejectionReason:'Butir D.10 tidak sesuai'};
 assert.equal(warnings(finding, finding), 1);
});
test('separate PCI methods and roads are outside the advisory scope', () => {
 assert.equal(warnings({surveyType:'PCI',originPciMethod:'Manual'}, {surveyType:'PCI',originPciMethod:'AI'}), 0);
 assert.equal(warnings({road:'R-02'}), 0);
});
