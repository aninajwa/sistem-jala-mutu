import test from 'node:test';
import assert from 'node:assert/strict';
import { documentNavigation, roleViews } from './documentNavigation';
import { desiredView, getVisible, labelFor, type DocumentRow } from './documentWorkspaceModel';
import { documentScopeChoices, documentScopeLabel } from './documentScopeChoices';
import { createDemoWorkflow } from '../demoScenario';
import { appendScopedEvidence } from '../ba/scopedEvidence';
import { documentIdentityErrors } from '../ba/documentContext09';
import { baKey, type BaIdentity } from '../ba/documentIdentity';
import { scopedVolumeRules } from '../ba/scopedVolume';
import { documentActors } from '../ba/documentWorkflow';
import { listPackageDocuments } from './documentCatalog';
import { documentInsights } from './documentInsightModel';
import type { WorkflowRole } from '../model';

const provider = 'Penyedia Jasa / Ketua Tim';
const balai = 'PIC Balai / Pengguna Jasa';
const central = 'Direktorat / Pusat';
const admin = 'Admin';
const expected: Record<WorkflowRole,string[]> = {
  [provider]: ['Tugas Dokumen','Siapkan BA','Riwayat Dokumen'],
  [balai]: ['Antrian Pemeriksaan','Siapkan BA','Dokumen Paket','Riwayat Pemeriksaan'],
  [central]: ['Audit & Dokumen Pusat','Monitoring Lintas Balai','Riwayat Audit'],
  [admin]: ['Monitoring Dokumen','Arsip & Lampiran'],
};
for (const role of Object.keys(expected) as WorkflowRole[]) test(`submenu ${role}: exact navigation, distinct views, safe fallback`,()=>{
  assert.deepEqual(documentNavigation(role).map(x=>x.label),expected[role]);
  for (const menu of documentNavigation(role)) {
    assert.equal(menu.href,'/documents');
    assert.equal(menu.tab,menu.label);
    assert.equal(desiredView(role,menu.label),roleViews[role].find(x=>x.label===menu.label)!.id);
  }
  assert.equal(new Set(roleViews[role].map(x=>x.id)).size,expected[role].length);
  assert.equal(desiredView(role,'unknown'),roleViews[role][0].id);
});
const state = {...createDemoWorkflow('complete'),role:balai as WorkflowRole};
const rec = state.dailyRecords.find(r=>r.state==='Tercatat' && r.surveyType==='IRI')!;
const base = (kind:BaIdentity['kind'],auditLevel=1,period=0):BaIdentity=>({packageId:state.project.id,kind,survey:'IRI',period,auditLevel});
const row=(id:BaIdentity,status:DocumentRow['localStatus'],title=baKey(id),version=1):DocumentRow=>({...documentActors(id),id:title,identity:id,title,stage:{label:'Tahap uji',selection:'',category:''},status:status==='local-draft'?'Draft':status,localStatus:status,version,missing:0,stale:false,updatedAt:undefined,packageName:'Paket uji',balai:'Balai uji'});
const internal=row(base('internal',1,1),'local-draft','internal-draft');
const pending=row(base('internal',1,2),'submitted-local','internal-submitted');
const joint=row(base('duaMingguan',1,1),'submitted-local','joint-submitted');
const center=row(base('audit',3),'submitted-local','audit3');
const receipt=row(base('penerimaan'),'reviewed-local','receipt');
const rows=[internal,pending,joint,center,receipt];
const readVersions=(id:BaIdentity)=>rows.filter(r=>baKey(r.identity)===baKey(id)).map(r=>({status:r.localStatus}));
test('provider sees own drafts and own internal review, not Balai queue or central audit',()=>{
  assert.deepEqual(getVisible(rows,provider,'tasks',readVersions).map(r=>r.id),['internal-draft','internal-submitted']);
  assert.equal(labelFor(pending,provider),'Periksa internal');
  assert.equal(labelFor(joint,provider),'Lihat status');
});
test('Balai queue contains only submissions addressed to Balai; draft label respects authorship',()=>{
  assert.deepEqual(getVisible(rows,balai,'queue',readVersions).map(r=>r.id),['joint-submitted']);
  assert.equal(labelFor(joint,balai),'Periksa dokumen');
  assert.equal(labelFor(row(base('audit',2),'local-draft'),balai),'Lanjutkan draft');
  assert.equal(labelFor(internal,balai),'Lihat dokumen');
});
test('Direktorat audit is limited to level 3; Admin is read-only regardless of status',()=>{
  assert.deepEqual(getVisible(rows,central,'audit',readVersions).map(r=>r.id),['audit3']);
  assert.equal(labelFor(center,central),'Periksa audit');
  assert.ok(rows.every(r=>labelFor(r,admin)==='Lihat dokumen'));
});
test('history and archive differ from current drafts; old decisions remain visible after reopen',()=>{
  assert.deepEqual(getVisible(rows,provider,'history',readVersions).map(r=>r.id),['internal-submitted','joint-submitted']);
  assert.deepEqual(getVisible(rows,balai,'history',readVersions).map(r=>r.id),['receipt']);
  assert.deepEqual(getVisible(rows,admin,'archive',readVersions).map(r=>r.id),['receipt']);
  const oldDecision = (id:BaIdentity)=>id.kind==='internal'?[{status:'reviewed-local'},{status:'local-draft'}]:readVersions(id);
  assert.ok(getVisible(rows,provider,'history',oldDecision).includes(internal));
  assert.ok(getVisible(rows,admin,'archive',oldDecision).includes(internal));
});
const a = {...base('bertahap'),activityRef:'kegiatan_1'};
const b = {...base('bertahap'),activityRef:'kegiatan_2'};
const captured=appendScopedEvidence(appendScopedEvidence(state,{identity:a,reference:'kegiatan_1',recordIds:[rec.id],volume:'',unit:'',note:'Hasil uji',decision:'Sesuai'}),{identity:b,reference:'kegiatan_2',recordIds:[rec.id],volume:'',unit:'',note:'Hasil kedua',decision:'Temuan'});
test('scope picker lists exact saved activities, deduplicates correction versions, and preserves existing legacy',()=>{
  const correction=appendScopedEvidence(captured,{identity:a,reference:'kegiatan_1',recordIds:[rec.id],volume:'',unit:'',note:'Koreksi',decision:'Temuan',supersedesRevision:1,correctionReason:'Catatan baru'});
  assert.deepEqual(documentScopeChoices(correction,base('bertahap'),false),[a,b]);
  assert.deepEqual(documentScopeChoices(correction,base('bertahap'),true),[a,b,base('bertahap')]);
  assert.equal(documentScopeLabel(a),'Kegiatan kegiatan_1');
  assert.deepEqual(documentScopeChoices(correction,{...base('bertahap'),survey:'PCI'},false),[{...base('bertahap'),survey:'PCI'}]);
});
test('scope picker does not replace an invalid or archived scoped identity with whole-contract data',()=>{
  const duplicate=structuredClone(captured);duplicate.baScopedEvidence!.push(duplicate.baScopedEvidence![0]);
  const choices=documentScopeChoices(duplicate,base('bertahap'),false);
  assert.deepEqual(choices,[b,a]);
  assert.ok(documentIdentityErrors(duplicate,a).length);
  assert.deepEqual(documentScopeChoices(state,base('bertahap'),false,a),[base('bertahap'),a]);
  assert.ok(documentIdentityErrors(state,a).length);
});
test('receipt picker distinguishes actual term scopes and never invents T1/T4/final',()=>{
  const receiptState=structuredClone(state);
  receiptState.acceptance.partialReceipts.push('BA penerimaan T2','BA penerimaan T3');
  const one={...base('penerimaan'),acceptanceScope:'T2' as const};
  const two={...base('penerimaan'),acceptanceScope:'T3' as const};
  const evidence=(identity:BaIdentity,reference:string)=>({identity,reference,recordIds:[rec.id],volume:'1',unit:scopedVolumeRules.IRI.unit,note:'Bukti uji'});
  const next=appendScopedEvidence(appendScopedEvidence(receiptState,evidence(one,'BA penerimaan T2')),evidence(two,'BA penerimaan T3'));
  assert.deepEqual(documentScopeChoices(next,base('penerimaan'),false),[one,two]);
  assert.equal(documentScopeLabel(one),'Penerimaan T2');
  assert.equal(documentScopeLabel({...one,acceptanceScope:'final'}),'Penerimaan akhir');
});
test('evidence without document contents is a not-started task, not an invented draft or extra chart count',()=>{
  const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage');const memory=new Map<string,string>();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(k:string)=>memory.get(k)??null,setItem:(k:string,v:string)=>memory.set(k,v),removeItem:(k:string)=>memory.delete(k),get length(){return memory.size;},key:(i:number)=>[...memory.keys()][i]??null}});
  try {
    const tasks=listPackageDocuments(captured);assert.equal(tasks.length,2);assert.ok(tasks.every(x=>x.status==='Belum dibuat'&&x.version===0));
    assert.equal(labelFor({...tasks[0],packageName:'Paket',balai:'Balai'},provider),'Siapkan BA');
    const d=documentInsights(tasks);assert.equal(d.groups.find(g=>g.label==='Belum dibuat')?.count,2);assert.equal(d.groups.find(g=>g.label==='Draft')?.count,0);assert.equal(d.groups.reduce((sum,g)=>sum+g.count,0),d.total);assert.equal(memory.size,0);
  } finally { if(old)Object.defineProperty(globalThis,'localStorage',old);else Reflect.deleteProperty(globalThis,'localStorage'); }
});
