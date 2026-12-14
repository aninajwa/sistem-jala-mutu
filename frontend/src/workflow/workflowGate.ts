import { auditsComplete } from './auditCompletion';
import { finalAcceptanceBlockers } from './acceptanceReadiness';
import { addDays, days, validDate } from './operationalCalendar';
import { calibrationReady, surveyCalibrationDone, effectiveProductionApproval, pendingQualityCases } from './productionReadiness';
export { effectiveProductionApproval } from './productionReadiness';

import type {
  OperationalWorkflowState,
  WorkflowRole,
} from './model';

export const WORKFLOW_STAGES = [
  'Tahap 0',
  'Tahap 1',
  'Tahap 2',
  'Tahap 3A',
  'Tahap 3B',
  'Tahap 4',
  'Tahap 5',
  'Tahap 6',
] as const;

export type WorkflowStage =
  (typeof WORKFLOW_STAGES)[number];

export type StageGateResult = {
  stage: WorkflowStage;
  canView: boolean;
  canWork: boolean;
  readyToComplete: boolean;
  blockers: string[];
  waitingFor: string;
};

const PROVIDER = 'Penyedia Jasa / Ketua Tim';
const BALAI = 'PIC Balai / Pengguna Jasa';
const DIRECTORATE = 'Direktorat / Pusat';

function isProvider(role: WorkflowRole): boolean {
  return role === PROVIDER;
}

function isBalai(role: WorkflowRole): boolean {
  return role === BALAI;
}

/** User decision 2026-12-05: Tahap 3B is complete only when every 14-day period of the survey schedule is
 * submitted, reviewed "Sesuai" and has its BA. Periods follow the schedule like Stage3BPeriodSelector. */
export function unfinishedScheduledPeriods(state: OperationalWorkflowState): number[] {
  const start = state.project.surveyStartDate, end = state.project.surveyEndDate;
  if (!validDate(start) || !validDate(end) || end < start || days(start, end) > 3660) return [];
  const out: number[] = [];
  for (let n = 1, from = start; from <= end; n++, from = addDays(from, 14)) {
    const c = n === (state.activeCyclePeriod ?? 1) ? state.cycle : state.cycleHistory?.[String(n)];
    const done = !!c && c.periodCompleted === true && c.consistency === 'Konsisten' && c.userReview === 'Sesuai'
      && Boolean(c.certificateId?.trim()) && !c.requiresReview && c.heldRecordIds.length === 0;
    if (!done) out.push(n);
  }
  return out;
}

export function evaluateStageGate(
  state: OperationalWorkflowState,
  stage: WorkflowStage,
  role: WorkflowRole = state.role,
  periodScope?: number,
): StageGateResult {
  const blockers: string[] = [];

  const openCases = pendingQualityCases(state);
  const preparationFinding = openCases.some(c => ['Persiapan', 'Persiapan & SPMK'].includes(c.blockedStage));
  const calibrationFinding = openCases.some(c => c.blockedStage === 'Kalibrasi' || c.calibrationFinding != null);
  const preparationApproved =
    state.project.preparation.reportApproval === 'Disetujui' && !preparationFinding;

  const calibrationApproved = calibrationReady(state) && !calibrationFinding && (!state.serverStage1Review || state.project.surveyTypes.every(type=>surveyCalibrationDone(state,type)));

  const productionApproved = preparationApproved && calibrationApproved && effectiveProductionApproval(state);

  const dailyFinding = openCases.some(c => c.blockedStage === 'Survei harian');
  const dailyRecorded =
    state.project.surveyTypes.length > 0 &&
    state.project.surveyTypes.every(type =>
      state.dailyRecords.some(
        record =>
          record.surveyType === type &&
          record.state === 'Tercatat' &&
          state.project.routes.includes(record.road),
      ),
    );

  const hasOpenPeriodicCorrections = openCases.some(
    correction =>
      (correction.blockedStage === 'Verval 14 hari' ||
       correction.source === 'Konsistensi gagal' ||
       correction.source === 'Temuan proses verval') &&
      (periodScope === undefined || correction.cyclePeriod === undefined || correction.cyclePeriod === periodScope),
  );

  const unfinishedPeriods = unfinishedScheduledPeriods(state).filter(period => periodScope === undefined || period === periodScope);
  const periodicReviewed =
    unfinishedPeriods.length === 0 &&
    !state.cycle.requiresReview &&
    !state.cycle.reviewPendingTypes?.length &&
    !Object.values(state.cycleHistory??{}).some(cycle=>cycle.requiresReview) &&
    state.cycle.periodCompleted === true &&
    state.cycle.consistency === 'Konsisten' &&
    state.cycle.userReview === 'Sesuai' &&
    Boolean(state.cycle.certificateId?.trim()) &&
    state.cycle.heldRecordIds.length === 0 &&
    !hasOpenPeriodicCorrections;

  const submissionValid =
    state.submission.validationStatus === 'VALID';

  const auditsCompleted =
    auditsComplete(state.audits);

  let canWork = false;
  let waitingFor = 'Penyedia Jasa';
  let readyToComplete = false;

  switch (stage) {
    case 'Tahap 0':
      canWork = isProvider(role) || isBalai(role);
      waitingFor = preparationApproved
        ? '-'
        : state.project.preparation.reportApproval === 'Diajukan'
          ? 'PIC Balai / Pengguna Jasa'
          : 'Penyedia Jasa';
      readyToComplete = preparationApproved;

      if (!preparationApproved) {
        blockers.push(
          'Laporan persiapan belum memiliki persetujuan yang disyaratkan.',
        );
      }
      break;

    case 'Tahap 1':
      canWork = isProvider(role) || isBalai(role);
      waitingFor = calibrationApproved ? '-' : calibrationReady(state) ? BALAI : PROVIDER;
      readyToComplete = calibrationApproved;

      if (!calibrationApproved) {
        blockers.push(
          'Checklist atau kelayakan alat/personel belum lengkap.',
        );
      }
      break;

    case 'Tahap 2':
      canWork = isProvider(role) || isBalai(role);
      waitingFor = productionApproved
        ? '-'
        : state.productionApproval === 'Diajukan'
          ? BALAI
          : PROVIDER;

      readyToComplete =
        preparationApproved &&
        calibrationApproved &&
        productionApproved;

      if (!preparationApproved || !calibrationApproved) {
        blockers.push(
          'Prasyarat persiapan dan kalibrasi belum terpenuhi.',
        );
      }

      if (!productionApproved) {
        blockers.push(
          'Persetujuan penggunaan alat/metode belum tercatat.',
        );
      }
      break;

    case 'Tahap 3A':
      canWork = isProvider(role);
      waitingFor = PROVIDER;

      // Tidak ada approval Balai untuk setiap catatan harian.
      readyToComplete =
        productionApproved && dailyRecorded && !dailyFinding;

      if (!productionApproved) {
        blockers.push(
          'Kesiapan penggunaan alat/metode belum disetujui.',
        );
      }

      if (!dailyRecorded) {
        blockers.push(
          'Rekaman survei belum tersedia untuk seluruh jenis dalam paket.',
        );
      }
      break;

    case 'Tahap 3B':
      // Penyedia mengisi pemeriksaan internal.
      // Balai terlibat pada pemeriksaan bersama.
      canWork = isProvider(role) || isBalai(role);

      waitingFor =
        state.cycle.userReview === 'Sesuai'
          ? '-'
          : state.cycle.periodCompleted
            ? BALAI
            : PROVIDER;

      readyToComplete =
        productionApproved && !dailyFinding &&
        periodicReviewed;

      if (!productionApproved) {
        blockers.push(
          'Kesiapan alat/metode belum disetujui.',
        );
      }

      if (!periodicReviewed) {
        blockers.push(
          'V&V berkala, pengesahan, atau tindak lanjut temuan belum lengkap.',
        );
      }
      if (unfinishedPeriods.length) {
        blockers.push(`V&V berkala periode ${unfinishedPeriods.join(', ')} belum selesai (diserahkan, dinilai Sesuai, BA tercatat).`);
      }
      break;

    case 'Tahap 4':
      canWork = isProvider(role) || isBalai(role);
      waitingFor = submissionValid ? '-' : PROVIDER;

      readyToComplete =
        productionApproved && dailyRecorded &&
        periodicReviewed &&
        submissionValid && openCases.length === 0;

      if (!productionApproved || !dailyRecorded || !periodicReviewed) {
        blockers.push(
          'Data pelaksanaan dan hasil pemeriksaan berkala belum siap.',
        );
      }

      if (!submissionValid) {
        blockers.push(
          'Status validasi data belum VALID.',
        );
      }
      break;

    case 'Tahap 5':
      canWork =
        isProvider(role) ||
        isBalai(role) ||
        role === DIRECTORATE;

      waitingFor = auditsCompleted
        ? '-'
        : 'Auditor sesuai tingkat kewenangan';

      readyToComplete =
        productionApproved && dailyRecorded && periodicReviewed && submissionValid && auditsCompleted && openCases.length === 0;

      if (!submissionValid) {
        blockers.push(
          'Data belum memenuhi persyaratan untuk audit.',
        );
      }

      if (!auditsCompleted) {
        blockers.push(
          'Hasil audit pada tingkat yang dipersyaratkan belum lengkap.',
        );
      }
      break;

    case 'Tahap 6':
      canWork = isBalai(role);
      waitingFor =
        state.acceptance.finalAcceptance
          ? '-'
          : BALAI;

      const acceptanceBlockers = finalAcceptanceBlockers(state);
      const accepted = ['Diterima', 'Diterima dengan Catatan'].includes(state.acceptance.acceptanceDecision ?? '');
      readyToComplete =
        productionApproved && dailyRecorded && periodicReviewed && submissionValid && auditsCompleted && openCases.length === 0 &&
        state.acceptance.finalAcceptance === true && accepted && !!state.acceptance.finalAcceptanceBa?.trim() && acceptanceBlockers.length === 0;
      blockers.push(...acceptanceBlockers);
      if (!accepted || !state.acceptance.finalAcceptanceBa?.trim()) blockers.push('Keputusan penerimaan dan referensi BA akhir belum lengkap.');

      if (!auditsCompleted) {
        blockers.push(
          'Hasil audit yang dipersyaratkan belum selesai.',
        );
      }

      if (!state.acceptance.finalAcceptance) {
        blockers.push(
          'Keputusan penerimaan akhir belum tercatat.',
        );
      }
      break;
  }

  if (stage === 'Tahap 0' && preparationFinding) blockers.push('Temuan persiapan masih terbuka.');
  if (stage === 'Tahap 1' && calibrationFinding) blockers.push('Temuan kalibrasi atau personel masih terbuka.');
  if (['Tahap 3A', 'Tahap 3B'].includes(stage) && dailyFinding) blockers.push('Temuan survei harian masih terbuka.');
  if (['Tahap 4', 'Tahap 5', 'Tahap 6'].includes(stage) && openCases.length) blockers.push('Temuan mutu masih terbuka.');
  if (['Tahap 5', 'Tahap 6'].includes(stage) && (!productionApproved || !dailyRecorded || !periodicReviewed)) blockers.push('Prasyarat produksi dan pemeriksaan lapangan belum lengkap.');
  if (stage === 'Tahap 6' && !submissionValid) blockers.push('Penyerahan data belum VALID.');
  // Semua halaman boleh dipratinjau.
  // Ini BUKAN izin untuk mengubah data atau menyetujui hasil.
  return {
    stage,
    canView: true,
    canWork,
    readyToComplete,
    blockers,
    waitingFor,
  };
}

export function evaluateWorkflowGates(
  state: OperationalWorkflowState,
  role: WorkflowRole = state.role,
): StageGateResult[] {
  return WORKFLOW_STAGES.map(stage =>
    evaluateStageGate(state, stage, role),
  );
}
