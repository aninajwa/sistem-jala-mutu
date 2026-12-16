import { validDate } from '../operationalCalendar';
import type {OperationalWorkflowState,DailySurveyRecord} from '../model';
import type {BaIdentity} from './documentIdentity';
/** Explicit source selection. A term number or a document revision is not evidence of volume. */
export type ScopedSourceSelection={reference:string;recordIds:string[]};
export function scopedSourceRecords(state:OperationalWorkflowState,id:BaIdentity,selection:ScopedSourceSelection):{records:DailySurveyRecord[];errors:string[]}{
 const errors:string[]=[];
 if(id.packageId!==state.project.id||!state.project.surveyTypes.includes(id.survey as never))errors.push('Lingkup sumber tidak sesuai paket dan survei.');
 if(!selection.reference.trim())errors.push('Referensi kegiatan atau penerimaan wajib tersedia.');
 if(!selection.recordIds.length||new Set(selection.recordIds).size!==selection.recordIds.length)errors.push('Daftar rekaman sumber kosong atau duplikat.');
 const records:DailySurveyRecord[]=[];
 for(const key of selection.recordIds){
  const matches=state.dailyRecords.filter(r=>r.id===key);
  if(matches.length!==1||matches[0].surveyType!==id.survey||matches[0].state!=='Tercatat'||(id.kind==='penerimaan'&&!validDate(matches[0].date))||!state.project.routes.includes(matches[0].road))errors.push(`Rekaman sumber tidak tersedia atau tidak sesuai: ${key}`);
  else records.push(matches[0]);
 }
 return {records:errors.length?[]:records,errors};
}
/** Unbound scoped BA may display saved archival fields, never autofill from live whole-package data. */
export function canAutofillLiveSource(id:BaIdentity):boolean{return id.activityRef===undefined&&id.acceptanceScope===undefined;}

/** Immutable evidence captured by an assigned Balai reviewer; no stage decision is changed. */
export type ScopedEvidence = {identity:BaIdentity;reference:string;recordedAt:string;actorId:string;records:DailySurveyRecord[]};
export function captureScopedEvidence(state:OperationalWorkflowState,id:BaIdentity,selection:ScopedSourceSelection,principal:import('../repository/contracts').Principal,recordedAt:string):ScopedEvidence {
 if(principal.role!=='PIC Balai / Pengguna Jasa'||state.role!==principal.role||!principal.id.trim()||!principal.packageIds.includes(id.packageId))throw new Error('Pencatatan bukti hanya untuk Balai dalam penugasan.');
 if(id.period!==0||id.auditLevel!==1||!((id.kind==='bertahap'&&id.activityRef&&/^[A-Za-z0-9_]{1,64}$/.test(id.activityRef)&&!id.acceptanceScope)||(id.kind==='penerimaan'&&id.acceptanceScope&&['T1','T2','T3','T4','final'].includes(id.acceptanceScope)&&!id.activityRef)))throw new Error('Identitas kegiatan atau penerimaan tidak valid.');
 if(!Number.isFinite(Date.parse(recordedAt)))throw new Error('Tanggal pencatatan bukti tidak valid.');
 const {records,errors}=scopedSourceRecords(state,id,selection);
 if(errors.length)throw new Error(errors.join(' '));
 return structuredClone({identity:id,reference:selection.reference.trim(),recordedAt,actorId:principal.id,records});
}
