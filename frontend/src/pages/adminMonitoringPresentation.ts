import type {OperationalWorkflowState} from '../workflow/model';
import {auditPackagePrepared,auditReviewEligibility} from '../workflow/auditReviewEligibility';

/** Presentation only; never changes a recorded decision or infers a new technical result. */
export function groupAdminReviewReasons(reason:string){
 const groups:{label:string;items:string[]}[]=[];
 for(const part of reason.split(/(?<=[.!?])\s+(?=[A-Z])/).filter(Boolean)){
  const match=/^(IRI|PCI|Lendutan|Jembatan|Lereng|Drainase|Lalu Lintas|RNI):\s*(.*)$/.exec(part);
  const label=match?match[1]:'Persyaratan umum';
  let group=groups.find(g=>g.label===label);
  if(!group){group={label,items:[]};groups.push(group)}
  group.items.push(match?match[2]:part);
 }
 return groups;
}
/** Show current prerequisites separately from the stored audit result. */
export function adminAuditBlockers(state:OperationalWorkflowState,level:1|2|3):string[]{
 const audit=state.audits[level-1];
 if(audit.status==='Lulus'&&!audit.requiresReview)return [];
 const prepared=auditPackagePrepared(state);
 const eligibility=auditReviewEligibility(state,level,prepared);
 const reasons:string[]=[];
 if(!prepared)reasons.push('Prasyarat operasional paket belum lengkap.');
 if(!eligibility.previous)reasons.push(`Audit Tingkat ${level-1} belum memenuhi persyaratan.`);
 if(!eligibility.handover)reasons.push(level===2?'Referensi serah pemeriksaan atau status VALID belum tersedia.':'Penyerahan belum VALID.');
 return reasons;
}
