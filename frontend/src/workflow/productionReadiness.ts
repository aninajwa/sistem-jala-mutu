import {pciProductionMethodMatches,submittedPciMethod} from './pciCalibrationMethod';
import { evaluateProductionTest, type OperationalWorkflowState, type CorrectionCase, type SurveyType } from './model';
import { calibrationReviewIsSuitable } from './calibrationReview';
import { isAdministrativeReminder } from './correctionSourcePolicy';

/** Administrative reminders are not technical findings. */
export function pendingQualityCases(state: OperationalWorkflowState): CorrectionCase[] {
  return state.corrections.filter(item => item.status !== 'Ditutup' && !isAdministrativeReminder(item.source));
}

/** Provider data of one survey: checklist done and at least one valid, calibrated equipment record. */
function surveyCalibrationDataReady(state: OperationalWorkflowState, type: SurveyType): boolean {
  return (!state.serverCalibration||!!state.serverStage1Review) && (type!=='PCI'||!state.serverStage1Review||!!submittedPciMethod(state.serverStage1Review.submittedAnswers?.PCI)) && state.calibrationChecklist[type] === true && state.calibrations.some(
    record =>
      record.surveyType === type &&
      record.condition === 'Baik' &&
      record.qualificationValid === true &&
      record.trainingVerified === true &&
      record.dueDate >= state.simulationDate,
  );
}

export function calibrationReady(
  state: OperationalWorkflowState,
): boolean {
  return (
    state.project.surveyTypes.length > 0 &&
    state.project.surveyTypes.every(type => surveyCalibrationDataReady(state, type))
  );
}

/** Tahap 1 is finished for one survey: provider data ready, the PIC's 4 subjects are current "Sesuai",
 * and no calibration case is open for it. Its Tahap 2 form may then be filled (submission stays per package). */
export function surveyCalibrationDone(state: OperationalWorkflowState, type: SurveyType): boolean {
  return surveyCalibrationDataReady(state, type) && calibrationReviewIsSuitable(state, type) &&
    !pendingQualityCases(state).some(c => c.calibrationFinding?.surveyType === type ||
      (c.blockedStage === 'Kalibrasi' && c.surveyType === type));
}

/** A recorded decision remains in history but must not unlock dependent work
 * when its prerequisites are no longer fulfilled. */
export function effectiveProductionApproval(state: OperationalWorkflowState): boolean {
  if (state.serverStage2Production && !state.serverStage2Production.efektif) return false;
  if (state.productionApproval !== 'Disetujui' || !state.productionApprovalBa.trim()) return false;
  if (state.project.preparation.reportApproval !== 'Disetujui' || !calibrationReady(state)) return false;
  if (pendingQualityCases(state).some(c => ['Persiapan', 'Persiapan & SPMK'].includes(c.blockedStage))) return false;
  if (!state.project.surveyTypes.length) return false;
  if (state.project.surveyTypes.some(type =>
    !calibrationReviewIsSuitable(state, type) || (type==='PCI'&&!pciProductionMethodMatches(state)) ||
    !evaluateProductionTest(type, state.productionTests[type]).passed
  )) return false;
  return !pendingQualityCases(state).some(item =>
    state.project.surveyTypes.includes(item.surveyType) &&
    (item.calibrationFinding != null || item.source === 'Uji coba gagal' ||
     item.blockedStage === 'Kalibrasi' || item.blockedStage === 'Validasi produksi')
  );
}

