import type {OperationalWorkflowState} from '../model';
import {BALAI,CENTRE,operationalPackage,type Appointment,type Member,type Target,type NotificationConfig} from './notificationEvents';
import {validDate,days} from '../operationalCalendar';
/** Configures an already assigned, confirmed inspection; never grants permissions. */
export function appointmentMembers(a:Pick<Appointment,'packageId'|'role'|'duty'>,s:OperationalWorkflowState|undefined,cfg:NotificationConfig):Member[]{
 if(!s||!operationalPackage(s)||s.project.id!==a.packageId)return [];
 return cfg.members.filter(m=>m.active&&m.role===a.role&&m.role!=='Admin'&&m.assignments.some(x=>x.packageId===s.project.id&&x.balai===s.project.balai&&x.duties.includes(a.duty)));
}
export function validExplicitAppointment(a:Appointment,s:OperationalWorkflowState|undefined,cfg:NotificationConfig){
 if(a.recipientId===undefined)return true; // Existing role-scoped entries remain readable.
 if(typeof a.recipientId!=='string'||!a.recipientId.trim()||!appointmentMembers(a,s,cfg).some(m=>m.id===a.recipientId))return false;
 if(!s||a.target.module!=='workflow')return false;
 return appointmentOptions(s).some(x=>x.role===a.role&&x.duty===a.duty&&appointmentTargetKey(x.target)===appointmentTargetKey(a.target));
}
export const appointmentTargetKey=(t:Target)=>JSON.stringify(t.module==='workflow'?[t.module,t.packageId,t.selection,t.period??null,t.auditLevel??null,t.survey??null,t.calibrationSubject??null]:t.module==='correction'?[t.module,t.packageId,t.caseId]:[t.module,t.packageId,t.identity]);
export const appointmentIdentity=(a:Appointment)=>JSON.stringify([a.packageId,a.date,a.recipientId,appointmentTargetKey(a.target)]);
/** Only supported inspection objects. The date is never inferred by this list. */
export function appointmentOptions(s:OperationalWorkflowState):Pick<Appointment,'title'|'role'|'duty'|'target'>[]{
 const packageId=s.project.id;
 const periods=new Set<number>([s.activeCyclePeriod??1,...Object.keys(s.cycleHistory??{}).map(Number)]);
 const {surveyStartDate:start,surveyEndDate:end}=s.project;
 if(validDate(start)&&validDate(end)&&end>=start&&days(start,end)<=3660){for(let i=1;i<=Math.ceil((days(start,end)+1)/14);i++)periods.add(i);}
 const periodOptions=[...periods].filter(n=>Number.isSafeInteger(n)&&n>0).sort((a,b)=>a-b).map(period=>({title:`Verifikasi bersama · periode ${period}`,role:BALAI,duty:'review' as const,target:{module:'workflow' as const,packageId,selection:'/verification:Verval 14 hari',period}}));
 const staged=s.project.surveyTypes.map(survey=>({title:`V&V bertahap · ${survey}`,role:BALAI,duty:'review' as const,target:{module:'workflow' as const,packageId,selection:'/entry:Gerbang RNI/LRS',survey}}));
 return [...periodOptions,...staged,{title:'Pemeriksaan Audit Tingkat 2',role:BALAI,duty:'audit',target:{module:'workflow',packageId,selection:'/verification:Audit tingkat 1–3',auditLevel:2}},{title:'Pemeriksaan Audit Tingkat 3',role:CENTRE,duty:'audit',target:{module:'workflow',packageId,selection:'/verification:Audit tingkat 1–3',auditLevel:3}}];
}
