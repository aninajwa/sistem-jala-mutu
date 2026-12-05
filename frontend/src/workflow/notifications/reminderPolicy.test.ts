import test from 'node:test';
import assert from 'node:assert/strict';
import {activeReminderStage,escalationReached} from './reminderPolicy';
import type {Obligation} from './notificationEvents';
const o:Obligation={id:'T1',packageId:'PK-TEST',title:'Termin 1',kind:'long-term',dueDate:'2026-12-01',effectiveFrom:'2026-11-01',completed:false,cancelled:false,role:'Penyedia Jasa / Ketua Tim',duty:'lead',subject:{kind:'submission',id:'T1'},target:{module:'workflow',packageId:'PK-TEST',selection:'test'},reference:'Fixture pengujian'};
test('window catch-up returns only the current stage and respects effective date',()=>{
 for(const [day,want] of [['2026-10-31',undefined],['2026-11-01','H-30'],['2026-11-05','H-30'],['2026-11-24','H-7'],['2026-11-30','H-7'],['2026-12-01','due'],['2026-12-02','overdue']] as const)assert.equal(activeReminderStage(o,day),want);
});
test('completed, cancelled or awaiting review cannot generate reminders',()=>{
 for(const patch of [{completed:true},{cancelled:true},{suspended:true}])assert.equal(activeReminderStage({...o,...patch},'2026-12-01'),undefined);
});
test('H30 needs effective date; H1 is not an authorized offset; short cycles skip H30',()=>{
 assert.equal(activeReminderStage({...o,effectiveFrom:undefined},'2026-11-05'),undefined);
 assert.equal(activeReminderStage({...o,kind:'cycle14'},'2026-11-05'),undefined);
 assert.equal(activeReminderStage({...o,reminderOffsets:[1]},'2026-11-30'),undefined);
});
test('explicit escalation at H+0 or later; no escalation on suspended case',()=>{
 assert.equal(escalationReached(o,'2026-12-01',0),true);
 assert.equal(escalationReached(o,'2026-12-01',1),false);
 assert.equal(escalationReached(o,'2026-12-02',1),true);
 assert.equal(escalationReached({...o,suspended:true},'2026-12-02',0),false);
});

test('configured predeadline escalation respects offsets, effective date and completion',()=>{
 assert.equal(escalationReached(o,'2026-10-31',-30),false);
 assert.equal(escalationReached(o,'2026-11-01',-30),true);
 assert.equal(escalationReached(o,'2026-11-23',-7),false);
 assert.equal(escalationReached(o,'2026-11-24',-7),true);
 assert.equal(escalationReached(o,'2026-11-30',-1),false);
 assert.equal(escalationReached({...o,kind:'cycle14'},'2026-11-24',-30),false);
 assert.equal(escalationReached({...o,effectiveFrom:undefined},'2026-12-01',-30),false);
 assert.equal(escalationReached({...o,completed:true},'2026-12-01',-7),false);
});
