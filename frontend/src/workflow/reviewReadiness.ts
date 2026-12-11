import {submittedCalibrationAnswers,submittedPciMethod,pciProductionMethodMatches} from './pciCalibrationMethod';
import {calibrationReviewIsSuitable,calibrationReviewBlockedReason} from './calibrationReview';
import {sourceInspectionStatus} from './repository/sourceChecklistRepository';
import type {OperationalWorkflowState,SurveyType} from './model';
import {evaluateProductionTest} from './model';
import {evaluateStageGate} from './workflowGate';
/** Resolve legacy empty scope without mutating persisted periods or expanding a deliberate subset. */
export function periodicSurveyTypes(state:OperationalWorkflowState):SurveyType[]{
 const selected=state.cycle.selectedTypes.filter(type=>state.project.surveyTypes.includes(type));
 return [...new Set(selected.length?selected:state.project.surveyTypes)];
}
export function productionReviewBlockers(state:OperationalWorkflowState):string[]{
 const blockers=[...evaluateStageGate(state,'Tahap 0').blockers,...evaluateStageGate(state,'Tahap 1').blockers];
 if(!state.project.surveyTypes.length)blockers.push('Lingkup jenis survei paket belum ditetapkan.');
 for(const item of state.corrections){
   if(item.status !== 'Ditutup' && state.project.surveyTypes.includes(item.surveyType) &&
      (item.source === 'Uji coba gagal' || item.blockedStage === 'Validasi produksi')){
      blockers.push(`${item.surveyType}: tindakan perbaikan uji coba belum selesai.`);
   }
 }
 for(const type of state.project.surveyTypes){
   if(!calibrationReviewIsSuitable(state,type)) {
     blockers.push(`${type}: ${calibrationReviewBlockedReason(state,type)??'pemeriksaan kalibrasi belum selesai'}.`);
   }
   const official=submittedCalibrationAnswers(state,type);
   const serverMode=!!(state.serverCalibration||state.serverStage1Review);
   const method=type==='PCI'&&serverMode?submittedPciMethod(official)==='manual':state.productionTests.PCI.pciManual!==false;
   if(type==='PCI'&&!pciProductionMethodMatches(state))blockers.push('PCI: metode uji produksi belum sesuai dengan kalibrasi.');
   if(state.calibrationChecklist[type]&&((serverMode&&!official)||!sourceInspectionStatus(state.project.id,type,'calibration',method,state.project,official).complete))blockers.push(`${type}: formulir kalibrasi belum lengkap menurut isian yang berlaku.`);
 const result=evaluateProductionTest(type,state.productionTests[type]);if(!result.passed)blockers.push(`${type}: hasil uji produksi belum memenuhi pemeriksaan.`);}
 return [...new Set(blockers)];
}
