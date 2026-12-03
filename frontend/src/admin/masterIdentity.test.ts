import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {buildMasterReferences} from './masterReference';
import {registryRows,validateMasterEntry,type MasterEntry} from './masterRegistry';
import {createAccountDraft,parseAccountDrafts,validateProposalReferences} from './accountDrafts';
import {validateAssignmentConsistency} from './assignmentConsistency';
const balais=['Balai Sumatera Utara','Balai Jawa Barat','Balai Kalimantan Timur','Balai Sulawesi Selatan','Balai Nusa Tenggara'];
const surveys=['IRI','PCI','Lendutan','Jembatan','Lereng','Drainase','Lalu Lintas','RNI'];
test('all 13 baseline IDs stay identical after reorder, subset or insertion',()=>{
 const base=buildMasterReferences(balais,surveys,[]);
 for(const [names,category] of [[balais,'Balai & wilayah'],[surveys,'Jenis survei']] as const){
  names.forEach((name,index)=>assert.equal(base.find(r=>r.name===name)?.id,`BUILTIN-${category}-${index}`));
 }
 const reordered=buildMasterReferences(['Balai Baru',...balais.slice().reverse()],['Survei Baru',...surveys.slice().reverse()],[]);
 for(const r of base)assert.equal(reordered.find(x=>x.name===r.name)?.id,r.id);
 assert.equal(buildMasterReferences([balais[4]],[surveys[7]],[])[0].id,'BUILTIN-Balai & wilayah-4');
 assert.equal(buildMasterReferences([balais[4]],[surveys[7]],[])[1].id,'BUILTIN-Jenis survei-7');
 assert.equal(new Set(reordered.map(r=>r.id)).size,reordered.length);
});
test('local references and unknown survey IDs are preserved; unknown ID cannot validate as another survey',()=>{
 const entries:MasterEntry[]=[{id:'alat-local',category:'Alat survei',name:'Laser',fields:{surveyId:'BUILTIN-Jenis survei-1',nomorSeri:'001'},createdAt:'old'},{id:'param-local',category:'Parameter mutu',name:'CV',fields:{surveyId:'unknown-survey',kodeParameter:'CV'},createdAt:'old'}];
 const raw=JSON.stringify(entries);
 const rows=registryRows(balais,surveys.slice().reverse(),[],entries);
 assert.equal(rows.find(r=>r.id==='alat-local')?.fields.surveyId,rows.find(r=>r.name==='PCI')?.id);
 assert.equal(rows.find(r=>r.id==='param-local')?.fields.surveyId,'unknown-survey');
 assert.ok(validateMasterEntry('Parameter mutu',{name:'CV',surveyId:'unknown-survey',kodeParameter:'CV'},rows).some(s=>s.includes('jenis survei')));
 assert.equal(JSON.stringify(entries),raw);
});
test('old account draft scope and personnel remain valid and do not become active accounts',()=>{
 const draft=createAccountDraft({username:'uji',email:'uji@example.invalid',organization:balais[1],personnelRef:'person-local',assignments:[{role:'PIC Balai / Pengguna Jasa',scopeType:'balai',scopeRef:'BUILTIN-Balai & wilayah-1'},{role:'PIC Balai / Pengguna Jasa',scopeType:'paket',scopeRef:'BUILTIN-Balai & wilayah-0'}]},[],'draft-old','old');
 const raw=JSON.stringify([draft]);const read=parseAccountDrafts(raw)[0];
 const refs=buildMasterReferences(balais.slice().reverse(),surveys,[]).filter(r=>r.category==='Balai & wilayah');
 const packages=[{id:'BUILTIN-Balai & wilayah-0',contractor:'PT Uji',balai:balais[1]}];
 assert.equal(validateProposalReferences(read,{balai:refs.map(r=>r.id),paket:packages.map(p=>p.id),personnel:['person-local']}),null);
 assert.equal(validateAssignmentConsistency(read,{balais:refs,packages,personnel:[{id:'person-local',organization:balais[1]}]}),null);
 assert.deepEqual(read,draft);
 assert.equal('active' in read,false);
 assert.ok(validateProposalReferences(read,{balai:[],paket:packages.map(p=>p.id),personnel:['person-local']}));
 assert.equal(JSON.stringify([read]),raw);
});
test('legacy document rows with identical names but distinct IDs stay visible',()=>{
 const rows=buildMasterReferences([],[],[{id:'D1',nama:'Nama Sama',kategori:'Personel',status:'Aktif'},{id:'D2',nama:'Nama Sama',kategori:'Personel',status:'Aktif'}]);
 assert.deepEqual(rows.map(r=>r.id),['D1','D2']);
});

import {resolveMasterReference,masterReferenceLookup,MASTER_INTERNAL_ALIASES} from './masterReference';
import {proposalBalaiAliasError,proposalBalaiLookup} from './assignmentConsistency';
test('all 13 handover aliases resolve to frozen identities without migration or fake official codes',()=>{const rows=registryRows(balais,surveys,[],[]);for(const [alias,id] of Object.entries(MASTER_INTERNAL_ALIASES)){const original=rows.find(r=>r.id===id)!;assert.equal(resolveMasterReference(rows,alias,original.category)?.id,id);assert.equal(masterReferenceLookup(rows,original.category).get(alias)?.name,original.name);}assert.equal(resolveMasterReference(rows,'SRV-IRI','Balai & wilayah'),undefined);assert.equal(resolveMasterReference(rows,'unknown','Jenis survei'),undefined)});
test('alias collision is not silently redirected to either survey',()=>{const rows=registryRows(balais,surveys,[{id:'SRV-IRI',nama:'Survei Lain',kategori:'Jenis survei',status:'Aktif'}],[]);assert.equal(resolveMasterReference(rows,'SRV-IRI','Jenis survei'),undefined);assert.equal(resolveMasterReference(rows,'BUILTIN-Jenis survei-0','Jenis survei')?.name,'IRI');assert.equal(masterReferenceLookup(rows,'Jenis survei').has('SRV-IRI'),false)});
test('parameter duplicate validation respects equivalent alias IDs and does not rewrite legacy records',()=>{const p:MasterEntry={id:'p',category:'Parameter mutu',name:'CV',fields:{surveyId:'SRV-IRI',kodeParameter:'CV'},createdAt:'old'};const rows=registryRows([],surveys,[],[p]);assert.ok(validateMasterEntry('Parameter mutu',{name:'CV lainnya',surveyId:'BUILTIN-Jenis survei-0',kodeParameter:'CV'},rows).some(v=>v.includes('Kode parameter')));assert.equal(p.fields.surveyId,'SRV-IRI')});
test('proposal alias cannot duplicate a Balai or grant access; stored alias remains unchanged',()=>{const rows=registryRows(balais,surveys,[],[]),lookup=proposalBalaiLookup(rows);const input={username:'alias.uji',email:'alias@example.invalid',organization:balais[1],assignments:[{role:'PIC Balai / Pengguna Jasa' as const,scopeType:'balai' as const,scopeRef:'BAL-JABAR'}]};assert.equal(proposalBalaiAliasError(input,lookup),null);assert.ok(proposalBalaiAliasError({...input,assignments:[...input.assignments,{...input.assignments[0],scopeRef:'BUILTIN-Balai & wilayah-1'}]},lookup));const saved=createAccountDraft(input,[],'d','now');assert.equal(saved.assignments[0].scopeRef,'BAL-JABAR');assert.equal('active' in saved,false);assert.ok(proposalBalaiAliasError({...input,assignments:[{...input.assignments[0],scopeRef:'unknown'}]},lookup))});
