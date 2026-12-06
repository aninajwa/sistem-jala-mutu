import type {Obligation} from './notificationEvents';
import {validDate, days} from '../operationalCalendar';

/** Current window, not a replay of historic sends. Only the latest applicable offset is active. */
export function activeReminderStage(o:Obligation,today:string):string|undefined {
 if(o.completed||o.cancelled||o.suspended||!validDate(o.dueDate)||!validDate(today))return;
 if(validDate(o.effectiveFrom)&&today<o.effectiveFrom)return;
 const remaining=days(today,o.dueDate);
 if(remaining<0)return 'overdue';
 if(remaining===0)return 'due';
 const offsets=o.reminderOffsets??(o.kind==='cycle14'?[7]:[30,7]);
 const eligible=offsets.filter(offset=>[30,7].includes(offset)&&remaining<=offset&&
  (offset!==30||(validDate(o.effectiveFrom)&&days(o.effectiveFrom,o.dueDate)>=30)));
 const latest=Math.min(...eligible);
 return Number.isFinite(latest)?`H-${latest}`:undefined;
}

/** Only the source offsets H-30/H-7 or an explicitly configured nonnegative delay. */
export function validEscalationOffset(offset:number):boolean {
 return Number.isSafeInteger(offset)&&(offset>=0||offset===-30||offset===-7);
}
/** A pre-deadline escalation stays relevant until the obligation is resolved. */
export function escalationReached(o:Obligation,today:string,afterDays:number):boolean {
 const stage=activeReminderStage(o,today);
 if(!stage||!validEscalationOffset(afterDays))return false;
 if(afterDays<0){
  const offsets=o.reminderOffsets??(o.kind==='cycle14'?[7]:[30,7]);
  if(!offsets.includes(-afterDays))return false;
  if(afterDays===-30&&(!validDate(o.effectiveFrom)||days(o.effectiveFrom,o.dueDate)<30))return false;
 }
 return days(o.dueDate,today)>=afterDays;
}
