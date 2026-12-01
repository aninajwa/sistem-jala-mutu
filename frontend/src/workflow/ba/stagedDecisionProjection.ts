import type {OperationalWorkflowState,SurveyType} from '../model';
import {sourceDocument,sourceDocumentKey} from '../sourceDocumentModel';
import {readLocal} from '../repository/localPersistence';
import {stagedConclusion,type StagedConclusionStatus} from '../stagedConclusion';
import {documentRepository,type BaIdentity} from './documentRepository';
import {documentFingerprint} from './documentWorkflow';
import {BA_TEMPLATES} from './baTemplateModel';
import {sourceInspectionStatus} from '../repository/sourceChecklistRepository';
import {activeStagedFindingCases} from './scopedCorrectionLink';
import {scopedEvidenceFor} from './scopedEvidence';
import {baValuePresent} from './fieldValidation';
export type StagedProjection={status:StagedConclusionStatus|'Belum diputuskan'|'Perlu pemeriksaan ulang';detail:string;date:string};
/** A reviewed local BA is evidence of local review only, never an official signature.
 * A raw selection is shown but excluded from compliance until linked review is verified. */
export function stagedDecisionProjection(state:OperationalWorkflowState,survey:SurveyType):StagedProjection|undefined{
 const doc=sourceDocument(survey,'staged',state.productionTests.PCI.pciManual!==false);if(!doc)return;
 const answers=readLocal<Record<string,string>>(sourceDocumentKey(state.project.id,doc.id),{});
 const conclusion=stagedConclusion(doc,answers);
 const identity:BaIdentity={packageId:state.project.id,kind:'bertahap',period:0,survey,auditLevel:1};
 const versions=documentRepository.read(identity).versions,latest=versions.at(-1);
 const pending=(detail:string):StagedProjection=>({status:'Belum diputuskan',detail,date:''});
 const raw=conclusion?`Kesimpulan isian: ${conclusion.raw}. `:'';
 if(!latest||latest.status!=='reviewed-local')return pending(raw+'Belum ada pemeriksaan BA lokal yang berlaku.');
 const previous=versions.find(v=>v.version===latest.basedOnVersion);
 const template=BA_TEMPLATES.find(t=>t.id==='bertahap');
 if(latest.actor!=='PIC Balai / Pengguna Jasa'||previous?.actor!=='Penyedia Jasa / Ketua Tim'||previous.status!=='submitted-local'||previous.templateHash!==latest.templateHash||latest.templateHash!==template?.sha256||previous.sourceFingerprint!==latest.sourceFingerprint||!latest.sourceFingerprint||latest.sourceFingerprint!==documentFingerprint(state,identity))return {status:'Perlu pemeriksaan ulang',detail:raw+'Referensi BA atau bukti tidak lagi sesuai.',date:''};
 const sourceStatus=sourceInspectionStatus(state.project.id,survey,'staged',state.productionTests.PCI.pciManual!==false,state.project);
 if(!sourceStatus.complete)return {status:'Perlu pemeriksaan ulang',detail:raw+'Isian sumber belum lengkap atau tidak valid.',date:''};
 const narrative=latest.fields['word/document.xml:p356:m0']?.trim();
 if(!baValuePresent(narrative)|| (conclusion?.status==='Sesuai'&&sourceStatus.concerns.length) || ((sourceStatus.concerns.length||conclusion?.status!=='Sesuai')&&!latest.reviewNote?.trim()))return {status:'Perlu pemeriksaan ulang',detail:raw+'Kesimpulan atau catatan pemeriksaan belum konsisten dengan sumber.',date:''};
 if(!conclusion)return pending(narrative?`Kesimpulan BA lokal: ${narrative}. Belum ada keputusan kategori yang eksplisit.`:'Belum ada keputusan kategori yang eksplisit.');
 return {status:conclusion.status,detail:`${conclusion.raw} · BA diperiksa lokal (bukan pengesahan resmi)${narrative?` · ${narrative}`:''}`,date:latest.createdAt};
}

/** Activity-specific local review; never substitutes for the legacy stage gate. */
export function scopedStagedDecisionProjection(state:OperationalWorkflowState,survey:SurveyType):Array<StagedProjection & {activityRef:string;reference:string}>{
 const candidates=(state.baScopedEvidence??[]).filter(e=>e.identity.kind==='bertahap'&&e.identity.packageId===state.project.id&&e.identity.survey===survey&&e.identity.activityRef);
 return [...new Set(candidates.map(e=>e.identity.activityRef!))].map(activityRef=>{
  const matches=candidates.filter(e=>e.identity.activityRef===activityRef),id=matches[0].identity,e=scopedEvidenceFor(state,id);
  const base={activityRef,reference:e?.reference??matches[0].reference,date:''};
  const stale=(detail:string):StagedProjection & typeof base=>({...base,status:'Perlu pemeriksaan ulang',detail});
  const pending=(detail:string):StagedProjection & typeof base=>({...base,status:'Belum diputuskan',detail});
  if(!e||id.period!==0||id.auditLevel!==1||id.acceptanceScope||e.actor!=='PIC Balai / Pengguna Jasa'||!e.records.length||!e.note.trim()||!e.decision||!['Sesuai','Temuan'].includes(e.decision))return stale('Bukti kegiatan tidak lengkap atau tidak unik.');
  const versions=documentRepository.read(id).versions,latest=versions.at(-1);
  if(!latest||latest.status!=='reviewed-local')return pending('Belum ada pemeriksaan BA kegiatan yang berlaku.');
  const previous=versions.find(v=>v.version===latest.basedOnVersion),template=BA_TEMPLATES.find(t=>t.id==='bertahap');
  if(latest.actor!=='PIC Balai / Pengguna Jasa'||previous?.actor!=='Penyedia Jasa / Ketua Tim'||previous.status!=='submitted-local'||!template||latest.templateHash!==template.sha256||previous.templateHash!==latest.templateHash||!latest.sourceFingerprint||previous.sourceFingerprint!==latest.sourceFingerprint||latest.sourceFingerprint!==documentFingerprint(state,id))return stale('Referensi BA atau bukti kegiatan tidak lagi sesuai.');
  if(latest.fields['word/document.xml:p356:m0']!==`${e.decision} — ${e.note}`||(e.decision==='Temuan'&&!latest.reviewNote?.trim()))return stale('Kesimpulan atau tindak lanjut tidak sesuai bukti kegiatan.');
  const active=activeStagedFindingCases(state,id);if(active.length)return {...base,status:'Temuan',detail:`${e.note} · Tindakan perbaikan aktif: ${active.map(c=>c.id).join(', ')}`,date:latest.createdAt};
  return {...base,status:e.decision,detail:`${e.note} · BA kegiatan diperiksa lokal (bukan pengesahan resmi)`,date:latest.createdAt};
 });
}
