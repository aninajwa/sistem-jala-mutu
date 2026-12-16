import {PREPARATION_SOURCE_REVIEWS,PREPARATION_FIELD_PLAN,PREPARATION_DOCUMENTS} from './model';
import type {ItemEvidenceTarget} from './repository/itemEvidence';
// Stable identifiers: do not renumber existing server checklist items.
// Supporting artifacts are not a formal bukti_dokumen_id or an automatic approval.
export type PreparationGroup='sourceReviews'|'fieldPlan'|'coordination'|'documents';
export function preparationSupportingTargets(group:PreparationGroup,label:string):ItemEvidenceTarget[]{
 const target=(id:string,name=label):ItemEvidenceTarget=>({id,label:name,category:name});
 if(group==='sourceReviews'){
  const i=PREPARATION_SOURCE_REVIEWS.indexOf(label as typeof PREPARATION_SOURCE_REVIEWS[number]);
  return i<0?[]:[target(`AWAL-${i+1}`)];
 }
 if(group==='fieldPlan'&&label===PREPARATION_FIELD_PLAN[4])return [target('LAP-05')];
 if(group!=='documents')return [];
 const i=PREPARATION_DOCUMENTS.indexOf(label as typeof PREPARATION_DOCUMENTS[number]);
 if(i===8)return [target('RMPK','Rencana Mutu Pekerjaan Konstruksi (RMPK)')];
 // Laporan Pendahuluan contains these sections; don't request duplicate copies.
 if(i===9||i===10)return [target(`DOK-${i+1}`)];
 return [];
}
