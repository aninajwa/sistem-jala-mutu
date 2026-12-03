import { evaluateProductionTest, type OperationalWorkflowState, type CorrectionCase } from './model';
import { calibrationReviewIsSuitable } from './calibrationReview';
import { isAdministrativeReminder } from './correctionSourcePolicy';

/** Administrative reminders are not technical findings. */
export function pendingQualityCases(state: OperationalWorkflowState): CorrectionCase[] {
  return state.corrections.filter(item => item.status !== 'Ditutup' && !isAdministrativeReminder(item.source));
}

export function calibrationReady(
  state: OperationalWorkflowState,
): boolean {
  return (
    state.project.surveyTypes.length > 0 &&
    state.project.surveyTypes.every(type => {
      const checklistReady =
        state.calibrationChecklist[type] === true;

      const equipmentReady = state.calibrations.some(
        record =>
          record.surveyType === type &&
          record.condition === 'Baik' &&
          record.qualificationValid === true &&
          record.trainingVerified === true &&
          record.dueDate >= state.simulationDate,
      );

      return checklistReady && equipmentReady;
    })
  );
}

/** A recorded decision remains in history but must not unlock dependent work
 * when its prerequisites are no longer fulfilled. */
export function effectiveProductionApproval(state: OperationalWorkflowState): boolean {
  if (state.productionApproval !== 'Disetujui' || !state.productionApprovalBa.trim()) return false;
  if (state.project.preparation.reportApproval !== 'Disetujui' || !calibrationReady(state)) return false;
  if (pendingQualityCases(state).some(c => ['Persiapan', 'Persiapan & SPMK'].includes(c.blockedStage))) return false;
  if (!state.project.surveyTypes.length) return false;
  if (state.project.surveyTypes.some(type =>
    !calibrationReviewIsSuitable(state, type) ||
    !evaluateProductionTest(type, state.productionTests[type]).passed
  )) return false;
  return !pendingQualityCases(state).some(item =>
    state.project.surveyTypes.includes(item.surveyType) &&
    (item.calibrationFinding != null || item.source === 'Uji coba gagal' ||
     item.blockedStage === 'Kalibrasi' || item.blockedStage === 'Validasi produksi')
  );
}

