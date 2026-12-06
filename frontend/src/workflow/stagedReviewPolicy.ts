import type {OperationalWorkflowState, SurveyType} from './model';
import {sourceDocument,sourceDocumentKey} from './sourceDocumentModel';
import {sourceInspectionStatus} from './repository/sourceChecklistRepository';
import {stagedConclusion} from './stagedConclusion';
import {readLocal} from './repository/localPersistence';

/**
 * Some survey types are covered by a dedicated V&V Bertahap source form, while
 * others (currently Lendutan) have no staged checklist in the retained source catalog.
 * A missing source document must never be fabricated merely to satisfy a gate.
 */
export function stagedSurveyReviewMode(type:SurveyType,pciManual=true):'source-form'|'generic-review' {
  return sourceDocument(type,'staged',pciManual)?'source-form':'generic-review';
}

export function stagedFallbackReviewReady(state:OperationalWorkflowState,type:SurveyType):boolean {
  return state.submission.stagedReviews?.[type]?.decision==='Sesuai';
}

export type StagedReviewDecision='Belum Diperiksa'|'Sesuai'|'Temuan';

/** Completeness, open checklist concerns and the form's own conclusion of a source-form survey (undefined without one). */
export function stagedSourceStatus(state:OperationalWorkflowState,type:SurveyType){
  const pciManual=state.productionTests.PCI.pciManual!==false;
  const document=sourceDocument(type,'staged',pciManual);
  if(!document)return undefined;
  const status=sourceInspectionStatus(state.project.id,type,'staged',pciManual,state.project);
  const conclusion=stagedConclusion(document,readLocal<Record<string,string>>(sourceDocumentKey(state.project.id,document.id),{}));
  return {complete:status.complete,concerns:status.concerns,reason:status.reason,conclusion};
}

/**
 * Tahap 4 option A (user decision 2026-12-06): the PIC Balai records "Hasil review" for every package survey.
 * With a source form, a complete form is the prerequisite for any decision (never a pass by itself); "Sesuai" also needs
 * no open checklist concern and, when the form states an overall conclusion, that conclusion must be "Sesuai".
 * "Temuan" always needs a note. Undefined when the decision may be recorded.
 */
export function stagedReviewDecisionError(state:OperationalWorkflowState,type:SurveyType,decision:StagedReviewDecision,note:string):string|undefined{
  if(!state.project.surveyTypes.includes(type))return `${type} tidak termasuk lingkup paket.`;
  if(decision==='Temuan'&&!note.trim())return 'Catatan wajib diisi untuk hasil Temuan.';
  if(decision==='Belum Diperiksa')return undefined;
  const source=stagedSourceStatus(state,type);
  if(!source)return undefined;
  if(!source.complete)return `Checklist V&V bertahap ${type} belum lengkap; hasil review belum dapat ditetapkan. ${source.reason}`.trim();
  if(decision==='Sesuai'&&source.concerns.length)return `Checklist V&V bertahap ${type} masih memiliki ${source.concerns.length} butir yang perlu diperiksa; catat sebagai Temuan atau perbaiki isian.`;
  if(decision==='Sesuai'&&source.conclusion&&source.conclusion.status!=='Sesuai')return `Kesimpulan checklist ${type} "${source.conclusion.raw}" bukan Sesuai.`;
  return undefined;
}

/** A survey's staged V&V passes only with an explicit Balai decision "Sesuai" (and, with a source form, a form that still allows it). */
export function stagedReviewReady(state:OperationalWorkflowState,type:SurveyType):boolean{
  return state.submission.stagedReviews?.[type]?.decision==='Sesuai'&&!stagedReviewDecisionError(state,type,'Sesuai','');
}
