import assert from 'node:assert/strict';
import test from 'node:test';
import {dailySessionEvidenceScope,dailyEvidenceTargets,dailyCheckNote,dailyNoteKey,readBridgeElements,unconfirmedDailyChecks,resetDailyObservations} from './p3DailyEvidence';
import {sourceDocument,documentQuestions} from './sourceDocumentModel';
import {periodicEvidenceTarget} from './p3PeriodicEvidence';
test('P3 evidence stays isolated by package, persisted session and element',()=>{
 assert.notEqual(dailySessionEvidenceScope('14','SESI-1'),dailySessionEvidenceScope('14','SESI-2'));
 assert.notEqual(dailySessionEvidenceScope('14','SESI-1'),dailySessionEvidenceScope('15','SESI-1'));
 assert.throws(()=>dailySessionEvidenceScope('14','a:b'));
 const row={id:'e-1',element:'Gelagar',damage:'Retak',location:'Bentang A',quantity:'1 m',total:'10 m',note:''};
 const technicalData={p3BridgeElements:JSON.stringify([row])};
 assert.deepEqual(readBridgeElements(technicalData),[row]);
 assert.deepEqual(dailyEvidenceTargets({surveyType:'Jembatan',technicalData}).map(t=>t.id),['activity','element-e-1']);
 assert.deepEqual(dailyEvidenceTargets({surveyType:'IRI',technicalData}).map(t=>t.id),['activity']);
 assert.deepEqual(readBridgeElements({p3BridgeElements:'malformed'}),[]);
});
test('P3 observations are not preconfirmed; notes remain independent of flags',()=>{
 assert.deepEqual(unconfirmedDailyChecks,{surfaceDry:false,glareFree:false,speedAndLaneCompliant:false});
 const key=dailyNoteKey('Baterai');const technicalData={[key]:'Cadangan tersedia',assetId:'A',p3BridgeElements:'[]'};
 assert.equal(dailyCheckNote({technicalData},'Baterai'),'Cadangan tersedia');
 assert.equal(dailyCheckNote({technicalData},'Penyimpanan'),'');
 assert.deepEqual(resetDailyObservations(technicalData),{assetId:'A'});
});
test('P3 periodic evidence only on selected catalog questions, not quality-only checks',()=>{
 const d=sourceDocument('Jembatan','internal')!;
 const available=documentQuestions(d).find(q=>q.table===4&&q.row===2)!;
 assert.match(available.label,/Foto papan nama/);
 assert.ok(periodicEvidenceTarget(d,4,2,available.label));
 const quality=documentQuestions(d).find(q=>q.table===4&&q.row===13)!;
 assert.match(quality.label,/Resolusi/);
 assert.equal(periodicEvidenceTarget(d,4,13,quality.label),undefined);
 const calibration=sourceDocument('Jembatan','calibration')!;
 assert.equal(periodicEvidenceTarget(calibration,4,2,'Foto'),undefined);
});

import {dailyCheckEvidence,dailyResultEvidence} from './p3DailyEvidence';
import {dailyChecks} from './surveyStandards';
import {lendutanPeriodEvidenceTarget} from './p3PeriodicEvidence';
import type {SurveyType} from './model';
test('P3 every survey has contextual evidence and no upload for battery/storage',()=>{
 const types:SurveyType[]=['IRI','PCI','Lendutan','Jembatan','Lereng','Drainase','Lalu Lintas','RNI'];
 const ids=types.map(surveyType=>{const record={surveyType,technicalData:{iriClass:'Kelas 1',pciMethod:'Manual',inspection:'Detail'}};assert.ok(dailyResultEvidence(record));assert.equal(dailyCheckEvidence(record,'Baterai'),undefined);assert.equal(dailyCheckEvidence(record,'Penyimpanan'),undefined);assert.ok(dailyChecks(record).some(label=>dailyCheckEvidence(record,label)));return dailyResultEvidence(record)!.id;});assert.equal(new Set(ids).size,8);
 assert.equal(dailyCheckEvidence({surveyType:'PCI',technicalData:{pciMethod:'Manual'}},'Citra tajam, cakupan dan pencahayaan sesuai'),undefined);
 assert.ok(dailyCheckEvidence({surveyType:'PCI',technicalData:{pciMethod:'AI'}},'Citra tajam, cakupan dan pencahayaan sesuai'));
 assert.equal(dailyCheckEvidence({surveyType:'IRI',technicalData:{iriClass:'Kelas 3'}},'Bounce test'),undefined);
});
test('P3 Lendutan evidence is selective and phase-specific',()=>{assert.ok(lendutanPeriodEvidenceTarget('periodic14','sampleReference'));assert.equal(lendutanPeriodEvidenceTarget('internal','sampleReference'),undefined);assert.equal(lendutanPeriodEvidenceTarget('periodic14','Kesimpulan'),undefined);assert.ok(lendutanPeriodEvidenceTarget('internal','Tindakan perbaikan'));});

test('P3 newly mapped periodic rows correspond to original catalog questions',()=>{
 const cases:Array<[SurveyType,'consistency'|'internal'|'periodic14',boolean,number,number]>=[['Lalu Lintas','consistency',true,10,2],['Drainase','consistency',true,7,10],['IRI','periodic14',true,6,2],['Lereng','consistency',true,12,5],['Jembatan','consistency',true,8,5],['PCI','periodic14',false,5,5],['PCI','internal',false,11,5],['Lendutan','consistency',true,17,7],['PCI','periodic14',true,3,9]];
 for(const [survey,phase,manual,t,r]of cases){const doc=sourceDocument(survey,phase,manual)!;assert.ok(doc);const q=documentQuestions(doc).find(q=>q.table===t&&q.row===r);assert.ok(q,`${survey} ${phase} ${t}:${r}`);assert.ok(periodicEvidenceTarget(doc,t,r,q.label));}
});
