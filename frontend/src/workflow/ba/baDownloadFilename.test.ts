import test from 'node:test';
import assert from 'node:assert/strict';
import {baDownloadFilename,type BaIdentity} from './documentIdentity';
const id:BaIdentity={packageId:'pkg:1',kind:'penerimaan',period:0,survey:'IRI',auditLevel:1};
test('receipt downloads distinguish legacy, terms and final',()=>{const names=[id,...(['T1','T2','T3','T4','final'] as const).map(acceptanceScope=>({...id,acceptanceScope}))].map(x=>baDownloadFilename(x,1));assert.equal(new Set(names).size,6);assert.ok(names.every(n=>n.endsWith('-DRAFT.docx')));});
test('activity, audit level and version distinguish downloads',()=>{const activity={...id,kind:'bertahap' as const};assert.notEqual(baDownloadFilename({...activity,activityRef:'a'},1),baDownloadFilename({...activity,activityRef:'b'},1));assert.notEqual(baDownloadFilename({...id,kind:'audit',auditLevel:2},1),baDownloadFilename({...id,kind:'audit',auditLevel:3},1));assert.notEqual(baDownloadFilename(id,1),baDownloadFilename(id,2));});
test('file names replace unsafe Windows characters',()=>assert.ok(!/[<>:"/\\|?*]/.test(baDownloadFilename(id,1))));
