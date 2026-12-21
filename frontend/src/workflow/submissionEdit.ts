import { auditLevelPassed } from './auditCompletion';
import { stagedReviewReady } from './stagedReviewPolicy';
import { submissionInputChanged } from './submissionRevisions';
import { markAuditsForReview } from './workflowRevisions';
import type { OperationalWorkflowState, SubmissionState } from './model';

export const STAGED_REVIEW_INVALIDATION = 'Hasil review V&V bertahap berubah; status VALID perlu dicatat ulang.';

export function applySubmissionEdit(s: OperationalWorkflowState, patch: Partial<SubmissionState>): OperationalWorkflowState {
  if (Object.keys(patch).length===1 && 'stagedReviews' in patch) {
    // VALID is recorded only after every survey is Sesuai: a review that is no longer Sesuai takes it back (the PIC may set Draft).
    const stillSesuai = s.project.surveyTypes.every(type => patch.stagedReviews?.[type]?.decision === 'Sesuai');
    const dropValid = s.submission.validationStatus === 'VALID' && !stillSesuai;
    return {
      ...s,
      submission: { ...s.submission, ...patch, localReadinessConfirmed: false, reviewHandoverReference: '',
        ...(dropValid ? { validationStatus: 'Draft' as const, validationMessage: STAGED_REVIEW_INVALIDATION } : {}) },
      audits: s.audits.map(audit =>
        audit.level > 1 && audit.status !== 'Belum Dimulai'
          ? { ...audit, requiresReview: true, reviewReason: 'V&V bertahap berubah; tinjau ulang audit.' }
          : audit,
      ) as OperationalWorkflowState['audits'],
    };
  }
  // A local readiness acknowledgement is not a source-system validation
  // and must not invalidate an already recorded internal audit.
  if (patch.localReadinessConfirmed === true &&
      Object.keys(patch).every(key => ['localReadinessConfirmed','targetSystems','validationMessage'].includes(key))) {
    return {...s,submission:{...s.submission,...patch}};
  }
  if (Object.keys(patch).length === 1 && 'reviewHandoverReference' in patch) {
    const newReference = patch.reviewHandoverReference?.trim() ?? '';
    if (newReference === (s.submission.reviewHandoverReference ?? '').trim()) return s;
    return {
      ...s,
      submission: { ...s.submission, reviewHandoverReference: newReference, localReadinessConfirmed: false },
      // An audit already marked for re-review (e.g. after a closed correction case) keeps its reason: rewriting it
      // would be a Penyedia change to a Balai/Direktorat audit, and the new reference is what that audit is waiting for.
      audits: s.audits.map(audit =>
        audit.level > 1 && audit.status !== 'Belum Dimulai' && !audit.requiresReview
          ? { ...audit, requiresReview: true, reviewReason: 'Referensi penyerahan pemeriksaan berubah; tinjau ulang audit.' }
          : audit,
      ) as OperationalWorkflowState['audits'],
      acceptance: { ...s.acceptance, finalReport: false, finalAcceptance: false },
    };
  }
  const submission = { ...s.submission, ...patch, localReadinessConfirmed: false };
  if (!("validationStatus" in patch)) submission.validationStatus = "Draft";
  // Data teknis berubah: referensi penyerahan terdahulu tidak boleh membuka audit baru.
  submission.reviewHandoverReference = '';
  const confirmationOnly = patch.validationStatus === 'VALID' &&
    Object.keys(patch).every(key => ['validationStatus', 'validationMessage', 'targetSystems'].includes(key));
  const changedInput = !confirmationOnly && submissionInputChanged(s.submission,patch);
  const invalidatesDownstream =
    (changedInput || patch.validationStatus === "Draft") &&
    (s.submission.validationStatus === "VALID" ||
      s.audits.some((audit) => audit.status !== "Belum Dimulai"));
  if (!invalidatesDownstream) return { ...s, submission };
  submission.validationStatus = "Draft";
  submission.validationMessage =
    "Bukti penyerahan berubah; validasi dan audit perlu diulang.";
  return {
    ...s,
    submission,
    audits: Object.keys(patch).some((key) =>
      [
        "rawFileName",
        "cleanedFileName",
        "geometryFormat",
        "topologyErrors",
        "stationingConsistent",
        "coordinatesBoundToLrs",
        "routeChanged",
        "routeLengthDeviation",
      ].includes(key),
    )
      ? markAuditsForReview(
          s,
          "Data teknis Tahap 4 berubah; tinjau cakupan audit terkait.",
        )
      : s.audits,
    acceptance: {
      ...s.acceptance,
      terms: s.acceptance.terms.map((term) =>
        term.id === "T3" || term.id === "T4"
          ? { ...term, complete: false }
          : term,
      ),
      semesterTwoRevalidation: false,
      finalReport: false,
      finalAcceptance: false,
    },
  };
}

/**
 * Source-system result (VALID / Error). There is no SMD integration (user decision 2026-12-05), so Penyedia records
 * the upload result with evidence; VALID only after PIC Balai reviewed the staged V&V of every survey as Sesuai.
 * Same rule as simpan_penyerahan_r28 on the server. Undefined when the change is allowed.
 */
export function sourceResultError(before: OperationalWorkflowState, after: OperationalWorkflowState): string | undefined {
  const next = after.submission;
  if (next.validationStatus === 'Draft' || (before.submission.validationStatus === next.validationStatus && before.submission.validationMessage === next.validationMessage)) return undefined;
  if (before.role !== 'Penyedia Jasa / Ketua Tim') return 'Hasil sistem sumber dicatat oleh Penyedia.';
  if ((next.validationMessage ?? '').trim().length < 5) return 'Lengkapi bukti hasil unggah sistem sumber (nomor/tanggal unggah).';
  if (next.validationStatus === 'VALID' && (!before.project.surveyTypes.length || !before.project.surveyTypes.every(type => stagedReviewReady(before, type))))
    return 'Status VALID sistem sumber dicatat setelah PIC Balai menyatakan V&V bertahap Sesuai untuk semua jenis survei.';
  if (next.validationStatus === 'VALID' && !auditLevelPassed(before.audits, 1))
    return 'Status VALID sistem sumber menunggu Audit Tingkat 1 yang lulus dan berlaku.';
  return undefined;
}
