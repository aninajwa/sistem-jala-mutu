import {submittedCalibrationAnswers,submittedPciMethod} from '../pciCalibrationMethod';
import {activeStagedFindingCases} from './scopedCorrectionLink';
import {acceptanceScopeErrors} from './acceptanceDocumentScope';
import {BA_TEMPLATES,fieldsFor,type BaSurveyScope} from './baTemplateModel';
import {scopedReceiptFieldErrors} from './scopedVolume';
import {scopedEvidenceFor} from './scopedEvidence';
import {periodRange} from '../stages/periodSchedule';
import {sourceInspectionStatus} from '../repository/sourceChecklistRepository';
import {sourceDocument} from '../sourceDocumentModel';
import {stagedConclusion} from '../stagedConclusion';
import {baValuePresent} from './fieldValidation';
import type {SurveyType} from '../model';
import {documentIdentityErrors,documentReviewContext} from './documentContext09';
import {documentSourceSnapshot} from './documentSourceSnapshot';
import type {OperationalWorkflowState, WorkflowRole} from '../model';
import {baOwner,baDecisionErrors} from './baRules';
import type {BaIdentity,BaVersion} from './documentRepository';
export type DocumentAction='submit'|'revise'|'reject'|'approve'|'reopen';
const PROVIDER:WorkflowRole='Penyedia Jasa / Ketua Tim',BALAI:WorkflowRole='PIC Balai / Pengguna Jasa';
export const DOCUMENT_STATUS_LABELS:Record<string,string>={
 'local-draft':'Draft','submitted-local':'Menunggu pemeriksaan','revision-requested-local':'Perlu revisi',
 'rejected-local':'Ditolak','reviewed-local':'Pemeriksaan selesai','decision-recorded-local':'Referensi keputusan lama',
};
/** Draft PP B.1/B.2, C.5/C.6/C.7/E. A local document review is never an official signature. */
export function documentActors(identity:BaIdentity){
 const owner=baOwner(identity.kind,identity.auditLevel as 1|2|3);
 const joint=identity.kind==='duaMingguan'||identity.kind==='bertahap';
 return {authors:joint?[PROVIDER,BALAI]:[owner],reviewer:joint?BALAI:owner};
}
/** Collaboration permits drafting, not submitting on behalf of the provider. */
export function documentSubmitters(identity:BaIdentity):WorkflowRole[]{
 return identity.kind==='duaMingguan'||identity.kind==='bertahap'?[PROVIDER]:documentActors(identity).authors;
}
export function documentFingerprint(state:OperationalWorkflowState,identity:BaIdentity){
 if(identity.activityRef!==undefined||identity.acceptanceScope!==undefined){
  const text=JSON.stringify({identity,source:documentSourceSnapshot(state,identity)});
  let hash=2166136261;for(let i=0;i<text.length;i++)hash=Math.imul(hash^text.charCodeAt(i),16777619);return (hash>>>0).toString(16);
 }
 if(identity.kind==='penerimaan'&&identity.survey==='Survei Pendahuluan'){
  const {id,packageName,contractNumber,contractor,balai,satker,ppk,routes,spmkDate,preparation}=state.project;
  const text=JSON.stringify({id,packageName,contractNumber,contractor,balai,satker,ppk,routes,spmkDate,preparation,source:documentSourceSnapshot(state,identity)});
  let hash=2166136261;for(let i=0;i<text.length;i++)hash=Math.imul(hash^text.charCodeAt(i),16777619);return (hash>>>0).toString(16);
 }
 const cycle=identity.period===(state.activeCyclePeriod??1)?state.cycle:state.cycleHistory?.[String(identity.period)];
 const data={linkedChecklist:documentSourceSnapshot(state,identity),project:state.project,calibrations:state.calibrations.filter(x=>x.surveyType===identity.survey),
  production:state.productionTests[identity.survey as keyof typeof state.productionTests],productionApproval:state.productionApproval,
  cycle:identity.period?cycle:undefined,submission:['bertahap','audit','penerimaan'].includes(identity.kind)?state.submission:undefined,
  audit:identity.kind==='audit'?state.audits[identity.auditLevel-1]:identity.kind==='penerimaan'?state.audits:undefined,
  acceptance:identity.kind==='penerimaan'?state.acceptance:undefined};
 const text=JSON.stringify(data);let hash=2166136261;for(let i=0;i<text.length;i++)hash=Math.imul(hash^text.charCodeAt(i),16777619);
 return (hash>>>0).toString(16);
}
export function documentActionErrors(state:OperationalWorkflowState,identity:BaIdentity,action:DocumentAction,latest:BaVersion|undefined,missing:number,note:string,fields?:Record<string,string>){
 const identityErrors=documentIdentityErrors(state,identity);if(identityErrors.length)return identityErrors;
 const actors=documentActors(identity),author=actors.authors.includes(state.role),reviewer=actors.reviewer===state.role;
 // For jointly prepared periodic/staged BA, the Provider submits and Balai reviews.
 // Draft collaboration does not confer permission to review one's own submission.
 const joint=identity.kind==='duaMingguan'||identity.kind==='bertahap';
 if(joint&&action==='submit'&&state.role!==PROVIDER)return ['BA kolaboratif diajukan oleh Penyedia Jasa untuk pemeriksaan PIC Balai.'];
 if(joint&&['approve','revise','reject'].includes(action)&&latest?.actor===state.role)return ['Pengaju BA tidak dapat memeriksa pengajuannya sendiri.'];
 if(state.role==='Admin'||!(action==='submit'||action==='reopen'?author:reviewer))return ['Tindakan dokumen ini di luar kewenangan peran Anda.'];
 if(action==='reopen')return latest?.status==='submitted-local'?['Dokumen sedang diperiksa; tunggu keputusan pemeriksa.']:[];
 if((identity.activityRef!==undefined||identity.acceptanceScope!==undefined)&&(action==='submit'||action==='approve')){
  const evidence=scopedEvidenceFor(state,identity);const values=action==='approve'?latest?.fields:fields;
  if(!evidence||!values)return ['Bukti dan isian BA per cakupan wajib tersedia.'];
  const errors:string[]=[];
  if(identity.kind==='penerimaan'){
   errors.push(...acceptanceScopeErrors(state,identity.acceptanceScope!),...scopedReceiptFieldErrors(evidence,values));
   const decision=fieldsFor(BA_TEMPLATES.find(t=>t.id==='penerimaan')!,identity.survey as BaSurveyScope).find(f=>f.label==='Keputusan penerimaan');
   if(action==='approve'&&decision&&values[decision.id]==='DITERIMA DENGAN CATATAN'&&!note.trim())errors.push('Catatan pemeriksa wajib untuk penerimaan dengan catatan.');
  }
  else {
   if(!evidence.decision||!['Sesuai','Temuan'].includes(evidence.decision))errors.push('Hasil pemeriksaan kegiatan belum tercatat secara eksplisit.');
   if(!baValuePresent(values['word/document.xml:p356:m0'])||evidence.decision&&values['word/document.xml:p356:m0']!==`${evidence.decision} — ${evidence.note}`)errors.push('Kesimpulan status V&V harus sesuai hasil pemeriksaan kegiatan.');
   if(evidence.decision==='Sesuai'&&activeStagedFindingCases(state,identity).length)errors.push('Tindakan perbaikan kegiatan masih terbuka; periksa hasil dan selesaikan tindak lanjut terlebih dahulu.');
   if(action==='approve'&&evidence.decision==='Temuan'&&!note.trim())errors.push('Catatan tindak lanjut temuan wajib diisi.');
  }
  if(action==='submit'&&(latest?.status==='submitted-local'||latest?.status==='reviewed-local'))errors.push('Buka revisi baru atau tunggu pemeriksaan.');
  if(action==='approve'){
   if(latest?.status!=='submitted-local')errors.push('Hanya revisi yang telah diajukan yang dapat diperiksa.');
   if(latest?.sourceFingerprint!==documentFingerprint(state,identity))errors.push('Bukti berubah setelah pengajuan; minta revisi.');
  }
  if(missing)errors.push('Masih ada isian template yang belum dilengkapi.');
  return errors;
 }
 if((action==='submit'||action==='approve')&&identity.kind==='kalibrasi'&&(state.serverStage1Review||state.serverCalibration)&&!submittedCalibrationAnswers(state,identity.survey as SurveyType))return ['Rincian kalibrasi yang tersimpan belum tersedia atau metode PCI belum dikonfirmasi.'];
 if(action==='submit'){
  if(identity.kind==='penerimaan'&&identity.survey!=='Survei Pendahuluan'){
   const readiness=baDecisionErrors(documentReviewContext(state,identity),'penerimaan',identity.auditLevel as 1|2|3);
   if(readiness.length)return readiness;
  }
  if(latest?.status==='submitted-local')return ['Revisi ini sudah diajukan.'];
  if(latest?.status==='reviewed-local')return ['Buka revisi baru sebelum mengajukan kembali.'];
  return missing?['Masih ada isian template yang belum dilengkapi. Periksa bagian dokumen.']:[];
 }
 if(latest?.status!=='submitted-local')return ['Hanya revisi yang telah diajukan yang dapat diperiksa.'];
 if((action==='revise'||action==='reject')&&!note.trim())return ['Catatan perbaikan atau alasan penolakan wajib diisi.'];
 if(action==='approve'){
  const phase=({kalibrasi:'calibration',konsistensi:'consistency',internal:'internal',duaMingguan:'periodic14',bertahap:'staged',audit:'audit',penerimaan:'acceptance'} as const)[identity.kind];
  const officialCalibration=phase==='calibration'&&!!(state.serverStage1Review||state.serverCalibration);
  const method=officialCalibration&&identity.survey==='PCI'?submittedPciMethod(state.serverStage1Review?.submittedAnswers?.PCI):undefined;
  const pciManual=method?method==='manual':state.productionTests.PCI.pciManual!==false;
  const source=sourceDocument(identity.survey,phase,pciManual,identity.auditLevel);
  const sourceScope=identity.kind==='audit'?`${identity.packageId}::audit-${identity.auditLevel}`:identity.period>1?`${identity.packageId}::period-${identity.period}`:identity.packageId;
  const range=identity.period?periodRange(state.project.id,identity.period,state.project.surveyStartDate,state.project.surveyEndDate):undefined;
  const sourceInfo=range?{...state.project,periodStart:range.start,periodEnd:range.end}:state.project;
  const sourceStatus=source||identity.survey==='Lendutan'&&['internal','periodic14'].includes(phase)?sourceInspectionStatus(sourceScope,identity.survey,phase,pciManual,sourceInfo,officialCalibration?submittedCalibrationAnswers(state,identity.survey as SurveyType)??{}:undefined):undefined;
  // A staged BA records an inspection outcome, including adverse findings. It is
  // not a stage-completion action, formal signature, or source-system validation.
  const staged=identity.kind==='bertahap';
  const errors=staged||identity.kind==='penerimaan'&&identity.survey==='Survei Pendahuluan'?[]:baDecisionErrors(documentReviewContext(state,identity),identity.kind,identity.auditLevel as 1|2|3,identity.period || undefined);
  if(staged){
   const narrative=latest.fields?.['word/document.xml:p356:m0'];
   if(!baValuePresent(narrative))errors.push('Kesimpulan status V&V pada BA wajib diisi.');
   if(source){
    const snapshot=documentSourceSnapshot(state,identity);
    const conclusion=stagedConclusion(source,snapshot.answers as Record<string,string>);
    // PCI Manual has no categorical overall control in its source form.
    if(source.survey!=='PCI Manual'&&!conclusion)errors.push('Pilih kesimpulan pemeriksaan pada checklist sumber.');
    if(conclusion?.status==='Sesuai'&&sourceStatus?.concerns.length)errors.push('Kesimpulan sesuai tidak dapat dicatat ketika checklist masih menunjukkan temuan.');
    if((sourceStatus?.concerns.length||conclusion?.status!=='Sesuai')&&!note.trim())errors.push('Catatan pemeriksa dan tindak lanjut wajib diisi untuk hasil yang belum sepenuhnya sesuai.');
   }else{
    const review=state.submission.stagedReviews?.[identity.survey as SurveyType];
    if(!review||review.decision==='Belum Diperiksa'||!review.reviewedAt)errors.push('Hasil pemeriksaan bertahap Balai belum tercatat.');
    if(review?.decision==='Temuan'&&(!review.note.trim()||!note.trim()))errors.push('Catatan temuan dan tindak lanjut pemeriksa wajib diisi.');
   }
  }
  const audit=identity.kind==='audit'?state.audits[identity.auditLevel-1]:undefined;
  const adverseAudit=audit?.status==='Ditolak';
  if(adverseAudit&&!note.trim())errors.push('Catatan pemeriksa BA dan tindak lanjut audit ditolak wajib diisi.');
  if(sourceStatus&&(!sourceStatus.complete||(!staged&&!adverseAudit&&sourceStatus.concerns.length))){
   const details=[sourceStatus.reason,...sourceStatus.concerns].filter(Boolean).join(' ');
   errors.push(`Checklist atau evaluasi sumber belum lengkap/memenuhi; periksa tahap sumber ${identity.survey}${identity.period?` periode ${identity.period}`:''}. ${details}`.trim());
  }
  if(latest.sourceFingerprint!==documentFingerprint(state,identity))errors.push('Data pemeriksaan berubah setelah pengajuan; minta revisi dan ajukan ulang.');
  if(missing)errors.push('Masih ada isian template yang belum dilengkapi.');
  return errors;
 }
 return [];
}
