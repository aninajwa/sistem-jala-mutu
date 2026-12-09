import {validDate,jakartaDay} from '../operationalCalendar';
import {eventId, type Obligation, type Target} from './notificationEvents';

/** Evidence contract for a future authoritative workflow adapter. Absence of evidence is not evidence of absence. */
export type FollowUpSnapshot = {
  packageId:string; obligationId:string; dueDate:string; observedAt:string;
  state:'none'|'started'|'unknown'; reference:string;
};
/** Administrative origin only: no technical severity, survey, road or STA inferred. */
export type OverdueCaseRequest = {
  idempotencyKey:string; packageId:string; obligationId:string; originalDueDate:string;
  source:'Notifikasi H+0'; title:string; target:Target; scheduleReference:string;
  followUpReference:string; observedAt:string; existingCaseId?:string;
};
/** Pure planning boundary. Does not persist or open a CorrectionCase. Caller must supply
 * a current, authoritative snapshot and confirmed obligation, and recheck in a transaction. */
export type OverdueScope = 'operational'|'demo';
export function planOverdueCase(o:Obligation, evidence:FollowUpSnapshot|undefined, now:Date, existingKeys:ReadonlySet<string>, scope:OverdueScope='operational'):OverdueCaseRequest|undefined {
  if (!Number.isFinite(now.getTime()) || !validDate(o.dueDate) || !o.reference.trim() || o.completed || o.cancelled || o.suspended || !['cycle14','long-term','correction'].includes(o.kind)) return;
  if (!o.packageId || !o.id || o.target.packageId!==o.packageId || (scope==='demo' ? !/^PAKET-DEMO-/.test(o.packageId) : /^(__|PAKET-(DEMO|QA-))/.test(o.packageId))) return;
  const today=jakartaDay(now);
  if(today<o.dueDate || (o.effectiveFrom!==undefined && (!validDate(o.effectiveFrom)||o.effectiveFrom>today)))return;
  if(!evidence || evidence.state!=='none'||evidence.packageId!==o.packageId||evidence.obligationId!==o.id||evidence.dueDate!==o.dueDate||!evidence.reference.trim())return;
  const observed=new Date(evidence.observedAt);
  if(!Number.isFinite(observed.getTime())||observed>now||jakartaDay(observed)!==today)return;
  const key=eventId('overdue-case',o.packageId,o.id,o.dueDate);
  if(existingKeys.has(key))return;
  // Existing open finding: escalation must link it rather than recursively open cases.
  if(o.kind==='correction' && o.target.module!=='correction')return;
  return {idempotencyKey:key,packageId:o.packageId,obligationId:o.id,originalDueDate:o.dueDate,source:'Notifikasi H+0',title:o.title,target:o.target,scheduleReference:o.reference,followUpReference:evidence.reference,observedAt:evidence.observedAt,...(o.kind==='correction'&&o.target.module==='correction'?{existingCaseId:o.target.caseId}:{})};
}
