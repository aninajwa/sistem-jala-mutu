import test from 'node:test';import assert from 'node:assert/strict';
import {assignmentMasterOptions,assignmentPersonSnapshot,assignmentToolSnapshot,assignmentReferenceError} from './masterOperational';
import {registryRows,changeLocalMasterStatus,updateLocalMasterEntry,type MasterEntry} from './masterRegistry';
import {builtinMasterId} from './masterReference';
const tool=(id:string,survey:string,owner:string,status?:MasterEntry['status']):MasterEntry=>({id,category:'Alat survei',name:'Laser',fields:{surveyId:builtinMasterId('Jenis survei',survey),nomorSeri:id,penyedia:owner,kondisi:'Baik'},createdAt:'old',status});
const people:MasterEntry[]=[{id:'p1',category:'Personel',name:'Nama',fields:{penyedia:'PT A',kualifikasiCatatan:'Sertifikat'},createdAt:'old'},{id:'p2',category:'Personel',name:'Nama',fields:{penyedia:'PT B'},createdAt:'old'},{id:'p3',category:'Personel',name:'Nama',fields:{penyedia:'PT A'},createdAt:'old',status:'Nonaktif'}];
const entries=[tool('a','IRI','PT A'),tool('b','PCI','PT A'),tool('c','IRI','PT B'),tool('d','IRI','PT A','Nonaktif'),tool('e','IRI',''),...people];
const rows=(e=entries)=>registryRows([],['IRI','PCI'],[],e);
test('new operational picks are scoped to exact survey and organization; inactive and unowned excluded',()=>{const o=assignmentMasterOptions(rows(),'IRI',' pt a ');assert.deepEqual(o.tools.map(r=>r.id),['a']);assert.deepEqual(o.people.map(r=>r.id),['p1']);assert.equal(assignmentMasterOptions(rows(),'IRI','').tools.length,0)});
test('master identity copy never supplies calibration or qualification evidence',()=>{const o=assignmentMasterOptions(rows(),'IRI','PT A');const t=assignmentToolSnapshot(o.tools[0]);assert.equal(t.serialNumber,'a');assert.equal(t.condition,'');assert.equal(t.certificateReference,'');assert.equal(t.dueDate,'');assert.equal(t.qualificationValid,false);assert.deepEqual(assignmentPersonSnapshot(o.people[0]),{personnelMasterRef:'p1',personInCharge:'Nama',qualificationValid:false,trainingVerified:false})});
test('deactivation and attribute edit do not mutate a prior assignment copy',()=>{const o=assignmentMasterOptions(rows(),'IRI','PT A');const copy=assignmentToolSnapshot(o.tools[0]);let next=updateLocalMasterEntry(entries,'a',{penyedia:'PT B'},rows());next=changeLocalMasterStatus(next,'p1','Nonaktif');assert.equal(assignmentMasterOptions(rows(next),'IRI','PT A').tools.length,0);assert.equal(assignmentMasterOptions(rows(next),'IRI','PT A').people.length,0);assert.equal(copy.serialNumber,'a');assert.equal(copy.equipment,'Laser')});

test('save rejects stale or mismatched new reference, preserves unchanged historical identity',()=>{const options=assignmentMasterOptions(rows(),'IRI','PT A');const draft={...assignmentToolSnapshot(options.tools[0]),...assignmentPersonSnapshot(options.people[0]),surveyType:'IRI' as const};assert.equal(assignmentReferenceError(draft,undefined,options),undefined);assert.ok(assignmentReferenceError({...draft,serialNumber:'wrong'},undefined,options));const retired=assignmentMasterOptions(rows(changeLocalMasterStatus(changeLocalMasterStatus(entries,'a','Nonaktif'),'p1','Nonaktif')),'IRI','PT A');assert.ok(assignmentReferenceError(draft,undefined,retired));assert.equal(assignmentReferenceError(draft,draft as import('../workflow/model').CalibrationRecord,retired),undefined)});
import {KAK_2026_SURVEY_SOURCES} from './masterSurveySources';
import {masterDetailSections} from './masterRegistry';
import {SURVEY_TYPES} from '../workflow/model';
test('all eight built-in survey details expose read-only KAK references without creating operational records',()=>{assert.deepEqual(Object.keys(KAK_2026_SURVEY_SOURCES).sort(),[...SURVEY_TYPES].sort());const all=registryRows([],SURVEY_TYPES,[],[]);assert.equal(all.length,8);for(const row of all){const source=masterDetailSections(row,new Map()).find(s=>s.title==='Acuan KAK 2026');assert.ok(source);assert.ok(source.attributes.some(a=>a.label==='Metode'));}assert.match(KAK_2026_SURVEY_SOURCES['Lalu Lintas'].note!,/tepat 5.000/);assert.match(KAK_2026_SURVEY_SOURCES.Lendutan.note!,/belum terverifikasi/);assert.equal(masterDetailSections({...all[0],recordState:'Referensi lokal'},new Map()).some(s=>s.title==='Acuan KAK 2026'),false)});

test('technical production limits are read-only on built-in survey detail, never on local parameter or unsupported survey',()=>{
 const all=registryRows([],SURVEY_TYPES,[],[]);
 for(const name of ['IRI','PCI']){
  const row=all.find(r=>r.name===name)!;
  const section=masterDetailSections(row,new Map()).find(s=>s.title==='Ambang uji produksi KAK 2026');
  assert.equal(section?.attributes.length,4);
  assert.ok(section?.attributes.every(a=>a.value.includes('KAK 2026')));
  assert.equal(masterDetailSections({...row,recordState:'Referensi lokal'},new Map()).some(s=>s.title==='Ambang uji produksi KAK 2026'),false);
 }
 assert.equal(masterDetailSections(all.find(r=>r.name==='Lendutan')!,new Map()).some(s=>s.title==='Ambang uji produksi KAK 2026'),false);
});

import {changeAssignmentEquipment} from './masterOperational';
test('manual equipment identity changes invalidate prior calibration and qualification evidence without changing historical record',()=>{
 const original={equipment:'Laser',serialNumber:'old',equipmentMasterRef:'a',personnelMasterRef:'p1',personInCharge:'Nama',year:2024,condition:'Baik',lastCalibrated:'2026-01-01',dueDate:'2027-01-01',standardReference:'SNI',certificateReference:'BA',qualificationValid:true,trainingVerified:true};
 assert.equal(changeAssignmentEquipment(original,'Laser','old'),original);
 for(const draft of [changeAssignmentEquipment(original,'Other',''),changeAssignmentEquipment(original,'Laser','new')]){
  assert.equal(draft.equipmentMasterRef,undefined);assert.equal(draft.year,undefined);assert.equal(draft.personnelMasterRef,'p1');
  for(const key of ['condition','lastCalibrated','dueDate','standardReference','certificateReference'] as const)assert.equal(draft[key],'');
  assert.equal(draft.qualificationValid,false);assert.equal(draft.trainingVerified,false);
 }
 assert.equal(original.certificateReference,'BA');assert.equal(original.qualificationValid,true);
});

test('unsupported administrative survey cannot open operational resource selection',()=>{
 const entries:MasterEntry[]=[{id:'custom',category:'Jenis survei',name:'Survei tambahan',fields:{},createdAt:'old'},{id:'tool-custom',category:'Alat survei',name:'Alat tambahan',fields:{surveyId:'custom',nomorSeri:'123',penyedia:'PT A'},createdAt:'old'},...people];
 assert.deepEqual(assignmentMasterOptions(registryRows([],['IRI'],[],entries),'Survei tambahan' as import('../workflow/model').SurveyType,'PT A'),{tools:[],people:[]});
});


import {packageAssignmentOptions,packageMasterLinks} from './masterOperational';
import {INITIAL_WORKFLOW} from '../workflow/model';
test('package assignment options use actual contract scope; out-of-scope survey returns no resources',()=>{
 const project={contractor:'PT A',surveyTypes:['IRI'] as import('../workflow/model').SurveyType[]};
 assert.deepEqual(packageAssignmentOptions(rows(),project,'PCI'),{tools:[],people:[]});
 assert.deepEqual(packageAssignmentOptions(rows(),project,'IRI').tools.map(r=>r.id),['a']);
});
test('contract master reconciliation is read-only and keeps unresolved Balai and historical assignments visible',()=>{
 const state=structuredClone(INITIAL_WORKFLOW);
 state.project.balai='Balai Sumatera Utara';state.project.contractor='PT A';state.project.surveyTypes=['IRI'];
 const master=registryRows(['Balai Sumatera Utara'],['IRI','PCI'],[],entries);
 const opt=packageAssignmentOptions(master,state.project,'IRI');
 state.calibrations=[{...state.calibrations[0],surveyType:'IRI',...assignmentToolSnapshot(opt.tools[0]),...assignmentPersonSnapshot(opt.people[0])}];
 const previous=structuredClone(state),previousMaster=structuredClone(master);
 const result=packageMasterLinks(state,master);
 assert.equal(result.balai.status,'Aktif');assert.equal(result.surveys.length,1);assert.equal(result.surveys[0].tools,1);
 assert.equal(result.assignments[0].toolRef.status,'Aktif');assert.equal(result.assignments[0].personRef.status,'Aktif');
 assert.deepEqual(state,previous);assert.deepEqual(master,previousMaster);
 const retired=registryRows(['Balai Sumatera Utara'],['IRI','PCI'],[],changeLocalMasterStatus(entries,'a','Nonaktif'));
 assert.equal(packageMasterLinks(state,retired).assignments[0].toolRef.status,'Nonaktif');
 assert.deepEqual(state,previous);
 const other=structuredClone(state);other.project.balai='Balai belum tercatat';
 assert.equal(packageMasterLinks(other,master).balai.status,'Belum terhubung');
 assert.equal(packageMasterLinks(other,master).assignments[0].equipment,'Laser');
});

test('ambiguous survey identity does not supply tools or personnel',()=>{
 const master=rows();const duplicate=master.find(r=>r.category==='Jenis survei'&&r.name==='IRI')!;
 assert.deepEqual(assignmentMasterOptions([...master,{...duplicate}],'IRI','PT A'),{tools:[],people:[]});
});
