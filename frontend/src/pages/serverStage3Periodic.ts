/**
 * Server adapter for R28 Tahap 3B "Verifikasi dan Validasi Berkala". The package schedule and every 14-day period
 * (R28 VervalCycle + the period's source-form answers) come from /paket/:id/tahap3b-r28.
 * The active period is a browser choice (same key the R28 period hook writes); switching period sends nothing.
 * Holding records and associated corrective cases are orchestrated by serverWorkflow.
 */
import { apiRequest } from '../auth/client';
import { isExactCyclePeriodSwitch } from '../workflow/cyclePeriodTransition';
import type { OperationalWorkflowState, SurveyType, VervalCycle } from '../workflow/model';
import { readLocal, writeLocal } from '../workflow/repository/localPersistence';
import { SOURCE_FORM_CHANGED } from '../workflow/repository/workflowReconciliation';
import { sourceDocument, sourceDocumentKey } from '../workflow/sourceDocumentModel';
import type { ApiRequest } from './serverPreparation';

type Answers = Record<string, Record<string, string>>;
export type ServerVervalPeriod = {
  periode: number; siklus: Partial<VervalCycle>; jawaban: Answers;
  status: 'BERJALAN' | 'DIAJUKAN' | 'PERLU_PERBAIKAN' | 'DITERIMA'; versi: number;
};
export type ServerVerval = { jadwal: { mulai: string; selesai: string; versi: number } | null; periode: ServerVervalPeriod[] };
export type VervalAction =
  | { kind: 'schedule'; expected_version: number; mulai: string; selesai: string }
  | { kind: 'period'; periode: number; expected_version: number; siklus: Partial<VervalCycle>; jawaban: Answers }
  | { kind: 'activePeriod'; periode: number };

const PHASES = ['consistency', 'internal', 'periodic14'] as const;
const activeKey = (packageId: string) => `jala-stage3b-active-period:${packageId}`;
const scopeOf = (packageId: string, period: number) => period === 1 ? packageId : `${packageId}::period-${period}`;
const same = (a: unknown, b: unknown) => {
  const normalize = (value: unknown) => JSON.stringify(value, (_key, item) => item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]]))
    : item);
  return normalize(a) === normalize(b);
};

/** A period nobody has written yet: nothing checked, nothing reviewed (never the demo values). */
export const blankCycle = (types: SurveyType[]): VervalCycle => ({
  lastCompletedDate: '', selectedTypes: [...types], periodCompleted: false, heldRecordIds: [], checkedProtocols: {},
  iriCoefficientVariation: null, pciAiStandardDeviation: null, pciManualMaxDifferencePercent: null,
  reRatingStatus: 'Belum Diperiksa', consistency: 'Belum Diperiksa', bridgeFieldValidation: false, finalPeriodValidation: false,
  certificateId: '', userReview: 'Belum Diperiksa', userReviewNote: '', surveyReviews: {}, reviewPendingTypes: [],
});

function formKey(state: OperationalWorkflowState, period: number, type: SurveyType, phase: string) {
  const document = sourceDocument(type, phase, state.productionTests.PCI.pciManual !== false);
  if (!document) return null;
  const scope = scopeOf(state.project.id, period);
  return { key: sourceDocumentKey(scope, document.id), derived: document.derivedFrom ? sourceDocumentKey(scope, document.derivedFrom) : undefined };
}

export function applyServerVerval(state: OperationalWorkflowState, data: ServerVerval): OperationalWorkflowState {
  const types = state.project.surveyTypes;
  const cycles: Record<string, VervalCycle> = {};
  const versions: Record<string, number> = {}, statuses: Record<string, string> = {}, answers: Record<string, Answers> = {};
  const fields: Record<string, string[]> = {};
  let changedForms = false;
  for (const row of data.periode) {
    cycles[row.periode] = { ...blankCycle(types), ...row.siklus };
    versions[row.periode] = row.versi;
    statuses[row.periode] = row.status;
    answers[row.periode] = row.jawaban;
    fields[row.periode] = Object.keys(row.siklus);
    for (const [entry, values] of Object.entries(row.jawaban)) {
      const [type, phase] = entry.split(':');
      const form = formKey(state, row.periode, type as SurveyType, phase);
      if (!form) continue;
      const marker = `${form.key}:server-versi`;
      if (readLocal<number>(marker, 0) >= row.versi) continue; // keep this browser's newer draft
      writeLocal(form.key, values);
      writeLocal(marker, row.versi);
      changedForms = true;
    }
  }
  if (changedForms && typeof window !== 'undefined') window.dispatchEvent(new Event(SOURCE_FORM_CHANGED));
  const chosen = Number(readLocal<number>(activeKey(state.project.id), 0));
  const active = Number.isSafeInteger(chosen) && chosen >= 1 ? chosen : data.periode.at(-1)?.periode ?? 1;
  const { [active]: current, ...history } = cycles;
  return {
    ...state,
    project: { ...state.project, surveyStartDate: data.jadwal?.mulai, surveyEndDate: data.jadwal?.selesai },
    activeCyclePeriod: active,
    cycle: current ?? blankCycle(types),
    cycleHistory: history,
    serverVerval: { scheduleVersion: data.jadwal?.versi ?? 0, versions, statuses, answers, fields },
  };
}

/** The period's answers to send: the server's, with this role's own forms taken from this browser. */
function ownAnswers(state: OperationalWorkflowState, period: number, ownPhases: string[], stored: Answers | undefined, includeDerived=false): Answers {
  const jawaban: Answers = { ...stored };
  for (const type of state.project.surveyTypes) for (const phase of PHASES) {
    if (!ownPhases.includes(phase)) continue;
    const form = formKey(state, period, type, phase);
    if (!form) continue;
    const values = readLocal<Record<string, string> | null>(form.key, includeDerived && form.derived ? readLocal(form.derived, null) : null);
    if (values === null) continue;
    if (Object.keys(values).length) jawaban[`${type}:${phase}`] = values; else delete jawaban[`${type}:${phase}`];
  }
  return jawaban;
}

/** Form drafts typed without a commit (e.g. V&V Internal): saved shortly after typing stops; null when nothing differs. */
export function isActiveVervalFormEdit(state: OperationalWorkflowState, edit?: { scope: string; phase: string }): boolean {
  const phases = state.role === 'PIC Balai / Pengguna Jasa' ? ['periodic14'] :
    state.role === 'Penyedia Jasa / Ketua Tim' ? ['consistency', 'internal'] : [];
  return !!edit && phases.includes(edit.phase) && edit.scope === scopeOf(state.project.id, state.activeCyclePeriod ?? 1);
}

export function vervalFormActions(state: OperationalWorkflowState): VervalAction[] | null {
  if (!state.serverVerval || !state.serverStage2Production?.efektif ||
      !state.project.surveyStartDate || !state.project.surveyEndDate) return null;
  return vervalActions(state, { ...state, cycle: { ...state.cycle } });
}

const cyclesOf = (state: OperationalWorkflowState) => ({ ...state.cycleHistory, [String(state.activeCyclePeriod ?? 1)]: state.cycle });

/** R28 Tahap 3B commits as server calls; null when nothing of Tahap 3B changed. */
export function vervalActions(prev: OperationalWorkflowState, next: OperationalWorkflowState): VervalAction[] | null {
  const meta = prev.serverVerval;
  if (!meta) return null;
  const scheduleChanged = prev.project.surveyStartDate !== next.project.surveyStartDate || prev.project.surveyEndDate !== next.project.surveyEndDate;
  const cycleChanged = prev.cycle !== next.cycle || prev.cycleHistory !== next.cycleHistory || prev.activeCyclePeriod !== next.activeCyclePeriod;
  if (!scheduleChanged && !cycleChanged) return null;
  if (!same(prev.dailyRecords, next.dailyRecords)) throw new Error('Tahan data 14 hari belum tersambung ke server.');
  if ((prev.activeCyclePeriod ?? 1) !== (next.activeCyclePeriod ?? 1)) {
    if (scheduleChanged || !isExactCyclePeriodSwitch(prev, next)) throw new Error('Pindah periode tidak boleh disertai perubahan lain.');
    return [{ kind: 'activePeriod', periode: next.activeCyclePeriod ?? 1 }];
  }
  const actions: VervalAction[] = [];
  if (scheduleChanged) {
    const mulai = next.project.surveyStartDate ?? '', selesai = next.project.surveyEndDate ?? '';
    if (!mulai || !selesai) throw new Error('Jadwal survei wajib berisi tanggal mulai dan selesai.');
    actions.push({ kind: 'schedule', expected_version: meta.scheduleVersion, mulai, selesai });
  }
  const before = cyclesOf(prev), after = cyclesOf(next), blank = blankCycle(next.project.surveyTypes);
  const ownPhases = prev.role === 'PIC Balai / Pengguna Jasa' ? ['periodic14'] : ['consistency', 'internal'];
  for (const [key, cycle] of Object.entries(after)) {
    const period = Number(key);
    // A form-only edit (answers in this browser differ from the server) is sent too, so drafts reach the server.
    if (same(before[key], cycle) && same(ownAnswers(next, period, ownPhases, meta.answers[period]), meta.answers[period] ?? {})) continue;
    const storedCycle = new Set(meta.fields[period] ?? []);
    const submitting = cycle.periodCompleted && (!before[key]?.periodCompleted || meta.statuses[period] === 'PERLU_PERBAIKAN');
    // Send what the server already holds, what differs from a blank period, and the scope of a submitted period:
    // a blank field this role does not own is then never seen as a change.
    const plain = JSON.parse(JSON.stringify(cycle)) as Record<string, unknown>;
    const siklus = Object.fromEntries(Object.entries(plain).filter(([name, value]) =>
      storedCycle.has(name) || !same(value, blank[name as keyof VervalCycle]) ||
      (cycle.periodCompleted && (name === 'selectedTypes' || name === 'periodCompleted')) || (submitting && name === 'userReview'))) as Partial<VervalCycle>;
    const jawaban = ownAnswers(next, period, ownPhases, meta.answers[period], submitting);
    actions.push({ kind: 'period', periode: period, expected_version: meta.versions[period] ?? 0, siklus, jawaban });
  }
  return actions.length ? actions : null;
}

const browserRequest: ApiRequest = (path, init) => apiRequest(path, init);

export async function loadServerVerval(state: OperationalWorkflowState, signal?: AbortSignal, request: ApiRequest = browserRequest) {
  const result = await request<{ data: ServerVerval }>(`/paket/${state.project.id}/tahap3b-r28`, { signal });
  if (!result.data || !Array.isArray(result.data.periode)) throw new Error('Respons verval berkala dari server tidak sesuai kontrak.');
  return applyServerVerval(state, result.data);
}

export async function runVervalActions(packageId: string, actions: VervalAction[], request: ApiRequest = browserRequest) {
  for (const action of actions) {
    if (action.kind === 'activePeriod') { writeLocal(activeKey(packageId), action.periode); continue; }
    if (action.kind === 'schedule') {
      const { kind: _kind, ...body } = action;
      await request(`/paket/${packageId}/tahap3b-r28/jadwal`, { method: 'PUT', body: JSON.stringify(body) });
      continue;
    }
    const { kind: _kind, periode, ...body } = action;
    await request(`/paket/${packageId}/tahap3b-r28/periode/${periode}`, { method: 'PUT', body: JSON.stringify(body) });
  }
}
