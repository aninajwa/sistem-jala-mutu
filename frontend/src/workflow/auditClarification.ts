import type {AuditClarification,AuditLevel,OperationalWorkflowState,WorkflowRole} from './model';
import {auditPackagePrepared,auditReviewEligibility} from './auditReviewEligibility';
export const CLARIFICATION_RESPONSE_ACTION='Kirim tanggapan klarifikasi audit';
export const clarificationAuditor=(level:2|3):WorkflowRole=>level===2?'PIC Balai / Pengguna Jasa':'Direktorat / Pusat';
// KAK 2026, Audit oleh Pengguna Jasa / Audit oleh Direktorat (before 11.10.6).
export const clarificationRespondent=(level:2|3):WorkflowRole=>level===2?'Penyedia Jasa / Ketua Tim':'PIC Balai / Pengguna Jasa';
const eq=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const iso=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const text=(v:unknown):v is string=>typeof v==='string'&&!!v.trim()&&v===v.trim();
export function activeClarification(a:AuditLevel):AuditClarification|undefined{return a.status==='Klarifikasi'&&a.level!==1?a.clarifications?.at(-1):undefined;}
export function clarificationReady(s:OperationalWorkflowState,level:2|3){return auditReviewEligibility(s,level,auditPackagePrepared(s)).canStart;}
export function requestAuditClarification(s:OperationalWorkflowState,level:2|3,note:string,id:string,at:string):AuditClarification[]|undefined {
 const a=s.audits[level-1],old=a.clarifications??[],current=activeClarification(a);
 if(s.role!==clarificationAuditor(level)||!clarificationReady(s,level)||!text(note)||!text(id)||!iso(at)||old.some(x=>x.id===id))return;
 if(current&&!current.response&&current.note===note)return old;
 return [...old,{id,requestedAt:at,note}];
}
export function respondAuditClarification(s:OperationalWorkflowState,level:2|3,id:string,note:string,reference:string,at:string):OperationalWorkflowState|undefined {
 const a=s.audits[level-1],request=activeClarification(a);
 if(s.role!==clarificationRespondent(level)||!clarificationReady(s,level)||!request||request.id!==id||request.response||!text(note)||!text(reference)||!iso(at)||at<request.requestedAt)return;
 const entries=a.clarifications!.map(x=>x.id===id?{...x,response:{note,reference,respondedAt:at,actor:s.role}}:x);
 return {...s,audits:s.audits.map((x,i)=>i===level-1?{...x,clarifications:entries}:x) as OperationalWorkflowState['audits']};
}
/** Validate only changes to request/response records; ordinary audit authority is enforced separately. */
export function clarificationMutation(before:OperationalWorkflowState,after:OperationalWorkflowState):{kind:'unchanged'|'request'|'response'|'invalid';expected?:OperationalWorkflowState;level?:2|3} {
 const changed=before.audits.map((a,i)=>eq(a.clarifications??[],after.audits[i].clarifications??[])?-1:i).filter(i=>i>=0);
 if(!changed.length)return {kind:'unchanged'};
 if(changed.length!==1||changed[0]===0)return {kind:'invalid'};
 const level=(changed[0]+1) as 2|3, a=before.audits[level-1],b=after.audits[level-1],entries=b.clarifications??[],last=entries.at(-1);
 if(!last)return {kind:'invalid'};
 const old=a.clarifications??[];
 if(entries.length===old.length+1&&!last.response&&b.status==='Klarifikasi'&&b.decisionNote.trim()===last.note){
  const expected=requestAuditClarification(before,level,last.note,last.id,last.requestedAt);
  if(expected&&eq(expected,entries))return {kind:'request',level};
 }
 const r=last.response;
 if(r&&entries.length===old.length){const expected=respondAuditClarification(before,level,last.id,r.note,r.reference,r.respondedAt);if(expected&&eq(expected.audits[level-1].clarifications,entries))return {kind:'response',expected,level};}
 return {kind:'invalid'};
}
