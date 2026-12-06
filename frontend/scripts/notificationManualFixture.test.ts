import {calibrationSubjectEvidenceReady} from '../src/workflow/calibrationReview';
import test from 'node:test';
import assert from 'node:assert/strict';
import {notificationManualFixture} from './notificationManualFixture';
import {currentTasks} from '../src/workflow/notifications/currentTasks';
import {correctionTasks} from '../src/workflow/notifications/correctionTasks';
import {obligationsFor,reminderEvents} from '../src/workflow/notifications/notificationSchedule';
import {workflowEvents,recipients} from '../src/workflow/notifications/notificationRules';
import {projectWorkflow,PROVIDER,BALAI,CENTRE} from '../src/workflow/notifications/notificationEvents';
import {accessibleAgenda} from '../src/workflow/notifications/notificationService';
import type {Principal} from '../src/workflow/repository/contracts';
import type {BaVersion} from '../src/workflow/ba/documentRepository';
const at=new Date('2026-11-29T12:00:00Z');
test('manual fixtures use real workflow queues and authorized role-specific agenda',()=>{
 const {store,config,submitted,returned}=notificationManualFixture(at);
 const principal=(i:number):Principal=>({id:`local:${config.members[i].role}`,role:config.members[i].role,source:'local-test',packageIds:Object.keys(store.packages),balaiIds:[]});
 const v={actor:PROVIDER,status:'submitted-local',version:1} as BaVersion;
 const docs=[{identity:submitted,versions:[v]},{identity:returned,versions:[v,{...v,actor:BALAI,status:'revision-requested-local',version:2} as BaVersion]}];
 const p=currentTasks(store.packages,config,principal(0),docs),b=currentTasks(store.packages,config,principal(1),docs),d=currentTasks(store.packages,config,principal(2),docs);
 assert.ok(p.some(t=>t.title.includes('Tanggapi pemeriksaan kalibrasi')));
 assert.ok(p.some(t=>t.category==='Dokumen Mutu'&&t.status==='Perlu revisi'));
 assert.ok(b.some(t=>t.title.includes('Persiapan menunggu')));
 assert.ok(b.some(t=>t.category==='Dokumen Mutu'&&t.status==='Menunggu pemeriksaan'));
 assert.ok(d.some(t=>t.target.module==='workflow'&&t.target.auditLevel===3));
 assert.ok(correctionTasks(store.packages,config,principal(1)).some(t=>t.caseId==='KOR-UJI-01'));
 assert.equal(currentTasks(store.packages,config,principal(3),docs).length,0);
 assert.ok(accessibleAgenda(store.packages,config,principal(0)).length>=2);
 assert.ok(accessibleAgenda(store.packages,config,principal(1)).length>=2);
 assert.ok(accessibleAgenda(store.packages,config,principal(2)).some(o=>o.kind==='appointment'));
 assert.equal(accessibleAgenda(store.packages,config,principal(3)).length,0);
});
test('manual fixture generates real transition events and H-30/H-7 escalation without seeding inbox',()=>{
 const {before,store,config}=notificationManualFixture(at);
 const notices=Object.values(store.packages).flatMap(s=>workflowEvents(projectWorkflow(before.packages[s.project.id]),s,1,at.toISOString()));
 assert.ok(notices.some(e=>e.type==='workflow.submitted'&&e.recipientRole===BALAI));
 assert.ok(notices.some(e=>e.type==='workflow.returned'&&e.recipientRole===PROVIDER));
 assert.ok(notices.some(e=>e.type==='audit.ready'&&e.recipientRole===CENTRE));
 const reminders=obligationsFor(store.packages,config).flatMap(o=>reminderEvents(o,store.packages[o.packageId],config,'2026-11-29',at.toISOString()));
 assert.ok(reminders.some(e=>e.type==='H-7'&&e.recipientRole===PROVIDER));
 assert.ok(reminders.some(e=>e.type==='H-30'&&e.recipientRole===PROVIDER));
 assert.ok(reminders.some(e=>e.type==='escalation'&&e.recipientRole===CENTRE&&recipients(e,store.packages[e.packageId],config).length===1));
 assert.ok(reminders.some(e=>e.type==='escalation'&&e.recipientRole===BALAI&&recipients(e,store.packages[e.packageId],config).length===1));
});
test('explicit agenda is visible only to its assigned recipient and invalidated on reassignment',()=>{
 const {store,config}=notificationManualFixture(at);
 const a=config.appointments![0];
 const principal=(i:number):Principal=>({id:`local:${config.members[i].role}`,role:config.members[i].role,source:'local-test',packageIds:Object.keys(store.packages),balaiIds:[]});
 assert.ok(accessibleAgenda(store.packages,config,principal(2)).some(o=>o.kind==='appointment'));
 assert.ok(!accessibleAgenda(store.packages,config,principal(1)).some(o=>o.kind==='appointment'));
 config.members[2].active=false;
 assert.ok(!obligationsFor(store.packages,config).some(o=>o.kind==='appointment'&&o.packageId===a.packageId));
});


test('manual fixture Balai queue contains distinct package/survey/section targets with current evidence',()=>{
 const {store,config,submitted,returned}=notificationManualFixture(at);
 const p:Principal={id:`local:${BALAI}`,role:BALAI,source:'local-test',packageIds:Object.keys(store.packages),balaiIds:[]};
 const v={actor:PROVIDER,status:'submitted-local',version:1} as BaVersion;
 const docs=[{identity:submitted,versions:[v]},{identity:returned,versions:[v,{...v,actor:BALAI,status:'revision-requested-local',version:2} as BaVersion]}];
 const tasks=currentTasks(store.packages,config,p,docs);
 const combined=[...tasks,...correctionTasks(store.packages,config,p)];
 assert.equal(new Set(combined.map(t=>t.id)).size,combined.length);
 console.log('Manual Balai combined workflow and correction tasks:',combined.length);
 const calibration=tasks.filter(t=>t.target.module==='workflow'&&t.target.calibrationSubject);
 assert.ok(calibration.length>0);
 assert.equal(new Set(tasks.map(t=>t.id)).size,tasks.length);
 assert.equal(new Set(calibration.map(t=>JSON.stringify(t.target))).size,calibration.length);
 for(const t of calibration){if(t.target.module!=='workflow'||!t.target.survey||!t.target.calibrationSubject)throw new Error('Incomplete target');
  const state=store.packages[t.packageId];assert.ok(state.project.surveyTypes.includes(t.target.survey));
  if(t.status==='Belum diperiksa'||t.status==='Data berubah')assert.ok(calibrationSubjectEvidenceReady(state,t.target.survey,t.target.calibrationSubject));
 }
 console.log('Manual Balai base tasks:',tasks.length,'calibration tasks:',calibration.length);
});
