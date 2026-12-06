/**
 * Server adapter for R28 Tahap 4 "Penyiapan data & gerbang RNI/LRS". The R28 submission state and the answers of the
 * staged (V&V bertahap) source forms come from /paket/:id/tahap4-r28; every Tahap 4 commit saves the whole state.
 * Readiness confirmation and the handover reference are checked by the server (Audit Tingkat 1 Lulus).
 * VALID / Error is recorded by Penyedia with evidence (no SMD integration; the server checks the staged review).
 * Not wired: LRS correction cases.
 */
import { apiRequest } from '../auth/client';
import type { OperationalWorkflowState, SubmissionState, SurveyType } from '../workflow/model';
import { readLocal, writeLocal } from '../workflow/repository/localPersistence';
import { SOURCE_FORM_CHANGED } from '../workflow/repository/workflowReconciliation';
import { sourceDocument, sourceDocumentKey } from '../workflow/sourceDocumentModel';
import type { ApiRequest } from './serverPreparation';

type Answers = Record<string, Record<string, string>>;
export type ServerSubmission = { data: Partial<SubmissionState>; jawaban: Answers; versi: number };
export type SubmissionAction = { expected_version: number; data: Partial<SubmissionState>; jawaban: Answers };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Nothing prepared yet (never the demo values). */
export const blankSubmission = (): SubmissionState => ({
  routeChanged: false, routeLengthDeviation: 0, geometryFormat: '', topologyErrors: 0, stationingConsistent: false,
  rawSeparated: false, cleanedSeparated: false, rniValidatedDate: '', rawFileName: '', cleanedFileName: '', videoLink: '',
  requiredDocuments: {}, internalAudit: {}, internalAuditBa: '', targetSystems: [], validationStatus: 'Draft', validationMessage: '',
  localReadinessConfirmed: false, reviewHandoverReference: '', stagedReviews: {}, coordinatesBoundToLrs: false, formatGlossaryCompliant: false,
});
/** Audit fields belong to Tahap 5 and are not sent from here. */
const NOT_SENT = new Set(['internalAudit', 'internalAuditBa']);

function stagedKey(state: OperationalWorkflowState, type: SurveyType) {
  const document = sourceDocument(type, 'staged', state.productionTests.PCI.pciManual !== false);
  return document ? sourceDocumentKey(state.project.id, document.id) : null;
}

export function applyServerSubmission(state: OperationalWorkflowState, data: ServerSubmission): OperationalWorkflowState {
  let changedForms = false;
  for (const [entry, values] of Object.entries(data.jawaban)) {
    const key = stagedKey(state, entry.split(':')[0] as SurveyType);
    if (!key) continue;
    const marker = `${key}:server-versi`;
    if (readLocal<number>(marker, 0) >= data.versi) continue; // keep this browser's newer draft
    writeLocal(key, values);
    writeLocal(marker, data.versi);
    changedForms = true;
  }
  if (changedForms && typeof window !== 'undefined') window.dispatchEvent(new Event(SOURCE_FORM_CHANGED));
  return {
    ...state,
    submission: { ...blankSubmission(), ...data.data },
    serverSubmission: { version: data.versi, fields: Object.keys(data.data), answers: data.jawaban },
  };
}

/** R28 Tahap 4 commits as one save of the submission state; null when it did not change. */
export function submissionActions(prev: OperationalWorkflowState, next: OperationalWorkflowState): SubmissionAction[] | null {
  const meta = prev.serverSubmission;
  if (!meta || same(prev.submission, next.submission)) return null;
  const blank = blankSubmission() as unknown as Record<string, unknown>;
  const stored = new Set(meta.fields);
  const plain = JSON.parse(JSON.stringify(next.submission)) as Record<string, unknown>;
  // Send what the server holds and what differs from blank: a blank field of the other role is never a change.
  const data = Object.fromEntries(Object.entries(plain).filter(([name, value]) =>
    !NOT_SENT.has(name) && (stored.has(name) || !same(value, blank[name])))) as Partial<SubmissionState>;
  return [{ expected_version: meta.version, data, jawaban: answersToSend(prev.role, next, meta.answers) }];
}

/** The PIC sends this browser's staged forms; the provider keeps the server answers. */
function answersToSend(role: OperationalWorkflowState['role'], state: OperationalWorkflowState, stored: Answers): Answers {
  const jawaban: Answers = { ...stored };
  if (role !== 'PIC Balai / Pengguna Jasa') return jawaban;
  for (const type of state.project.surveyTypes) {
    const key = stagedKey(state, type);
    if (!key) continue;
    const values = readLocal<Record<string, string>>(key, {});
    if (Object.keys(values).length) jawaban[`${type}:staged`] = values; else delete jawaban[`${type}:staged`];
  }
  return jawaban;
}

const sorted = (answers: Answers) => Object.fromEntries(Object.entries(answers).sort(([a], [b]) => a.localeCompare(b))
  .map(([type, values]) => [type, Object.fromEntries(Object.entries(values).sort(([a], [b]) => a.localeCompare(b)))]));

/**
 * R28 keeps the staged (V&V bertahap) form in the browser and never commits it. For the PIC this builds the save of
 * those answers with the stored data unchanged; null when they match the server or the user is not the PIC.
 */
export function stagedFormActions(state: OperationalWorkflowState): SubmissionAction[] | null {
  const meta = state.serverSubmission;
  if (!meta || state.role !== 'PIC Balai / Pengguna Jasa') return null;
  const jawaban = answersToSend(state.role, state, meta.answers);
  if (same(sorted(jawaban), sorted(meta.answers))) return null;
  const plain = JSON.parse(JSON.stringify(state.submission)) as Record<string, unknown>;
  const data = Object.fromEntries(meta.fields.filter(name => name in plain).map(name => [name, plain[name]])) as Partial<SubmissionState>;
  return [{ expected_version: meta.version, data: reopenChangedReviews(state, data, meta.answers, jawaban), jawaban }];
}

/**
 * Option A: a Balai decision rests on the staged form it was made on. When that form changes, the decision of that survey
 * goes back to "Belum Diperiksa", and what depended on it (VALID, local readiness, handover reference) is taken back,
 * in the same save. These are the resets the server lets the PIC make.
 * shortcut: the server does not check this pairing itself; it trusts the PIC browser (an authorised role).
 */
function reopenChangedReviews(state: OperationalWorkflowState, data: Partial<SubmissionState>, stored: Answers, jawaban: Answers): Partial<SubmissionState> {
  const reviews = { ...(data.stagedReviews ?? {}) };
  const reopened = state.project.surveyTypes.filter(type => reviews[type] && reviews[type]!.decision !== 'Belum Diperiksa'
    && !same(sorted({ x: stored[`${type}:staged`] ?? {} }), sorted({ x: jawaban[`${type}:staged`] ?? {} })));
  if (!reopened.length) return data;
  for (const type of reopened) reviews[type] = { ...reviews[type]!, decision: 'Belum Diperiksa', reviewedAt: '' };
  return { ...data, stagedReviews: reviews, localReadinessConfirmed: false, reviewHandoverReference: '',
    ...(data.validationStatus === 'VALID' ? { validationStatus: 'Draft' as const, validationMessage: 'Checklist V&V bertahap berubah; hasil review dan status VALID perlu dicatat ulang.' } : {}) };
}

const browserRequest: ApiRequest = (path, init) => apiRequest(path, init);

export async function loadServerSubmission(state: OperationalWorkflowState, signal?: AbortSignal, request: ApiRequest = browserRequest) {
  const result = await request<{ data: ServerSubmission }>(`/paket/${state.project.id}/tahap4-r28`, { signal });
  if (!result.data || typeof result.data.data !== 'object' || typeof result.data.versi !== 'number') {
    throw new Error('Respons penyiapan data dari server tidak sesuai kontrak.');
  }
  return applyServerSubmission(state, result.data);
}

export async function runSubmissionActions(packageId: string, actions: SubmissionAction[], request: ApiRequest = browserRequest) {
  for (const action of actions) await request(`/paket/${packageId}/tahap4-r28`, { method: 'PUT', body: JSON.stringify(action) });
}
