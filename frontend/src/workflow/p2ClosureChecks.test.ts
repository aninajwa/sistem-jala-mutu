import test from 'node:test';import assert from 'node:assert/strict';
import {personnelRoleRequirement,personnelQualificationChecks,summarizePersonnelChecks} from './personnelQualification';
import {technicalFields} from './ba/technicalMapping';import {BA_TEMPLATES} from './ba/baTemplateModel';
import {createDemoWorkflow} from './demoScenario';
test('P2 KAK distinguishes leader, K3, assistants and field support',()=>{
 assert.match(personnelRoleRequirement('IRI','leader').experience,/5 tahun/);
 assert.match(personnelRoleRequirement('IRI','safety').experience,/1 tahun/);
 assert.match(personnelRoleRequirement('Lereng','assistant').education,/Geologi/);
 assert.match(personnelRoleRequirement('Jembatan','assistant').experience,/pemeriksaan jembatan/);
 assert.match(personnelRoleRequirement('IRI','geodesy').education,/Geodesi/);
 assert.match(personnelRoleRequirement('PCI','support').training!,/internal Penyedia/);
});
test('P2 BA does not confuse acquisition year, survey checklist or package approval with tool results',()=>{
 const state=createDemoWorkflow('complete'),template=BA_TEMPLATES.find(t=>t.id==='kalibrasi')!;
 const record=state.calibrations[0];assert.ok(record);record.surveyType='IRI';record.year=2025;state.calibrationChecklist.IRI=true;state.productionApproval='Disetujui';
 const fields=technicalFields(template,state,'IRI',{start:'',end:''});
 for(const field of template.fields.filter(f=>/3\.1/.test(f.section??'')&&f.label.toLowerCase()==='tahun'||/6\.1 Hasil Kalibrasi/.test(f.section??'')&&f.label.toLowerCase()==='status'||/6\.3 Kesimpulan/.test(f.section??'')))assert.equal(fields[field.id],undefined);
});

test('P2 qualification summary depends on checked role requirements, not uploaded file or selected role alone',()=>{
 assert.deepEqual(summarizePersonnelChecks('IRI','expert',{}),{qualification:false,training:false});
 assert.deepEqual(summarizePersonnelChecks('IRI','expert',{education:true,credential:true,experience:true,training:true}),{qualification:true,training:true});
 assert.deepEqual(summarizePersonnelChecks('Jembatan','expert',{education:true,credential:true,experience:true,training:true}),{qualification:false,training:true});
 assert.deepEqual(summarizePersonnelChecks('IRI','safety',{education:true,credential:true,experience:true}),{qualification:true,training:null});
 assert.deepEqual(personnelQualificationChecks('PCI','support').map(x=>x.id),['training']);
 assert.deepEqual(summarizePersonnelChecks('PCI','support',{training:true}),{qualification:null,training:true});
});

import {evaluateProductionTest} from './model';
import {withProductionReferences} from './testing/productionFixture';
test('P2 bridge trial requires distinct objects and whole span count',()=>{
 const s=withProductionReferences(createDemoWorkflow('complete'));const t=s.productionTests.Jembatan;const d=t.productionDetails!;
 assert.equal(evaluateProductionTest('Jembatan',t).checks.find(c=>c.label==='Tiga objek jembatan berbeda')?.pass,true);
 d.bridgeSample2Id=d.bridgeSample1Id;assert.equal(evaluateProductionTest('Jembatan',t).checks.find(c=>c.label==='Tiga objek jembatan berbeda')?.pass,false);
 d.bridgeSample1Spans=2.5;assert.equal(evaluateProductionTest('Jembatan',t).checks.find(c=>c.label.includes('Sampel 1 inventarisasi'))?.pass,false);
});
test('P2 traffic trial distinguishes blank counts and explicit zero',()=>{
 const s=withProductionReferences(createDemoWorkflow('complete'));const t=s.productionTests['Lalu Lintas'];const d=t.productionDetails!;
 const valid=()=>evaluateProductionTest('Lalu Lintas',t).checks.find(c=>c.label==='Data pencacahan kendaraan valid')?.pass;
 d.busCount=0;assert.equal(valid(),true);d.busCount='';assert.equal(valid(),false);d.busCount=1.5;assert.equal(valid(),false);
});
