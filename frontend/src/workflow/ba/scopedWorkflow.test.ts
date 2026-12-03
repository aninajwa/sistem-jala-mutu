import test from 'node:test';
import assert from 'node:assert/strict';
import {createDemoWorkflow} from '../demoScenario';
import {scopedVolumeRules,scopedReceiptFieldErrors,scopedVolumeErrors} from './scopedVolume';
import {BA_TEMPLATES,fieldsFor} from './baTemplateModel';
import {appendScopedEvidence,type ScopedEvidence} from './scopedEvidence';
import {documentActionErrors,documentFingerprint} from './documentWorkflow';
import type {BaVersion} from './documentRepository';
import type {SurveyType} from '../model';
const state={...createDemoWorkflow('complete'),role:'PIC Balai / Pengguna Jasa' as const};
const record=state.dailyRecords.find(r=>r.state==='Tercatat')!;
for(const [survey,rule] of Object.entries(scopedVolumeRules))test(`scoped receipt ${survey}: reconcile actual template rows, reject mismatches`,()=>{
 const evidence:ScopedEvidence={identity:{packageId:state.project.id,kind:'penerimaan',period:0,survey,auditLevel:1,acceptanceScope:'T2'},reference:'test',recordIds:[record.id],volume:'1',unit:rule.unit,note:'Bukti uji',records:[{...record,surveyType:survey as SurveyType}],recordedAt:'2026-11-30T12:00:00Z',actor:state.role,...(survey==='Jembatan'?{bridgeLength:'12.5'}:{})};
 const template=BA_TEMPLATES.find(t=>t.id==='penerimaan')!,fields=fieldsFor(template,survey as SurveyType);const main=fields.find(f=>f.section==='Rincian data'&&f.label===rule.label&&f.tableRow===1)!;
 const row=fields.filter(f=>f.target?.table===main.target?.table&&f.target?.row===1);const values:Record<string,string>={};
 for(const f of row){if(f.label===rule.label)values[f.id]=survey==='Lalu Lintas'?'STA 1':'1';if(f.label==='Nama Ruas')values[f.id]=record.road;if(f.label==='Tanggal Survei')values[f.id]=record.date;if(f.label==='Total Panjang (m)')values[f.id]='12,5';}
 values[fields.find(f=>f.label==='Keputusan penerimaan')!.id]='DITERIMA';assert.deepEqual(scopedReceiptFieldErrors(evidence,values),[]);assert.ok(scopedVolumeErrors({...evidence,unit:'wrong'}).length);assert.ok(scopedReceiptFieldErrors({...evidence,volume:'2'},values).length);
});
test('scoped staged BA allows provider submission and Balai review with explicit outcome, protects fingerprint and findings',()=>{
 const identity={packageId:state.project.id,kind:'bertahap' as const,period:0,survey:record.surveyType,auditLevel:1,activityRef:'actual_1'};
 const next=appendScopedEvidence(state,{identity,reference:'actual_1',recordIds:[record.id],volume:'',unit:'',note:'Temuan uji',decision:'Temuan'});const fields={'word/document.xml:p356:m0':'Temuan — Temuan uji'};
 const provider={...next,role:'Penyedia Jasa / Ketua Tim' as const};assert.deepEqual(documentActionErrors(provider,identity,'submit',undefined,0,'',fields),[]);assert.ok(documentActionErrors(next,identity,'submit',undefined,0,'',fields).length);
 const latest:BaVersion={id:'test',version:1,createdAt:'2026-11-30',actor:provider.role,templateHash:'test',status:'submitted-local',fields,sourceFingerprint:documentFingerprint(next,identity),officiallySigned:false};
 assert.ok(documentActionErrors(next,identity,'approve',latest,0,'').length);assert.deepEqual(documentActionErrors(next,identity,'approve',latest,0,'Perbaiki temuan'),[]);assert.ok(documentActionErrors(next,identity,'approve',{...latest,sourceFingerprint:'bad'},0,'Perbaiki temuan').length);assert.deepEqual(documentActionErrors(next,identity,'revise',latest,0,'Revisi temuan'),[]);assert.deepEqual(next.submission,state.submission);
});
import {transitionDocument} from './documentService';
import {documentRepository} from './documentRepository';
import {listPackageDocuments} from '../documents/documentCatalog';
import type {Principal} from '../repository/contracts';
test('scoped staged transaction stores actual version chain and leaves technical workflow unchanged',()=>{
 const identity={packageId:state.project.id,kind:'bertahap' as const,period:0,survey:record.surveyType,auditLevel:1,activityRef:'transaction_1'};
 const next=appendScopedEvidence(state,{identity,reference:'transaction_1',recordIds:[record.id],volume:'',unit:'',note:'Temuan uji',decision:'Temuan'});
 const provider={...next,role:'Penyedia Jasa / Ketua Tim' as const};const principal=(role:Principal['role']):Principal=>({id:role,role,packageIds:[state.project.id],balaiIds:[],source:'local-test'});
 const template=BA_TEMPLATES.find(t=>t.id==='bertahap')!;const fields=Object.fromEntries(fieldsFor(template,record.surveyType).map(f=>[f.id,f.choices?.[0]??'Data pengujian']));
 fields['word/document.xml:p356:m0']='Temuan — Temuan uji';
 const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage');const memory=new Map<string,string>();Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(k:string)=>memory.get(k)??null,setItem:(k:string,v:string)=>memory.set(k,v),removeItem:(k:string)=>memory.delete(k),get length(){return memory.size;},key:(i:number)=>[...memory.keys()][i]??null}});
 try{assert.ok(listPackageDocuments(provider).some(r=>r.identity.activityRef==='transaction_1'));
 const v1=transitionDocument(provider,identity,'submit',fields,template.sha256,0,'',0,principal(provider.role));assert.equal(v1.status,'submitted-local');
 const v2=transitionDocument(next,identity,'revise',fields,template.sha256,0,'Perbaiki',1,principal(next.role));assert.equal(v2.status,'revision-requested-local');
 const v3=transitionDocument(provider,identity,'submit',fields,template.sha256,0,'',2,principal(provider.role));assert.equal(v3.status,'submitted-local');
 const v4=transitionDocument(next,identity,'approve',fields,template.sha256,0,'Tindak lanjut',3,principal(next.role));assert.equal(v4.status,'reviewed-local');assert.equal(v4.officiallySigned,false);assert.equal(documentRepository.read(identity).versions.length,4);assert.deepEqual(next.submission,state.submission);
 }finally{if(old)Object.defineProperty(globalThis,'localStorage',old);else Reflect.deleteProperty(globalThis,'localStorage');}
});

import {scopedStagedDecisionProjection} from './stagedDecisionProjection';
import {qualityRows} from '../../pages/qualityAnalysis';
test('analysis separates activities, excludes pending evidence and detects changed evidence',()=>{
 const identity={packageId:state.project.id,kind:'bertahap' as const,period:0,survey:record.surveyType,auditLevel:1,activityRef:'analysis_1'};
 const input={identity,reference:'analysis_1',recordIds:[record.id],volume:'',unit:'',note:'Temuan uji',decision:'Temuan' as const};
 const first=appendScopedEvidence(state,input),next=appendScopedEvidence(first,{...input,identity:{...identity,activityRef:'analysis_2'},reference:'analysis_2',decision:'Sesuai'});
 const provider={...next,role:'Penyedia Jasa / Ketua Tim' as const};const principal=(role:Principal['role']):Principal=>({id:role,role,packageIds:[state.project.id],balaiIds:[],source:'local-test'});
 const template=BA_TEMPLATES.find(t=>t.id==='bertahap')!;const fields=Object.fromEntries(fieldsFor(template,record.surveyType).map(f=>[f.id,f.choices?.[0]??'Data pengujian']));fields['word/document.xml:p356:m0']='Temuan — Temuan uji';
 const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage');const memory=new Map<string,string>();Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(k:string)=>memory.get(k)??null,setItem:(k:string,v:string)=>memory.set(k,v),removeItem:(k:string)=>memory.delete(k),get length(){return memory.size;},key:(i:number)=>[...memory.keys()][i]??null}});
 try{transitionDocument(provider,identity,'submit',fields,template.sha256,0,'',0,principal(provider.role));transitionDocument(next,identity,'approve',fields,template.sha256,0,'Tindak lanjut',1,principal(next.role));
 assert.deepEqual(scopedStagedDecisionProjection(next,record.surveyType).map(r=>r.status),['Temuan','Belum diputuskan']);
 const rows=qualityRows({[next.project.id]:next},next.role).filter(r=>r.object.startsWith('Kegiatan analysis_'));assert.equal(rows.length,2);assert.equal(new Set(rows.map(r=>r.id)).size,2);assert.deepEqual(rows.map(r=>r.status),['Temuan','Belum diputuskan']);
 const changed=structuredClone(next);changed.baScopedEvidence![0].note='changed';assert.equal(scopedStagedDecisionProjection(changed,record.surveyType)[0].status,'Perlu pemeriksaan ulang');
 const duplicate=structuredClone(next);duplicate.baScopedEvidence!.push(duplicate.baScopedEvidence![0]);assert.equal(scopedStagedDecisionProjection(duplicate,record.surveyType)[0].status,'Perlu pemeriksaan ulang');
 const corrected=appendScopedEvidence(next,{...input,note:'Koreksi bukti',supersedesRevision:1,correctionReason:'Catatan diperbarui'});assert.equal(scopedStagedDecisionProjection(corrected,record.surveyType)[0].status,'Perlu pemeriksaan ulang');assert.equal(documentRepository.read(identity).versions.length,2);assert.equal(documentRepository.read(identity).versions[1].fields['word/document.xml:p356:m0'],'Temuan — Temuan uji');
 }finally{if(old)Object.defineProperty(globalThis,'localStorage',old);else Reflect.deleteProperty(globalThis,'localStorage');}
});

import {qualityReviewScope} from '../../pages/qualityAnalysis';
test('activity and stage indicators use disjoint populations; duplicate evidence blocks BA actions',()=>{
 const identity={packageId:state.project.id,kind:'bertahap' as const,period:0,survey:record.surveyType,auditLevel:1,activityRef:'scope_test'};
 const next=appendScopedEvidence(state,{identity,reference:'scope_test',recordIds:[record.id],volume:'',unit:'',note:'Uji',decision:'Sesuai'});
 const rows=qualityRows({[state.project.id]:next},next.role);const stages=qualityReviewScope(rows,'stage'),activities=qualityReviewScope(rows,'activity');
 assert.equal(activities.length,1);assert.equal(activities[0].activityRef,'scope_test');assert.ok(stages.every(r=>!r.activityRef));assert.equal(stages.length+activities.length,rows.length);
 const corrupt=structuredClone(next);corrupt.baScopedEvidence!.push(corrupt.baScopedEvidence![0]);
 assert.ok(documentActionErrors({...corrupt,role:'Penyedia Jasa / Ketua Tim'},identity,'submit',undefined,0,'',{'word/document.xml:p356:m0':'Sesuai — Uji'}).length);
 assert.throws(()=>appendScopedEvidence(corrupt,{identity,reference:'scope_test',recordIds:[record.id],volume:'',unit:'',note:'Uji',decision:'Sesuai'}));
});

import {baFieldRequiredForDraft,baFieldErrors} from './fieldValidation';
for(const [survey,rule] of Object.entries(scopedVolumeRules))test(`partial receipt ${survey}: transaction reconciles volume, supports revisions and does not change term decisions`,()=>{
 const base=structuredClone(state);base.acceptance.partialReceipts.push('BA penerimaan T2');
 const rec=base.dailyRecords.find(r=>r.surveyType===survey&&r.state==='Tercatat')!;assert.ok(rec);
 const identity={packageId:base.project.id,kind:'penerimaan' as const,period:0,survey:rec.surveyType,auditLevel:1,acceptanceScope:'T2' as const};
 const next=appendScopedEvidence(base,{identity,reference:'BA penerimaan T2',recordIds:[rec.id],volume:'1',unit:rule.unit,note:'Penerimaan uji',...(survey==='Jembatan'?{bridgeLength:'12.5'}:{})});
 const template=BA_TEMPLATES.find(t=>t.id==='penerimaan')!,spec=fieldsFor(template,rec.surveyType);const fields:Record<string,string>={__year:'2026'};
 const main=spec.find(f=>f.section==='Rincian data'&&f.label===rule.label&&f.tableRow===1)!;
 const row=spec.filter(f=>f.target?.table===main.target?.table&&f.target?.row===1);
 for(const f of row){fields[f.id]=f.label===rule.label?survey==='Lalu Lintas'?'STA 1':'1':f.label==='Nama Ruas'?rec.road:f.label==='Tanggal Survei'?rec.date:f.label==='Total Panjang (m)'?'12.5':f.choices?.[0]??'Data uji';}
 fields[spec.find(f=>f.label==='Keputusan penerimaan')!.id]='DITERIMA';
 for(const f of spec){if(baFieldRequiredForDraft(f,spec,fields)&&!fields[f.id])fields[f.id]=f.choices?.[0]??'Data uji';}
 assert.deepEqual(baFieldErrors('penerimaan',rec.surveyType,fields),[]);assert.deepEqual(scopedReceiptFieldErrors(next.baScopedEvidence!.at(-1)!,fields),[]);
 const principal:Principal={id:'balai-test',role:next.role,packageIds:[base.project.id],balaiIds:[],source:'local-test'};
 const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage');const memory=new Map<string,string>();Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(k:string)=>memory.get(k)??null,setItem:(k:string,v:string)=>memory.set(k,v),removeItem:(k:string)=>memory.delete(k),get length(){return memory.size;},key:(i:number)=>[...memory.keys()][i]??null}});
 try{
 const invalid={...fields,[main.id]:survey==='Lalu Lintas'?'':'2'};assert.throws(()=>transitionDocument(next,identity,'submit',invalid,template.sha256,0,'',0,principal));
 const v1=transitionDocument(next,identity,'submit',fields,template.sha256,0,'',0,principal);assert.equal(v1.status,'submitted-local');
 const v2=transitionDocument(next,identity,'revise',fields,template.sha256,0,'Cek data',1,principal);assert.equal(v2.status,'revision-requested-local');
 transitionDocument(next,identity,'submit',fields,template.sha256,0,'',2,principal);
 const v4=transitionDocument(next,identity,'approve',fields,template.sha256,0,'',3,principal);assert.equal(v4.status,'reviewed-local');assert.equal(v4.officiallySigned,false);assert.equal(documentRepository.read(identity).versions.length,4);
 assert.deepEqual(next.acceptance,base.acceptance);assert.deepEqual(next.submission,base.submission);assert.equal(documentRepository.read({...identity,acceptanceScope:'T1'}).versions.length,0);
 }finally{if(old)Object.defineProperty(globalThis,'localStorage',old);else Reflect.deleteProperty(globalThis,'localStorage');}
});

import {defaultCase} from '../correctionDefaults';
import {correctionMutationError} from '../checkpoint09Corrections';
import {stagedFindingLinkError,stagedFindingOptions,activeStagedFindingCases,STAGED_ACTIVITY_SOURCE} from './scopedCorrectionLink';
import {correctionWithSourceMethod} from '../correctionRecordLink';
test('a staged finding must reference the exact activity, evidence version and captured record',()=>{
 const identity={packageId:state.project.id,kind:'bertahap' as const,period:0,survey:record.surveyType,auditLevel:1,activityRef:'case_source'};
 const before=appendScopedEvidence(state,{identity,reference:'case_source',recordIds:[record.id],volume:'',unit:'',note:'Temuan',decision:'Temuan'});
 const c=correctionWithSourceMethod({...defaultCase(before,'SCOPED-CASE'),source:STAGED_ACTIVITY_SOURCE,blockedStage:'Gerbang RNI/LRS',returnStage:'Gerbang RNI/LRS',road:record.road,surveyType:record.surveyType,linkedRecordId:record.id,originReference:'case_source · bukti v1',stagedActivityFinding:{activityRef:'case_source',evidenceRevision:1},rejectionReason:'Temuan kegiatan'},before.dailyRecords);
 assert.equal(stagedFindingOptions(before,record.surveyType,record.road).length,1);
 const after={...before,corrections:[...before.corrections,c]};assert.equal(correctionMutationError(before,after),undefined);assert.equal(activeStagedFindingCases(after,identity).length,1);
 assert.ok(correctionMutationError(before,{...before,corrections:[...before.corrections,{...c,stagedActivityFinding:{activityRef:'missing',evidenceRevision:1}}]}));
 assert.ok(correctionMutationError(after,{...after,corrections:after.corrections.map(item=>item.id===c.id?{...item,stagedActivityFinding:{activityRef:'case_source',evidenceRevision:2}}:item)}));
 const corrected=appendScopedEvidence(after,{identity,reference:'case_source',recordIds:[record.id],volume:'',unit:'',note:'Diperiksa ulang',decision:'Sesuai',supersedesRevision:1,correctionReason:'Koreksi bukti'});
 assert.equal(stagedFindingLinkError(corrected,c),undefined);assert.ok(stagedFindingLinkError(corrected,c,true));assert.equal(activeStagedFindingCases(corrected,identity).length,1);
 assert.ok(documentActionErrors({...corrected,role:'Penyedia Jasa / Ketua Tim'},identity,'submit',undefined,0,'',{'word/document.xml:p356:m0':'Sesuai — Diperiksa ulang'}).some(e=>e.includes('masih terbuka')));
 const closed={...corrected,corrections:corrected.corrections.map(item=>item.id===c.id?{...item,status:'Ditutup' as const}:item)};assert.deepEqual(documentActionErrors({...closed,role:'Penyedia Jasa / Ketua Tim'},identity,'submit',undefined,0,'',{'word/document.xml:p356:m0':'Sesuai — Diperiksa ulang'}),[]);
});

import {aggregateDashboard} from '../../pages/dashboardMetrics';
test('dashboard stage counts and final acceptance are not incremented by activity evidence or BA',()=>{
 const identity={packageId:state.project.id,kind:'bertahap' as const,period:0,survey:record.surveyType,auditLevel:1,activityRef:'dashboard_1'};
 const before=aggregateDashboard({[state.project.id]:state},state.role);
 const next=appendScopedEvidence(state,{identity,reference:'dashboard_1',recordIds:[record.id],volume:'',unit:'',note:'Uji',decision:'Sesuai'});
 const after=aggregateDashboard({[next.project.id]:next},next.role);
 assert.deepEqual(after,before);
});
