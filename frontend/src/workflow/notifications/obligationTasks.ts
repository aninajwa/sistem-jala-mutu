import {appointmentTargetKey} from './appointmentPolicy';
import type {OperationalWorkflowState} from '../model';
import type {Principal} from '../repository/contracts';
import {eventId, type NotificationConfig, type Obligation} from './notificationEvents';
import {assigned,viewerMember} from './notificationRules';
import {obligationsFor} from './notificationSchedule';
import {activeReminderStage} from './reminderPolicy';
import type {CurrentTask} from './currentTasks';

/** Current scheduled work is independent of inbox delivery. Existing correction
 * cases have their own queue, and supervisors are not obligation owners. */
export function obligationTasks(packages:Record<string,OperationalWorkflowState>,cfg:NotificationConfig,p:Principal,today:string,existing:CurrentTask[]=[]): (CurrentTask & {obligation:Obligation})[] {
 const member=viewerMember(cfg,p);if(!member||p.role==='Admin')return [];
 const result=new Map<string,CurrentTask & {obligation:Obligation}>();
 for(const o of obligationsFor(packages,cfg)){
  const s=packages[o.packageId];if(!s||!p.packageIds.includes(o.packageId)||o.kind==='correction'||(o.explicitRecipientId&&o.explicitRecipientId!==member.id)||!assigned(member,s,o.role,o.duty))continue;
  const stage=activeReminderStage(o,today);if(!stage)continue;
  // Period review and the corresponding cycle obligation share the same work target.
  if(o.kind==='cycle14'&&existing.some(t=>t.target.module==='workflow'&&o.target.module==='workflow'&&t.packageId===o.packageId&&t.target.selection===o.target.selection&&t.target.period===o.target.period))continue;
  if(o.kind==='appointment'&&existing.some(t=>appointmentTargetKey(t.target)===appointmentTargetKey(o.target)))continue;
  const id=eventId('current-obligation',o.packageId,o.id);
  result.set(id,{id,packageId:o.packageId,title:o.title,status:stage==='overdue'?'Terlambat':stage==='due'?'Jatuh tempo hari ini':stage,category:'Jadwal & Pengingat',target:o.target,obligation:o});
 }
 return [...result.values()];
}
