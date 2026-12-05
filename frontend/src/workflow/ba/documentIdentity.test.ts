import test from 'node:test';
import assert from 'node:assert/strict';
import {baKey,parseBaKey,documentIdentityKey,baAttachmentScope,parseBaAttachmentScope,type BaIdentity} from './documentIdentity';
import {documentIdentityErrors} from './documentContext09';
import {acceptanceScopeErrors} from './acceptanceDocumentScope';
import {createDemoWorkflow} from '../demoScenario';
const legacy:BaIdentity={packageId:'pkg:1',kind:'penerimaan',period:0,survey:'IRI',auditLevel:1};
test('legacy storage and notification keys remain byte-for-byte compatible',()=>{assert.equal(baKey(legacy),'jala-ba-source-v1:pkg:1:penerimaan:0:IRI:1');assert.equal(documentIdentityKey(legacy),JSON.stringify(legacy));assert.deepEqual(parseBaKey(baKey(legacy)),legacy);});
test('partial and final acceptance identities and attachment keys are distinct',()=>{const ids=[legacy,...(['T1','T2','T3','T4','final'] as const).map(acceptanceScope=>({...legacy,acceptanceScope}))];for(const key of [baKey,documentIdentityKey,baAttachmentScope])assert.equal(new Set(ids.map(key)).size,6);for(const id of ids)assert.deepEqual(parseBaKey(baKey(id)),id);});
test('invalid scoped key cannot masquerade as another kind or period',()=>{assert.equal(parseBaKey(baKey({...legacy,kind:'audit',acceptanceScope:'T1'})),undefined);assert.equal(parseBaKey(baKey({...legacy,period:1,acceptanceScope:'T1'})),undefined);});
test('scoped creation is blocked until accepted-volume source mapping is ready',()=>{const s=createDemoWorkflow('complete');const id={...legacy,packageId:s.project.id,survey:s.project.surveyTypes[0]};assert.deepEqual(documentIdentityErrors(s,id),[]);assert.match(documentIdentityErrors(s,{...id,acceptanceScope:'T1'}).join(' '),/belum tersedia/);});
test('partial readiness uses recorded receipt, not final acceptance and does not mutate state',()=>{const s=createDemoWorkflow('complete');s.acceptance.finalAcceptance=false;s.acceptance.partialReceipts=[];const before=JSON.stringify(s);assert.match(acceptanceScopeErrors(s,'T1').join(' '),/Referensi penerimaan parsial/);assert.equal(JSON.stringify(s),before);s.acceptance.partialReceipts=['BA penerimaan T1'];assert.ok(!acceptanceScopeErrors(s,'T1').some(e=>e.includes('Referensi penerimaan parsial')));assert.ok(acceptanceScopeErrors(s,'T2').some(e=>e.includes('Referensi penerimaan parsial')));assert.ok(acceptanceScopeErrors(s,'final').length);});
import {documentRepository} from './documentRepository';
import {listPackageDocuments} from '../documents/documentCatalog';
test('legacy and scoped drafts read independently without migration or overwrite',()=>{
 const memory=new Map<string,string>();Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{get length(){return memory.size;},key:(i:number)=>[...memory.keys()][i]??null,getItem:(k:string)=>memory.get(k)??null,setItem:(k:string,v:string)=>memory.set(k,v),removeItem:(k:string)=>memory.delete(k)}});
 const state=createDemoWorkflow('complete');state.project.id=legacy.packageId;const first={...legacy,acceptanceScope:'T1' as const};const second={...legacy,acceptanceScope:'T2' as const};
 documentRepository.saveDraft(legacy,{note:'legacy'});const old=memory.get(baKey(legacy));documentRepository.saveDraft(first,{note:'first'});documentRepository.saveDraft(second,{note:'second'});assert.equal(memory.get(baKey(legacy)),old);assert.equal(documentRepository.read(first).draft.note,'first');assert.equal(documentRepository.read(second).draft.note,'second');assert.equal(listPackageDocuments(state).filter(r=>r.identity.kind==='penerimaan').length,3);
});

test('staged activity keys separate activities from revisions and preserve archive identity',()=>{
 const old:BaIdentity={...legacy,kind:'bertahap'};
 const ids=[old,{...old,activityRef:'review_01'},{...old,activityRef:'review_02'}];
 for(const key of [baKey,documentIdentityKey,baAttachmentScope])assert.equal(new Set(ids.map(key)).size,3);
 for(const id of ids){assert.deepEqual(parseBaKey(baKey(id)),id);assert.deepEqual(parseBaAttachmentScope(id.packageId,baAttachmentScope(id)+':documents:file'),id);}
 for(const acceptanceScope of ['T1','T2','T3','T4','final'] as const){const id={...legacy,acceptanceScope};assert.deepEqual(parseBaAttachmentScope(id.packageId,baAttachmentScope(id)+':documents:file'),id);}
});
test('unbound staged activity fails closed rather than reading current Stage 4 as history',()=>{
 const s=createDemoWorkflow('complete');const id:BaIdentity={...legacy,packageId:s.project.id,survey:s.project.surveyTypes[0],kind:'bertahap'};
 assert.deepEqual(documentIdentityErrors(s,id),[]);
 assert.match(documentIdentityErrors(s,{...id,activityRef:'review_01'}).join(' '),/belum tersedia/);
 for(const bad of [{...id,activityRef:'bad:ref'},{...id,period:1,activityRef:'review_01'},{...id,kind:'audit' as const,activityRef:'review_01'}]){assert.equal(parseBaKey(baKey(bad)),undefined);assert.match(documentIdentityErrors(s,bad).join(' '),/tidak valid/);}
});

test('preliminary acceptance is permitted only as a preparation document, not a production survey or receipt term',()=>{
 const state=createDemoWorkflow('complete');const id:BaIdentity={...legacy,packageId:state.project.id,survey:'Survei Pendahuluan'};
 assert.deepEqual(documentIdentityErrors(state,id),[]);
 assert.ok(documentIdentityErrors(state,{...id,kind:'audit'}).length);
 assert.ok(documentIdentityErrors(state,{...id,acceptanceScope:'T1'}).length);
});
