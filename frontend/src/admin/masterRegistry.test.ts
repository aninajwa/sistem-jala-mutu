import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {updateLocalMasterEntry,activeMasterRows,changeLocalMasterStatus,registryRows,validateMasterEntry,filterRegistry,masterRegistryCsv,parseRegistry,masterDetailSections,type MasterEntry} from './masterRegistry';
const base=()=>registryRows(['Balai Jawa Barat'],['IRI','PCI'],[],[]);
test('bawaan remain visible and no fake tool or personel',()=>{const r=base();assert.equal(r.length,3);assert.equal(r.filter(x=>x.category==='Alat survei').length,0)});
test('tool needs actual survey relationship and unique serial',()=>{const rows=base();const ok={name:'Laser X',surveyId:rows.find(r=>r.name==='IRI')!.id,nomorSeri:'A-123'};assert.deepEqual(validateMasterEntry('Alat survei',ok,rows),[]);assert.ok(validateMasterEntry('Alat survei',{...ok,surveyId:'fake'},rows).length);const more=registryRows(['Balai Jawa Barat'],['IRI'],[],[{id:'x',category:'Alat survei',name:'Laser X',fields:ok,createdAt:'now'}]);assert.ok(validateMasterEntry('Alat survei',{...ok,name:'Laser B'},more).some(s=>s.includes('Nomor seri')))});
test('parameter code is unique within same survey only',()=>{const r=base();const id=r.find(x=>x.name==='IRI')!.id;const f={name:'CV',surveyId:id,kodeParameter:'LOCAL-CV'};assert.deepEqual(validateMasterEntry('Parameter mutu',f,r),[]);const rows=registryRows(['Balai Jawa Barat'],['IRI','PCI'],[],[{id:'P1',category:'Parameter mutu',name:'CV',fields:f,createdAt:'now'}]);assert.ok(validateMasterEntry('Parameter mutu',{...f,name:'Lain'},rows).some(x=>x.includes('Kode parameter')))});
test('search covers model and serial but remains category scoped',()=>{const e:MasterEntry={id:'123',category:'Alat survei',name:'Laser',fields:{merekTipe:'Model A',nomorSeri:'XX99'},createdAt:'now'};const rows=registryRows([],[],[],[e]);assert.equal(filterRegistry(rows,'Alat survei','XX99').length,1);assert.equal(filterRegistry(rows,'Personel','XX99').length,0)});
test('CSV exports field values and neutralizes formulas',()=>{const e:MasterEntry={id:'123',category:'Personel',name:'=2+2',fields:{pendidikan:'S1',kualifikasiCatatan:'@cmd'},createdAt:'now'};const csv=masterRegistryCsv(registryRows([],[],[],[e]),new Map());assert.ok(csv.includes("\"'=2+2\""));assert.ok(csv.includes("\"'@cmd\""));assert.ok(csv.includes('pendidikan'))});
test('invalid registry cannot break loaded list',()=>{assert.deepEqual(parseRegistry('broken'),[]);assert.deepEqual(parseRegistry('{"a":1}'),[]);assert.equal(parseRegistry(JSON.stringify([{id:'x',category:'Personel',name:'B',fields:{pendidikan:'S1'},createdAt:''}])).length,1)});
test('year and experience range guards',()=>{const r=base();assert.ok(validateMasterEntry('Personel',{name:'Test',pengalamanTahun:'99'},r).length);assert.ok(validateMasterEntry('Balai & wilayah',{name:''},r).length)});

test('detail groups expose actual stored data beyond summary table without inventing missing evidence',()=>{
 const baseRows=base();
 const builtIn=baseRows.find(x=>x.category==='Balai & wilayah')!;
 const builtDetails=masterDetailSections(builtIn,new Map());
 assert.equal(builtDetails[0].attributes.find(x=>x.label==='Provinsi')?.value,'Belum tercatat');
 const survey=baseRows.find(x=>x.name==='IRI')!;
 const rows=registryRows([],['IRI'],[],[{id:'a1',category:'Alat survei',name:'Laser',fields:{surveyId:survey.id,merekTipe:'Model A',nomorSeri:'X-44',kondisi:'Baik'},createdAt:'2026-11-12T00:00:00.000Z'}]);
 const tool=rows.find(x=>x.category==='Alat survei')!;
 const sections=masterDetailSections(tool,new Map([[survey.id,'IRI']]));
 assert.equal(sections.length,2);
 assert.ok(sections.flatMap(s=>s.attributes).some(x=>x.label==='Nomor seri'&&x.value==='X-44'));
 assert.ok(sections.flatMap(s=>s.attributes).some(x=>x.label==='Jenis survei terkait'&&x.value==='IRI'));
 assert.ok(sections.flatMap(s=>s.attributes).some(x=>x.label==='Kondisi Fisik'&&x.value==='Baik'));
});


test('new display reference codes use stable readable category sequences without mutating storage IDs',()=>{
 const entries:MasterEntry[]=[
  {id:'1731412-bb9x',category:'Balai & wilayah',name:'Balai Uji',fields:{},createdAt:'2026-11-12T00:00:00Z'},
  {id:'1731413-cc8y',category:'Alat survei',name:'Alat Uji',fields:{nomorSeri:'X1'},createdAt:'2026-11-12T00:00:00Z'},
  {id:'1731414-dd7z',category:'Alat survei',name:'Alat Uji Kedua',fields:{nomorSeri:'X2'},createdAt:'2026-11-12T00:00:00Z'},
 ];
 const a=registryRows(['Balai Jawa Barat'],['IRI'],[],entries);
 assert.equal(a.find(r=>r.id===entries[0].id)?.code,'REF-BAL-002');
 assert.equal(a.find(r=>r.id===entries[1].id)?.code,'REF-ALT-001');
 assert.equal(a.find(r=>r.id===entries[2].id)?.code,'REF-ALT-002');
 assert.deepEqual(a.map(r=>r.code),registryRows(['Balai Jawa Barat'],['IRI'],[],entries).map(r=>r.code));
 assert.equal(a.find(r=>r.id===entries[1].id)?.id,entries[1].id);
});

test('inactive local identities remain resolvable but cannot be selected for new use',()=>{
 const entries:MasterEntry[]=[{id:'s1',category:'Jenis survei',name:'Metode lokal',fields:{},createdAt:'now'},{id:'p1',category:'Personel',name:'Nama lama',fields:{penyedia:'A'},createdAt:'now'}];
 const next=changeLocalMasterStatus(changeLocalMasterStatus(entries,'s1','Nonaktif'),'p1','Nonaktif');
 const rows=registryRows([],[],[],next);
 assert.equal(rows.find(r=>r.id==='p1')?.name,'Nama lama');
 assert.equal(activeMasterRows(rows).length,0);
 assert.ok(validateMasterEntry('Alat survei',{name:'Alat',surveyId:'s1',nomorSeri:'1'},rows).length);
 assert.equal(entries[0].status,undefined);
 assert.deepEqual(parseRegistry(JSON.stringify(next)),next);
 assert.equal(activeMasterRows(registryRows([],[],[],changeLocalMasterStatus(next,'s1','Aktif')))[0].id,'s1');
 assert.throws(()=>changeLocalMasterStatus(next,'BUILTIN','Nonaktif'));
});

test('local edit preserves identity, status, creation time and unknown fields',()=>{
 const e:MasterEntry={id:'a',category:'Alat survei',name:'Laser',fields:{surveyId:base().find(r=>r.name==='IRI')!.id,nomorSeri:'X',merekTipe:'A',legacy:'keep'},createdAt:'old',status:'Nonaktif'};
 const rows=registryRows(['Balai Jawa Barat'],['IRI','PCI'],[],[e]);
 const updated=updateLocalMasterEntry([e],'a',{name:'Laser',merekTipe:' B '},rows);
 assert.deepEqual(updated[0],{...e,fields:{...e.fields,merekTipe:'B'}});
 assert.equal(e.fields.merekTipe,'A');
 for(const change of [{name:'other'},{nomorSeri:'Y'},{surveyId:'fake'}])assert.throws(()=>updateLocalMasterEntry([e],'a',change,rows));
 assert.throws(()=>updateLocalMasterEntry([e],'BUILTIN',{},rows));
});
test('editing administrative attributes validates numeric fields and preserves inactive survey link',()=>{
 const entries:MasterEntry[]=[{id:'s',category:'Jenis survei',name:'Local',fields:{},createdAt:'old',status:'Nonaktif'},{id:'a',category:'Alat survei',name:'A',fields:{surveyId:'s',nomorSeri:'X'},createdAt:'old'}];
 const rows=registryRows([],[],[],entries);
 assert.equal(updateLocalMasterEntry(entries,'a',{kondisi:'Baik'},rows)[1].fields.kondisi,'Baik');
 assert.throws(()=>updateLocalMasterEntry(entries,'a',{tahunPerolehan:'abc'},rows));
 assert.ok(validateMasterEntry('Alat survei',{name:'New',surveyId:'s',nomorSeri:'Z'},rows).length);
});

import {masterChangeSnapshot} from './masterRegistry';
test('master activity snapshot retains actual previous and new attribute values without unknown imported fields',()=>{const e:MasterEntry={id:'x',category:'Personel',name:'Uji',fields:{penyedia:'PT A',password:'must-not-copy'},createdAt:'old'};const before=masterChangeSnapshot(e)!;const updated=updateLocalMasterEntry([e],'x',{penyedia:'PT B'},registryRows([],[],[],[e]))[0];const after=masterChangeSnapshot(changeLocalMasterStatus([updated],'x','Nonaktif')[0])!;assert.equal(JSON.parse(before).Atribut.Organisasi,'PT A');assert.equal(JSON.parse(after).Atribut.Organisasi,'PT B');assert.equal(JSON.parse(after).Status,'Nonaktif');assert.equal(JSON.parse(before).Status,'Aktif');assert.ok(!before.includes('must-not-copy'));assert.equal(masterChangeSnapshot(undefined),undefined)});

import {masterSourceParameterRows} from './masterRegistry';
test('KAK production parameter projection has seven identities and eight limits, not editable local records',()=>{
 const registry=registryRows([],['IRI','PCI'],[],[]);
 const source=masterSourceParameterRows(registry);
 assert.equal(source.length,7);assert.equal(new Set(source.map(r=>r.id)).size,7);
 assert.equal(source.every(r=>r.recordState==='Referensi bawaan'&&r.origin==='Bawaan'),true);
 assert.equal(source.flatMap(r=>r.fields.keterangan.split('\n')).length,8);
 const f1=source.find(r=>r.fields.kodeParameter==='AI-F1')!;
 assert.match(f1.fields.keterangan,/0,8/);assert.match(f1.fields.keterangan,/0,9/);
 assert.equal(f1.fields.surveyId,registry.find(r=>r.name==='PCI')?.id);
 assert.throws(()=>updateLocalMasterEntry([],f1.id,{keterangan:'ubah'},[...registry,...source]));
 assert.throws(()=>changeLocalMasterStatus([],f1.id,'Nonaktif'));
 assert.equal(registry.length,2);
 assert.deepEqual(masterSourceParameterRows(registry.slice().reverse()).map(r=>r.id),source.map(r=>r.id));
});
test('source parameter projection never invents unsupported surveys or overwrite a local identity',()=>{
 assert.deepEqual(masterSourceParameterRows(registryRows([],['Survei lokal'],[],[])),[]);
 const registry=registryRows([],['IRI'],[],[{id:'KAK2026-PARAM-IRI-A',category:'Parameter mutu',name:'Lokal',fields:{},createdAt:'old'}]);
 const source=masterSourceParameterRows(registry);
 assert.equal(source.length,3);assert.equal(registry.find(r=>r.id==='KAK2026-PARAM-IRI-A')?.name,'Lokal');
});

test('source-backed codes cannot be duplicated by a new local parameter, including alias survey IDs',()=>{
 const rows=registryRows([],['IRI','PCI'],[],[]);
 const form={name:'CV',surveyId:'SRV-IRI',kodeParameter:' cv '};
 assert.ok(validateMasterEntry('Parameter mutu',form,rows).some(s=>s.includes('acuan KAK 2026')));
 assert.deepEqual(validateMasterEntry('Parameter mutu',{...form,surveyId:'SRV-PCI'},rows),[]);
});
test('existing local parameter colliding with a source code retains its identity and can be edited',()=>{
 const e:MasterEntry={id:'legacy-cv',category:'Parameter mutu',name:'CV lokal',fields:{surveyId:'SRV-IRI',kodeParameter:'CV'},createdAt:'old'};
 const rows=registryRows([],['IRI'],[],[e]);
 const updated=updateLocalMasterEntry([e],e.id,{keterangan:'catatan lokal'},rows)[0];
 assert.equal(updated.id,e.id);assert.equal(updated.fields.keterangan,'catatan lokal');
 assert.equal(masterSourceParameterRows(rows).length,4);
});

import {MASTER_ADDITIONAL_PARAMETERS} from './masterAdditionalParameters';
import {SURVEY_TYPES} from '../workflow/model';
test('source parameter catalog covers the eight supported survey types, preserves reference context and reserves its codes',()=>{
 const rows=registryRows([],SURVEY_TYPES,[],[]),source=masterSourceParameterRows(rows);
 assert.equal(source.length,7+MASTER_ADDITIONAL_PARAMETERS.length);
 assert.equal(new Set(source.map(r=>r.id)).size,source.length);
 assert.equal(new Set(source.map(r=>r.fields.surveyId)).size,8);
 for(const item of MASTER_ADDITIONAL_PARAMETERS){
  const row=source.find(r=>r.id===`KAK2026-PARAM-${item.survey}-${item.code}`)!;
  assert.ok(row);assert.match(row.fields.keterangan,/KAK 2026, paragraf/);assert.equal(row.recordState,'Referensi bawaan');
  assert.ok(validateMasterEntry('Parameter mutu',{name:item.name,surveyId:row.fields.surveyId,kodeParameter:item.code},rows).some(x=>x.includes('acuan KAK 2026')));
  assert.throws(()=>updateLocalMasterEntry([],row.id,{keterangan:'ubah'},[...rows,...source]));
 }
 assert.match(source.find(r=>r.fields.kodeParameter==='LHRT')!.fields.keterangan,/Tepat 5.000 tidak ditetapkan/);
 assert.match(source.find(r=>r.fields.kodeParameter==='KONDISI')!.fields.keterangan,/bukan status kelulusan/);
});
test('local survey detail clearly separates administrative registration from operational workflow',()=>{
 const rows=registryRows([],SURVEY_TYPES,[],[{id:'custom',category:'Jenis survei',name:'Survei tambahan',fields:{},createdAt:'old'}]);
 const row=rows.find(r=>r.id==='custom')!;
 assert.match(masterDetailSections(row,new Map()).find(s=>s.title==='Penggunaan operasional')!.attributes[0].value,/tidak membuka workflow/);
 assert.ok(!masterSourceParameterRows(rows).some(r=>r.fields.surveyId==='custom'));
});

import {masterDisplaySections} from './masterPresentation';
test('master presentation hides source paragraph indices without changing references, export or thresholds',()=>{
 const registry=registryRows([],['IRI','PCI','Lendutan','Jembatan','Lereng','Drainase','Lalu Lintas','RNI'],[],[]);
 const names=new Map(registry.map(r=>[r.id,r.name]));
 const source=masterSourceParameterRows(registry);
 const before=JSON.stringify([...registry,...source]);
 for(const row of [...registry,...source]){
  const ui=masterDisplaySections(row,names); const text=JSON.stringify(ui);
  assert.doesNotMatch(text,/KAK 2026, paragraf/);
  assert.match(text,/KAK 2026/);
  if(row.category==='Parameter mutu')assert.match(row.fields.keterangan,/KAK 2026, paragraf/);
 }
 const iri=masterDisplaySections(registry[0],names);
 assert.ok(iri.find(g=>g.title==='Ambang uji produksi')?.attributes.some(a=>a.value==='0,95 ≤ A ≤ 1,05'));
 assert.equal(JSON.stringify([...registry,...source]),before);
 assert.match(masterRegistryCsv(source,names),/KAK 2026, paragraf/);
});
test('master display preserves local user-entered notes and unknown values',()=>{
 const rows=registryRows([],['IRI'],[],[{id:'local',category:'Parameter mutu',name:'Lokal',createdAt:'old',fields:{keterangan:'Catatan KAK 2026, paragraf 510'}}]);
 const local=rows.find(r=>r.id==='local')!;
 assert.deepEqual(masterDisplaySections(local,new Map()),masterDetailSections(local,new Map()));
});
