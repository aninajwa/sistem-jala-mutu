import type { OperationalWorkflowState, SurveyType } from './model';
import { sourceDocumentKey } from './sourceDocumentModel';
import { readLocal } from './repository/localPersistence';

// Metadata travels with the existing versioned answer map, not as a fake answer.
export const PCI_CALIBRATION_METHOD_KEY = '__jala_pci_calibration_method_v1';
export type PciCalibrationMethod = 'manual' | 'ai';
export function submittedPciMethod(answers: Record<string,string> | undefined): PciCalibrationMethod | undefined {
  const method = answers?.[PCI_CALIBRATION_METHOD_KEY];
  return method === 'manual' || method === 'ai' ? method : undefined;
}
export const pciCalibrationFormKey = (packageId:string,docId:string) => sourceDocumentKey(packageId,docId)+':pci-confirmed-v1';
export const pciCalibrationDraftKey = (packageId: string) => `jala-pci-calibration-method:${packageId}`;
export function calibrationMethod(state: OperationalWorkflowState): PciCalibrationMethod | undefined {
  const meta = state.serverStage1Review;
  if (!meta && state.serverCalibration) return undefined;
  if (!meta) return state.productionTests.PCI.pciManual === false ? 'ai' : 'manual';
  const saved = submittedPciMethod(meta.submittedAnswers?.PCI);
  if (state.role !== 'Penyedia Jasa / Ketua Tim' || state.calibrationChecklist.PCI) return saved;
  const draft = readLocal<string>(pciCalibrationDraftKey(state.project.id), '');
  return draft === 'manual' || draft === 'ai' ? draft : saved;
}
export function submittedCalibrationAnswers(state: OperationalWorkflowState, type: SurveyType): Record<string,string> | undefined {
  const answers = state.serverStage1Review?.submittedAnswers?.[type];
  if (!answers || (type === 'PCI' && !submittedPciMethod(answers))) return undefined;
  return answers;
}
export function pciProductionMethodMatches(state: OperationalWorkflowState): boolean {
  if (!state.serverStage1Review) return !state.serverCalibration;
  const saved = submittedPciMethod(state.serverStage1Review.submittedAnswers?.PCI);
  return !!saved && (saved === 'manual') === (state.productionTests.PCI.pciManual !== false);
}
