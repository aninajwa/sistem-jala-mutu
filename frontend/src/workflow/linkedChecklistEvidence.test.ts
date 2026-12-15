import test from 'node:test';
import assert from 'node:assert/strict';
import {linkedChecklistEvidence,previewKind} from './repository/linkedChecklistEvidence';
const scope='12::audit-2:form-x',item='x:q1',key=scope+':documents:a',file='12:stage4:documents:z';
const meta={name:'bukti.pdf',size:1,mimeType:'application/pdf',updatedAt:'',digest:'a'};
const link={category:'Bukti',status:'Tersedia',items:[item],fileKey:file};
test('explicit reused document appears beside its exact question without duplicate files',()=>assert.deepEqual(linkedChecklistEvidence(scope,item,{[key]:link,[scope+':documents:b']:link},{[file]:meta}),[{key:file,name:meta.name}]));
test('detached, missing, unrelated and cross-package links do not appear',()=>{assert.deepEqual(linkedChecklistEvidence(scope,item,{[key]:{...link,detached:true}},{[file]:meta}),[]);assert.deepEqual(linkedChecklistEvidence(scope,item,{[key]:link},{}),[]);assert.deepEqual(linkedChecklistEvidence(scope,'x:q2',{[key]:link},{[file]:meta}),[]);assert.deepEqual(linkedChecklistEvidence(scope,item,{[key]:{...link,fileKey:'13:other'}},{'13:other':meta}),[]);assert.deepEqual(linkedChecklistEvidence(scope,item,{'12::audit-1:form-x:documents:a':link},{[file]:meta}),[]);});
test('only PDF/JPG/PNG allowed in inline preview; other types require download',()=>{for(const type of ['text/html','image/svg+xml','application/octet-stream',''])assert.equal(previewKind(type),null);assert.equal(previewKind('application/pdf'),'pdf');assert.equal(previewKind('image/jpeg'),'image');assert.equal(previewKind('image/png'),'image');});
