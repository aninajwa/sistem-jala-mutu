import { auditLevelPassed, uniqueAuditLevel } from './auditCompletion';
import type {OperationalWorkflowState} from './model';
import {balaiReviewQueue} from './balaiReviewQueue';
import {auditPackagePrepared,auditReviewEligibility} from './auditReviewEligibility';

export type AuditBucket = 'siap' | 'berjalan' | 'tertahan' | 'riwayat';
export type DirectorateAuditRow = {
 state: OperationalWorkflowState;
 status: AuditBucket;
 ready: boolean;
 reason: string;
};

/** Pure read-only projections. Never modify workflow state or synthesize decisions. */
export function directorateAuditRows(packages:Record<string,OperationalWorkflowState>):DirectorateAuditRow[]{
 return Object.values(packages).map(state=>{
  const central=uniqueAuditLevel(state.audits,3);
  const prepared=auditPackagePrepared(state);
  const ready= auditReviewEligibility(state,3,prepared).canStart && auditLevelPassed(state.audits,1)&&auditLevelPassed(state.audits,2)&&state.submission.validationStatus==='VALID';
  const complete=auditLevelPassed(state.audits,3);
  const rejected=central?.status==='Ditolak'||Boolean(central?.requiresReview)||central?.status==='Klarifikasi';
  const ongoing=central?.status==='Dalam Review';
  const status:AuditBucket=complete?'riwayat':rejected||!ready?'tertahan':ongoing?'berjalan':'siap';
  const blockers:string[]=[];
  if(!prepared)blockers.push('Prasyarat operasional paket belum lengkap');
  if(!auditLevelPassed(state.audits,1))blockers.push('Audit tingkat 1 belum sesuai');
  if(!auditLevelPassed(state.audits,2))blockers.push('Audit tingkat 2 Balai belum sesuai');
  if(state.submission.validationStatus!=='VALID')blockers.push('Penyerahan belum VALID');
  if(!central)blockers.push('Identitas Audit Tingkat 3 belum terkonfirmasi');
  const reason=(!complete&&blockers.length?blockers.join(' · '):'')||central?.reviewReason||central?.decisionNote||(
   rejected?'Ada temuan atau klarifikasi audit tingkat 3 yang perlu ditindaklanjuti.':
   blockers.length?blockers.join(' · '):ongoing?'Pemeriksaan tingkat 3 sedang berlangsung.':complete?'Hasil audit tingkat 3 tercatat.':'Prasyarat audit tingkat 3 terpenuhi.'
  );
  return {state,status,ready,reason};
 });
}

export const DIRECTORATE_TABS:{label:string;bucket:AuditBucket}[]=[
 {label:'Perlu Diaudit',bucket:'siap'},
 {label:'Sedang Diaudit',bucket:'berjalan'},
 {label:'Tertahan & Tindak Lanjut',bucket:'tertahan'},
 {label:'Hasil & Riwayat',bucket:'riwayat'},
];

/** Operational review excludes audit (stage 5) and acceptance (stage 6). */
export function adminReviewRows(packages:Record<string,OperationalWorkflowState>){
 return balaiReviewQueue(packages).filter(r=>['Tahap 0','Tahap 2','Tahap 3B','Tahap 4'].includes(r.stage));
}

export function adminAuditRows(packages:Record<string,OperationalWorkflowState>){
 return Object.values(packages).flatMap(state=>state.audits.map(audit=>({state,level:audit.level,audit})));
}

/** Recorded states only. An audit snapshot is not automatically a signed decision or a BA. */
export type DirectorateHistoryEntry = {
 source: 'current' | 'snapshot';
 status: OperationalWorkflowState['audits'][2]['status'];
 note: string;
 reason: string;
 requiresReview: boolean;
 baNumber: string;
};
export function directorateAuditHistory(state:OperationalWorkflowState):DirectorateHistoryEntry[]{
 const current=uniqueAuditLevel(state.audits,3);
 if(!current)return [];
 const convert=(record:NonNullable<typeof current>,source:'current'|'snapshot'):DirectorateHistoryEntry=>({
  source,status:record.status,note:record.decisionNote||'',reason:record.reviewReason||'',
  requiresReview:!!record.requiresReview,baNumber:record.baNumber||''
 });
 return [
  ...(current.status!=='Belum Dimulai'||current.requiresReview?[convert(current,'current')]:[]),
  ...(current.history??[]).filter(h=>h.status!=='Belum Dimulai'||h.requiresReview).map(h=>convert(h,'snapshot'))
 ];
}

/** Effective display status; persisted decisions remain untouched. */
export function effectiveAuditStatus(audit:OperationalWorkflowState['audits'][number]) {
 return audit.requiresReview?'Perlu Pemeriksaan Ulang':audit.status;
}
export function adminAuditCounts(rows:ReturnType<typeof adminAuditRows>):number[]{
 const counts=[0,0,0,0];
 for(const {audit} of rows){
  const status=effectiveAuditStatus(audit);
  counts[status==='Belum Dimulai'?0:status==='Dalam Review'?1:status==='Lulus'?3:2]++;
 }
 return counts;
}
