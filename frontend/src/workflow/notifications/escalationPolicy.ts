import {BALAI,CENTRE,operationalPackage,type Member,type EscalationRule,type NotificationConfig,type Obligation} from './notificationEvents';
import type {OperationalWorkflowState} from '../model';
import {escalationReached,validEscalationOffset} from './reminderPolicy';

/** Levels describe an explicit appointment, never an inferred managerial hierarchy. */
export function escalationMember(r:EscalationRule,s:OperationalWorkflowState,c:NotificationConfig):Member|undefined {
 if(!operationalPackage(s)||!r.enabled||r.packageId!==s.project.id||!r.reference?.trim()||!validEscalationOffset(r.afterDays))return;
 const m=c.members.find(m=>m.id===r.recipientId&&m.active);
 if(!m||![BALAI,CENTRE].includes(m.role)||!m.assignments.some(a=>a.packageId===s.project.id&&a.balai===s.project.balai&&a.duties.includes('supervise')))return;
 if(r.level!==undefined&&(![1,2,3].includes(r.level)||m.role!==(r.level===3?CENTRE:BALAI)))return;
 return m;
}
export function escalationKey(r:EscalationRule){return JSON.stringify([r.packageId,r.obligationKind,r.recipientId]);}
/** One active escalation per recipient and obligation; no inferred interval. */
export function activeEscalations(o:Obligation,s:OperationalWorkflowState,c:NotificationConfig,today:string){
 const found=new Map<string,{rule:EscalationRule;member:Member}>();
 for(const r of c.escalations){if(r.packageId!==o.packageId||r.obligationKind!==o.kind||!escalationReached(o,today,r.afterDays))continue;
  const member=escalationMember(r,s,c);if(!member)continue;
  const previous=found.get(member.id);
  if(!previous||r.afterDays<previous.rule.afterDays||(r.afterDays===previous.rule.afterDays&&r.id<previous.rule.id))found.set(member.id,{rule:r,member});
 }
 return [...found.values()];
}
