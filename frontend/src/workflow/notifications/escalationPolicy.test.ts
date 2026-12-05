import test from 'node:test';
import assert from 'node:assert/strict';
import {BALAI,CENTRE,emptyConfig,type Obligation,type EscalationRule,type Member} from './notificationEvents';
import type {OperationalWorkflowState} from '../model';
import {activeEscalations,escalationMember,escalationKey} from './escalationPolicy';
const s={project:{id:'P',balai:'B'}} as OperationalWorkflowState;
const member=(role:Member['role'],id:string):Member=>({id,name:id,role,active:true,assignments:[{packageId:'P',balai:'B',duties:['supervise']}]});
const rule:EscalationRule={id:'r',enabled:true,packageId:'P',obligationKind:'cycle14',afterDays:0,recipientId:'b',reference:'fixture',level:1};
const o:Obligation={id:'o',packageId:'P',kind:'cycle14',title:'fixture',dueDate:'2026-12-01',completed:false,cancelled:false,role:BALAI,duty:'review',subject:{kind:'period',id:'1'},target:{module:'workflow',packageId:'P',selection:'fixture'},reference:'fixture'};
const cfg=()=>({...emptyConfig(),members:[member(BALAI,'b'),member(CENTRE,'p'),member('Admin','a')],escalations:[rule]});
test('explicit levels enforce Balai versus Pusat and exclude Admin',()=>{const c=cfg();assert.equal(escalationMember(rule,s,c)?.id,'b');assert.equal(escalationMember({...rule,level:2},s,c)?.id,'b');assert.equal(escalationMember({...rule,level:3},s,c),undefined);assert.equal(escalationMember({...rule,level:3,recipientId:'p'},s,c)?.id,'p');assert.equal(escalationMember({...rule,recipientId:'a',level:undefined},s,c),undefined);});
test('runtime rejects revoked, wrong Balai and missing reference',()=>{const c=cfg();c.members[0].active=false;assert.equal(escalationMember(rule,s,c),undefined);c.members[0].active=true;c.members[0].assignments[0].balai='Other';assert.equal(escalationMember(rule,s,c),undefined);assert.equal(escalationMember({...rule,reference:''},s,c),undefined);});
test('duplicate rules collapse to one stable recipient even with different IDs',()=>{const c=cfg();c.escalations=[{...rule,id:'z'},{...rule,id:'a'}];assert.equal(escalationKey(c.escalations[0]),escalationKey(c.escalations[1]));assert.deepEqual(activeEscalations(o,s,c,o.dueDate).map(x=>x.rule.id),['a']);assert.equal(activeEscalations(o,s,c,'2026-11-30').length,0);assert.equal(activeEscalations({...o,suspended:true},s,c,o.dueDate).length,0);});

test('demo package cannot receive configured operational escalation',()=>{const demo={project:{id:'PAKET-DEMO-1',balai:'B'}} as OperationalWorkflowState;const c=cfg();c.members[0].assignments[0].packageId=demo.project.id;assert.equal(escalationMember({...rule,packageId:demo.project.id},demo,c),undefined);});
