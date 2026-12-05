import type {CorrectionCase,OperationalWorkflowState,SurveyType} from '../model';
import type {BaIdentity} from './documentIdentity';
import {scopedEvidenceFor,scopedEvidenceHistory} from './scopedEvidence';
export const STAGED_ACTIVITY_SOURCE='Temuan Verval Bertahap';
export type StagedActivityFinding={activityRef:string;evidenceRevision:number};
function identity(state:OperationalWorkflowState,survey:SurveyType,activityRef:string):BaIdentity{return {packageId:state.project.id,kind:'bertahap',period:0,survey,auditLevel:1,activityRef};}
export function stagedFindingOptions(state:OperationalWorkflowState,survey:SurveyType,road:string){
 const refs=[...new Set((state.baScopedEvidence??[]).filter(e=>e.identity.packageId===state.project.id&&e.identity.kind==='bertahap'&&e.identity.survey===survey&&e.identity.activityRef).map(e=>e.identity.activityRef!))];
 return refs.flatMap(activityRef=>{const id=identity(state,survey,activityRef),e=scopedEvidenceFor(state,id);return e?.decision==='Temuan'&&e.records.some(r=>r.road===road)?[{activityRef,evidenceRevision:scopedEvidenceHistory(state,id).length,reference:e.reference,records:e.records.filter(r=>r.road===road)}]:[];});
}
export function stagedFindingEvidence(state:OperationalWorkflowState,c:Pick<CorrectionCase,'surveyType'|'stagedActivityFinding'>){
 const link=c.stagedActivityFinding;if(!link||!Number.isSafeInteger(link.evidenceRevision)||link.evidenceRevision<1)return;
 const id=identity(state,c.surveyType,link.activityRef);
 if(!scopedEvidenceFor(state,id))return;
 return scopedEvidenceHistory(state,id)[link.evidenceRevision-1];
}
/** An existing case retains its original evidence revision even after evidence correction. */
export function stagedFindingLinkError(state:OperationalWorkflowState,c:CorrectionCase,requireCurrent=false):string|undefined{
 if(c.source!==STAGED_ACTIVITY_SOURCE)return c.stagedActivityFinding?'Tautan kegiatan hanya berlaku untuk temuan Verval Bertahap.':undefined;
 const link=c.stagedActivityFinding,e=stagedFindingEvidence(state,c);
 if(!link||!e||e.decision!=='Temuan'||e.actor!=='PIC Balai / Pengguna Jasa')return 'Pilih bukti kegiatan Verval Bertahap yang mencatat temuan.';
 if(requireCurrent&&link.evidenceRevision!==scopedEvidenceHistory(state,e.identity).length)return 'Pilih versi bukti kegiatan yang aktif.';
 if(!c.linkedRecordId||!e.records.some(r=>r.id===c.linkedRecordId&&r.road===c.road&&r.surveyType===c.surveyType))return 'Rekaman kasus harus termasuk dalam bukti kegiatan asal.';
 if(c.originReference!==`${e.reference} · bukti v${link.evidenceRevision}`)return 'Referensi temuan tidak sesuai versi bukti kegiatan.';
 return undefined;
}
export function activeStagedFindingCases(state:OperationalWorkflowState,id:BaIdentity){return state.corrections.filter(c=>c.source===STAGED_ACTIVITY_SOURCE&&c.surveyType===id.survey&&c.stagedActivityFinding?.activityRef===id.activityRef&&c.status!=='Ditutup'&&!stagedFindingLinkError(state,c));}
