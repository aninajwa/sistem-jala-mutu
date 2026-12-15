import { evaluateLrsGate, SUBMISSION_DOCUMENTS, type OperationalWorkflowState } from './model';
import { auditLevelPassed, uniqueAuditLevel } from './auditCompletion';
import { fieldReadiness } from './flowRules';
export function auditPackagePrepared(state: OperationalWorkflowState): boolean {
  return fieldReadiness(state).length === 0 && evaluateLrsGate(state.submission, state.simulationDate).passed &&
    SUBMISSION_DOCUMENTS.every(key => state.submission.requiredDocuments[key]) &&
    !!state.submission.rawFileName.trim() && !!state.submission.cleanedFileName.trim();
}
/** Prasyarat memulai review, berbeda dari persyaratan VALID untuk penerimaan akhir. */
export function auditReviewEligibility(state: OperationalWorkflowState, level: 1 | 2 | 3, packagePrepared: boolean) {
  const previous = level === 1 ||
    auditLevelPassed(state.audits, level === 2 ? 1 : 2);
  const handover = level === 1 || state.submission.validationStatus === 'VALID' ||
    (level === 2 && !!state.submission.reviewHandoverReference?.trim());
  return { previous, handover, canStart: !!uniqueAuditLevel(state.audits, level) && packagePrepared && previous && handover };
}
