import {validExplicitAppointment} from './appointmentPolicy';
import {CALIBRATION_REVIEW_SUBJECTS} from '../calibrationReview';
import type {OperationalWorkflowState} from '../model';
import {BALAI,PROVIDER,eventId,operationalPackage,documentIdentityAvailable,type Target,type NotificationConfig,type Obligation,type NoticeEvent} from './notificationEvents';
import {SELECTION} from './notificationRules';
import {validDate, days, addDays} from '../operationalCalendar';
import {activeReminderStage} from './reminderPolicy';
import {activeEscalations} from './escalationPolicy';
export {validDate, days, addDays, jakartaDay} from '../operationalCalendar';
/** Dates are read from the actual entity, never from simulationDate or a diagram's example year. */
export function sourceObligations(s:OperationalWorkflowState):Obligation[]{
 if(!operationalPackage(s))return [];const pkg=s.project.id,out:Obligation[]=[];
 const start=s.project.surveyStartDate,end=s.project.surveyEndDate;
 if(validDate(start)&&validDate(end)&&end>=start&&days(start,end)<=3660){
  for(let n=1,from=start;from<=end;n++,from=addDays(from,14)){const due=addDays(from,13)>end?end:addDays(from,13),c=n===(s.activeCyclePeriod??1)?s.cycle:s.cycleHistory?.[String(n)];out.push({id:`${pkg}:cycle:${n}`,packageId:pkg,title:`Verifikasi dan validasi internal Penyedia Jasa · periode ${n}`,kind:'cycle14',dueDate:due,completed:!!c?.periodCompleted,cancelled:false,role:PROVIDER,duty:'lead',subject:{kind:'period',id:String(n),period:n},target:{module:'workflow',packageId:pkg,selection:SELECTION.period,period:n},reference:`project.surveyStartDate/surveyEndDate; periode ${n}`});}
 }
 for(const t of s.acceptance.terms)if(validDate(t.dueDate))out.push({id:`${pkg}:term:${t.id}`,packageId:pkg,title:`Termin ${t.id}`,kind:'long-term',dueDate:t.dueDate,completed:t.complete,cancelled:false,role:PROVIDER,duty:'lead',subject:{kind:'submission',id:t.id},target:{module:'workflow',packageId:pkg,selection:SELECTION.acceptance},reference:`acceptance.terms.${t.id}.dueDate`});
 for(const c of s.corrections)if(validDate(c.dueDate))out.push({id:`${pkg}:case:${c.id}`,packageId:pkg,title:`Tindak lanjut ${c.id}`,kind:'correction',dueDate:c.dueDate,completed:c.status==='Ditutup',cancelled:false,suspended:['Menunggu Persetujuan','Dilaksanakan'].includes(c.status)||(c.status==='Verifikasi Ulang'&&c.retest!=='Gagal'),role:PROVIDER,duty:'lead',subject:{kind:'correction',id:c.id},target:{module:'correction',packageId:pkg,caseId:c.id},reference:`corrections.${c.id}.dueDate`});
 for(const c of s.calibrations)if(validDate(c.dueDate))out.push({id:`${pkg}:calibration:${c.id}`,packageId:pkg,title:`Masa berlaku kalibrasi ${c.equipment}`,kind:'calibration',dueDate:c.dueDate,reminderOffsets:c.calibrationKind==='Referensi tahunan'?[30,7]:[7],completed:s.acceptance.finalAcceptance,cancelled:false,role:PROVIDER,duty:'lead',subject:{kind:'production',id:c.id},target:{module:'workflow',packageId:pkg,selection:SELECTION.calibration},reference:`calibrations.${c.id}.dueDate`});
 return out;
}
export function obligationsFor(packages:Record<string,OperationalWorkflowState>,cfg:NotificationConfig){
 // A 14-day period of a schedule read from the server (Tahap 3B R28) needs no local Admin confirmation.
 const serverSchedule=(o:Obligation)=>o.kind==='cycle14'&&!cfg.confirmedDates[o.id]&&!!packages[o.packageId]?.serverVerval?.scheduleVersion;
 const out=Object.values(packages).flatMap(sourceObligations).filter(o=>serverSchedule(o)||cfg.confirmedDates[o.id]?.date===o.dueDate&&!!cfg.confirmedDates[o.id]?.reference.trim())
  .map(o=>serverSchedule(o)?{...o,reference:`Jadwal survei server v${packages[o.packageId].serverVerval!.scheduleVersion}`}:{...o,reference:cfg.confirmedDates[o.id].reference,effectiveFrom:cfg.confirmedDates[o.id].effectiveFrom});
 for(const a of cfg.appointments??[]){const s=packages[a.packageId];if(!s||!operationalPackage(s)||!validDate(a.date)||!a.reference?.trim()||!targetAvailable(a.target,s)||!validExplicitAppointment(a,s,cfg))continue;out.push({id:`${a.packageId}:appointment:${a.id}`,packageId:a.packageId,title:a.title,kind:'appointment',dueDate:a.date,effectiveFrom:a.effectiveFrom,completed:!!a.completed,cancelled:!!a.cancelled,role:a.role,duty:a.duty,target:a.target,subject:{kind:'audit',id:a.id,auditLevel:a.target.module==='workflow'?a.target.auditLevel:undefined},reference:a.reference,...(a.recipientId!==undefined?{explicitRecipientId:a.recipientId}:{})});}
 return out;
}
export function reminderEvents(o:Obligation,s:OperationalWorkflowState,cfg:NotificationConfig,today:string,at:string):NoticeEvent[]{
 if(o.completed||o.cancelled||o.suspended||!validDate(o.dueDate)||!validDate(today))return [];
 const stage=activeReminderStage(o,today);
 const base=(role:NoticeEvent['recipientRole'],duty:NoticeEvent['duty'],suffix:string):NoticeEvent=>({id:eventId('reminder',o.id,o.dueDate,suffix),type:suffix,title:`${o.title} · ${suffix==='overdue'?'terlambat':suffix==='due'?'jatuh tempo hari ini':suffix}`,packageId:o.packageId,subject:o.subject,sourceVersion:o.dueDate,occurredAt:at,recipientRole:role,duty,expectedState:'obligation-active',actionRequired:true,target:o.target,rule:`Flowchart 02a / ERD 07a; ${o.reference}`,obligationId:o.id});
 const out:NoticeEvent[]=[];if(stage)out.push({...base(o.role,o.duty,stage),...(o.explicitRecipientId?{explicitRecipientId:o.explicitRecipientId}:{})});
 const escalations=activeEscalations(o,s,cfg,today);
 // Diagram 02a: cycle, open finding and term are monitored at H+0.
 // Keep the legacy event identity so the same obligation is not re-sent on H+1.
 if(o.kind!=='appointment'&&(stage==='overdue'||(stage==='due'&&['cycle14','long-term','correction'].includes(o.kind))))out.push({...base(BALAI,'supervise','overdue'),id:eventId('supervision',o.id,o.dueDate),type:'supervision.overdue',excludedRecipientIds:escalations.map(e=>e.member.id),actionRequired:false,title:`Tenggat dalam pengawasan · ${o.title}`});
 for(const {rule:r,member} of escalations){
  out.push({...base(member.role,'supervise','escalation'),id:eventId('escalation',o.id,o.dueDate,member.id),type:'escalation',title:`Pemberitahuan eskalasi · ${o.title}`,actionRequired:false,rule:`KEPUTUSAN DESAIN terkonfigurasi ${r.id}: ${r.reference}`,escalationRuleId:r.id});
 }
 return out;
}

/** Shared runtime check: configuration may outlive its source object. */
export function targetAvailable(target:Target,s:OperationalWorkflowState){
 if(!s||!target||target.packageId!==s.project.id)return false;
 if(target.module==='correction')return s.corrections.some(c=>c.id===target.caseId);
 if(target.module==='document')return documentIdentityAvailable(target.identity,s);
 if(target.module!=='workflow')return false;
 return Object.values(SELECTION).includes(target.selection)
  &&(target.survey===undefined||([SELECTION.calibration,SELECTION.submission].includes(target.selection)&&s.project.surveyTypes.includes(target.survey)))
  &&(target.calibrationSubject===undefined||(target.selection===SELECTION.calibration&&target.survey!==undefined&&CALIBRATION_REVIEW_SUBJECTS.includes(target.calibrationSubject)))
  &&(target.auditLevel===undefined||[1,2,3].includes(target.auditLevel))
  &&(target.period===undefined||Number.isSafeInteger(target.period)&&target.period>0&&(target.period===(s.activeCyclePeriod??1)||!!s.cycleHistory?.[String(target.period)]||sourceObligations(s).some(o=>o.kind==='cycle14'&&o.subject.period===target.period)));
}
