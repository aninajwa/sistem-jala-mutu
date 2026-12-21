/** One entry point for the wired R28 stages: read all of them, map one commit to the calls of its stage. */
import type { OperationalWorkflowState } from '../workflow/model';
import { apiRequest } from '../auth/client';
import { calibrationActions, loadServerCalibration, loadServerScope, runCalibrationActions, type CalibrationAction } from './serverCalibration';
import { loadServerPreparation, preparationActions, runPreparationActions, type ApiRequest, type PreparationAction } from './serverPreparation';
import {
  browserAnswerStore, loadServerStage1Review, runStage1ReviewActions, stage1ReviewActions,
  type AnswerStore, type Stage1ReviewAction,
} from './serverStage1Review';
import { blankSubmission, loadServerSubmission, runSubmissionActions, submissionActions, type SubmissionAction } from './serverStage4Submission';
import { auditActions, blankAudits, loadServerAudit, runAuditActions, type AuditAction } from './serverStage5Audit';
import { acceptanceActions, blankAcceptance, loadServerAcceptance, runAcceptanceActions, type AcceptanceAction } from './serverStage6Acceptance';
import { blankCycle, loadServerVerval, runVervalActions, vervalActions, type VervalAction } from './serverStage3Periodic';
import { dailyActions, loadServerDaily, loadServerRoutes, loadServerWorkObjects, runDailyActions, type DailyAction } from './serverStage3Daily';
import { correctionActions, loadServerCorrections, runCorrectionActions, type CorrectionActions } from './serverCorrections';
import { applyServerStage2Production, loadServerStage2Production, runStage2ProductionActions, stage2ProductionActions, type Stage2ProductionAction } from './serverStage2Production';

/** Stage actions; cases opened or changed in the same commit travel along (corrections). */
export type ServerActions = (
  | { stage: 'preparation'; actions: PreparationAction[] }
  | { stage: 'calibration'; actions: CalibrationAction[] }
  | { stage: 'calibrationReview'; actions: Stage1ReviewAction[] }
  | { stage: 'production'; actions: Stage2ProductionAction[] }
  | { stage: 'daily'; actions: DailyAction[]; hold?: VervalAction[] }
  | { stage: 'verval'; actions: VervalAction[] }
  | { stage: 'submission'; actions: SubmissionAction[] }
  | { stage: 'audit'; actions: AuditAction[] }
  | { stage: 'acceptance'; actions: AcceptanceAction[] }
  | { stage: 'corrections'; actions: [] }
) & { corrections?: CorrectionActions };

type Marker = 'serverPreparation' | 'serverCalibration' | 'serverStage1Review' | 'serverStage2Production' | 'serverRoutes' | 'serverWorkObjects' | 'serverDaily' | 'serverVerval' | 'serverSubmission' | 'serverAudit' | 'serverAcceptance' | 'serverCorrections';
type Part = {
  label: string;
  load: (state: OperationalWorkflowState, signal: AbortSignal | undefined, request: ApiRequest | undefined, answers: AnswerStore) => Promise<OperationalWorkflowState>;
  /** Server marker that enables this part's writes; dropped when the part fails, so writes stay "belum tersambung". */
  marker?: Marker;
  /** What to show when the part fails instead of local sample values. */
  empty?: (state: OperationalWorkflowState) => OperationalWorkflowState;
};
const PARTS: Part[] = [
  { label: 'Lingkup survei', load: (s, signal, request) => loadServerScope(s, signal, request) },
  { label: 'Ruas paket', load: (s, signal, request) => loadServerRoutes(s, signal, request), marker: 'serverRoutes', empty: s => ({ ...s, project: { ...s.project, routes: [] } }) },
  { label: 'Objek pekerjaan', load: (s, signal, request) => loadServerWorkObjects(s, signal, request), marker: 'serverWorkObjects' },
  { label: 'Persiapan (Tahap 0)', load: (s, signal, request) => loadServerPreparation(s, signal, request), marker: 'serverPreparation' },
  { label: 'Penugasan kalibrasi (Tahap 1)', load: (s, signal, request) => loadServerCalibration(s, signal, request), marker: 'serverCalibration' },
  { label: 'Pemeriksaan kalibrasi (Tahap 1)', load: loadServerStage1Review, marker: 'serverStage1Review', empty: s => ({...s,calibrationChecklist:{IRI:false,PCI:false,Lendutan:false,Jembatan:false,Lereng:false,Drainase:false,'Lalu Lintas':false,RNI:false},calibrationReviews:{}}) },
  { label: 'Validasi produksi (Tahap 2)', load: (s, signal, request) => loadServerStage2Production(s, signal, request), marker: 'serverStage2Production',
    empty: s => applyServerStage2Production(s, { paket_id: 0, produksi: [], pengajuan: { status: 'DRAFT', versi: 0, catatan_penyedia: '', catatan_pic: '', nomor_ba: '', diajukan_pada: null, direview_pada: null, efektif: false } }) },
  { label: 'Survei harian (Tahap 3A)', load: (s, signal, request) => loadServerDaily(s, signal, request), marker: 'serverDaily', empty: s => ({ ...s, dailyRecords: [] }) },
  { label: 'Verval berkala (Tahap 3B)', load: (s, signal, request) => loadServerVerval(s, signal, request), marker: 'serverVerval',
    empty: s => ({ ...s, cycle: blankCycle(s.project.surveyTypes), cycleHistory: {}, activeCyclePeriod: 1, project: { ...s.project, surveyStartDate: undefined, surveyEndDate: undefined } }) },
  { label: 'Penyiapan data (Tahap 4)', load: (s, signal, request) => loadServerSubmission(s, signal, request), marker: 'serverSubmission',
    empty: s => ({ ...s, submission: blankSubmission() }) },
  { label: 'Audit (Tahap 5)', load: (s, signal, request) => loadServerAudit(s, signal, request), marker: 'serverAudit',
    empty: s => ({ ...s, audits: blankAudits() }) },
  { label: 'Penerimaan (Tahap 6)', load: (s, signal, request) => loadServerAcceptance(s, signal, request), marker: 'serverAcceptance',
    empty: s => ({ ...s, acceptance: blankAcceptance() }) },
  { label: 'Tindakan perbaikan', load: (s, signal, request) => loadServerCorrections(s, signal, request), marker: 'serverCorrections',
    empty: s => ({ ...s, corrections: [] }) },
];

/**
 * Reads every wired stage independently: a part that fails (gate off, server error) is listed in `issues`
 * and loses its server marker; the parts that loaded still show. Only an abort stops the whole read.
 */
export async function loadServerWorkflowParts(state: OperationalWorkflowState, signal?: AbortSignal, request?: ApiRequest, answers: AnswerStore = browserAnswerStore, only?: Marker[]) {
  const parts = only ? PARTS.filter(part => part.marker && only.includes(part.marker)) : PARTS;
  // Speed: every part first runs at once on the starting state, so their GET calls go out together and are
  // kept for this read. The ordered pass below then reuses them; a call that depends on an earlier part
  // (another path) is simply fetched then. Writes are never cached.
  const base: ApiRequest = request ?? ((path, init) => apiRequest(path, init));
  const reads = new Map<string, Promise<unknown>>();
  const cached: ApiRequest = <T,>(path: string, init?: RequestInit) => {
    if ((init?.method ?? 'GET') !== 'GET' || init?.body) return base<T>(path, init);
    let read = reads.get(path);
    // One retry: under load the database sometimes answers 503 ("sedang sibuk"); a part that fails shows empty values.
    if (!read) { read = base<T>(path, init).catch(() => { if (signal?.aborted) throw signal.reason; return base<T>(path, init); }); read.catch(() => undefined); reads.set(path, read); }
    return read as Promise<T>;
  };
  await Promise.all(parts.map(part => part.load(state, signal, cached, answers).catch(() => undefined)));
  if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
  request = cached;
  let current = state;
  const issues: string[] = [];
  for (const part of parts) {
    try {
      current = await part.load(current, signal, request, answers);
    } catch (error) {
      if (signal?.aborted) throw error;
      issues.push(`${part.label}: ${error instanceof Error ? error.message : 'gagal dimuat'}`);
      if (part.empty) current = part.empty(current);
      if (part.marker) { const { [part.marker]: _dropped, ...rest } = current; current = rest; }
    }
  }
  return { state: current, issues };
}

/** Strict read for scripts: any part that fails is an error. */
export async function loadServerWorkflow(state: OperationalWorkflowState, signal?: AbortSignal, request?: ApiRequest, answers: AnswerStore = browserAnswerStore) {
  const { state: loaded, issues } = await loadServerWorkflowParts(state, signal, request, answers);
  if (issues.length) throw new Error(issues.join(' · '));
  return loaded;
}

const STAGE_PART: Record<Exclude<ServerActions['stage'], 'corrections'>, Marker> = {
  preparation: 'serverPreparation', calibration: 'serverCalibration', calibrationReview: 'serverStage1Review',
  production: 'serverStage2Production', daily: 'serverDaily', verval: 'serverVerval', submission: 'serverSubmission',
  audit: 'serverAudit', acceptance: 'serverAcceptance',
};
/** The parts a save wrote, for a quick reload between queued saves (the full reload follows the last one). */
export function savedParts(actions: ServerActions): Marker[] {
  const parts: Marker[] = actions.stage === 'corrections' ? [] : [STAGE_PART[actions.stage]];
  // A daily save makes the server mark Tahap 3B–6 for re-review (trigger harian_r28_tandai_review).
  if (actions.stage === 'daily') parts.push('serverWorkObjects', 'serverVerval', 'serverSubmission', 'serverAudit', 'serverAcceptance');
  if (!actions.corrections) return parts;
  // Closing a case makes the server reopen Tahap 0, 2 and 3B–6 (trigger koreksi_r28_tutup_reset_tahap).
  const closes = actions.corrections.updates.some(u => u.data.status === 'Ditutup');
  const reopened: Marker[] = closes
    ? ['serverPreparation', 'serverStage2Production', 'serverVerval', 'serverSubmission', 'serverAudit', 'serverAcceptance'] : [];
  return [...new Set<Marker>([...parts, 'serverCorrections', ...reopened])];
}

/** Null when the commit touches nothing that is wired to the server. */
export function serverActions(prev: OperationalWorkflowState, next: OperationalWorkflowState, answers: AnswerStore = browserAnswerStore): ServerActions | null {
  const corrections = correctionActions(prev, next);
  const stage = stageActions(prev, next, answers);
  if (stage) return corrections ? { ...stage, corrections } : stage;
  return corrections ? { stage: 'corrections', actions: [], corrections } : null;
}

function stageActions(prev: OperationalWorkflowState, next: OperationalWorkflowState, answers: AnswerStore): ServerActions | null {
  // A daily record save also marks Tahap 3B/4/5/6 for re-review in R28 (recordDailyChange); the record is what goes to
  // the server and trigger harian_r28_tandai_review sets those marks there.
  const daily = dailyActions(prev, next);
  if (daily) {
    // R28 "Tahan data periode" holds records and records the hold on the 3B period in one commit: save both.
    const holds = next.cycle.heldRecordIds.length > prev.cycle.heldRecordIds.length;
    const hold = holds ? vervalActions({ ...prev, dailyRecords: next.dailyRecords }, next) : null;
    return hold ? { stage: 'daily', actions: daily, hold } : { stage: 'daily', actions: daily };
  }
  const preparation = preparationActions(prev, next);
  if (preparation) return { stage: 'preparation', actions: preparation };
  const calibration = calibrationActions(prev, next);
  if (calibration) return { stage: 'calibration', actions: calibration };
  const review = stage1ReviewActions(prev, next, answers);
  if (review) return { stage: 'calibrationReview', actions: review };
  const production = stage2ProductionActions(prev, next);
  if (production) return { stage: 'production', actions: production };
  const verval = vervalActions(prev, next);
  if (verval) return { stage: 'verval', actions: verval };
  const submission = submissionActions(prev, next);
  if (submission) return { stage: 'submission', actions: submission };
  const audit = auditActions(prev, next);
  if (audit) return { stage: 'audit', actions: audit };
  const acceptance = acceptanceActions(prev, next);
  if (acceptance) return { stage: 'acceptance', actions: acceptance };
  return null;
}

/** New cases first (an audit rejection needs its case), then the stage, then changed cases. */
export async function runServerActions(packageId: string, actions: ServerActions, request?: ApiRequest) {
  if (actions.corrections) await runCorrectionActions(packageId, actions.corrections.creates, request);
  await runStageActions(packageId, actions, request);
  if (actions.corrections) await runCorrectionActions(packageId, actions.corrections.updates, request);
}

export class PartialRecordHold extends Error {
  constructor(readonly confirmed:number,readonly total:number){
    super(`Periode tersimpan; ${confirmed}/${total} rekaman telah dikonfirmasi. Memeriksa ulang sebelum melanjutkan.`);
  }
}
async function runRecordHold(packageId:string,hold:VervalAction[],daily:DailyAction[],request?:ApiRequest){
 await runVervalActions(packageId,hold,request);
 let confirmed=0;
 try{
  for(const action of daily){await runDailyActions(packageId,[action],request);confirmed++;}
 }catch{throw new PartialRecordHold(confirmed,daily.length);}
}

function runStageActions(packageId: string, actions: ServerActions, request?: ApiRequest) {
  if (actions.stage === 'corrections') return Promise.resolve();
  if (actions.stage === 'preparation') return runPreparationActions(packageId, actions.actions, request);
  if (actions.stage === 'calibration') return runCalibrationActions(packageId, actions.actions, request);
  if (actions.stage === 'calibrationReview') return runStage1ReviewActions(packageId, actions.actions, request);
  if (actions.stage === 'production') return runStage2ProductionActions(packageId, actions.actions, request);
  if (actions.stage === 'submission') return runSubmissionActions(packageId, actions.actions, request);
  if (actions.stage === 'acceptance') return runAcceptanceActions(packageId, actions.actions, request);
  if (actions.stage === 'audit') return runAuditActions(packageId, actions.actions, request);
  if (actions.stage === 'verval') return runVervalActions(packageId, actions.actions, request);
  // The period first: the daily saves bump its version (trigger), so the period's expected version must come first.
  if(actions.hold)return runRecordHold(packageId,actions.hold,actions.actions,request);
  return runDailyActions(packageId,actions.actions,request);
}

/**
 * Pages that sum up every package in scope (dashboard queue, review lists, cases, analysis, reports, documents,
 * notifications) need each package's stages, not only the summary of the package list; without them they show
 * blank stages as missing work. The package pages read only the package on screen.
 */
const ALL_PACKAGE_ROUTES = ['/notifications', '/reports', '/compliance', '/verification', '/actions', '/documents'];
export function readsEveryPackage(location: string) {
  return location === '/' || ALL_PACKAGE_ROUTES.some(route => location === route || location.startsWith(route + '/') || location.startsWith(route + '?'));
}
