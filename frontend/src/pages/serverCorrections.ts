/**
 * Server adapter for R28 Tindakan Perbaikan. The package's correction cases (R28 CorrectionCase, one row each) come
 * from /paket/:id/koreksi-r28 and replace the local cases; a commit saves every new case (version 0) and every changed
 * case with the version it was read at. simpan_koreksi_r28 repeats who may do what; correctionMutationError keeps the
 * full R28 checks. The server's submission count (ajuan) numbers the attempts instead of this browser's events.
 */
import { ApiError, apiRequest } from '../auth/client';
import type { CorrectionCase, OperationalWorkflowState, WorkflowRole } from '../workflow/model';
import type { CorrectionRevisionEntry } from '../workflow/correctionRevisionHistory';
import { correctionNextStep, correctionReviewer } from '../workflow/checkpoint09Corrections';
import { correctionDisplayStatus } from '../workflow/correctionPresentation';
import type { ApiRequest } from './serverPreparation';

export type ServerCase = { kasus_id: string; data: CorrectionCase; versi: number; ajuan: number };
export type CorrectionAction = { kasus_id: string; expected_version: number; data: CorrectionCase };
export type CorrectionActions = { creates: CorrectionAction[]; updates: CorrectionAction[] };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const plain = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export function applyServerCorrections(state: OperationalWorkflowState, rows: ServerCase[]): OperationalWorkflowState {
  return {
    ...state,
    corrections: rows.map(row => ({ ...row.data, id: row.kasus_id })),
    serverCorrections: {
      versions: Object.fromEntries(rows.map(row => [row.kasus_id, row.versi])),
      attempts: Object.fromEntries(rows.map(row => [row.kasus_id, row.ajuan])),
      saved: Object.fromEntries(rows.map(row => [row.kasus_id, { ...row.data, id: row.kasus_id }])),
    },
  };
}

/** New and changed cases of one commit; null when no case changed. */
export function correctionActions(prev: OperationalWorkflowState, next: OperationalWorkflowState): CorrectionActions | null {
  if (same(prev.corrections, next.corrections)) return null;
  const meta = prev.serverCorrections;
  if (!meta) throw new Error('Tindakan perbaikan belum tersambung ke server.');
  const before = new Map(prev.corrections.map(c => [c.id, c]));
  const result: CorrectionActions = { creates: [], updates: [] };
  for (const item of next.corrections) {
    const old = before.get(item.id);
    if (!old) result.creates.push({ kasus_id: item.id, expected_version: 0, data: plain(item) });
    else if (!same(old, item)) result.updates.push({ kasus_id: item.id, expected_version: meta.versions[item.id] ?? 0, data: plain(item) });
  }
  return result.creates.length || result.updates.length ? result : null;
}

const browserRequest: ApiRequest = (path, init) => apiRequest(path, init);

export async function readServerCases(packageId: string, signal?: AbortSignal, request: ApiRequest = browserRequest) {
  const result = await request<{ data: ServerCase[] }>(`/paket/${packageId}/koreksi-r28`, { signal });
  if (!Array.isArray(result.data)) throw new Error('Respons tindakan perbaikan dari server tidak sesuai kontrak.');
  return result.data;
}

export type ServerHistoryRow = {
  kasus_id: string; waktu: string; peran: 'provider' | 'pic' | 'direktorat' | null; ajuan: number;
  sebelum: CorrectionCase | null; sesudah: CorrectionCase;
};
const ROLE_OF: Record<string, WorkflowRole> = { provider: 'Penyedia Jasa / Ketua Tim', pic: 'PIC Balai / Pengguna Jasa', direktorat: 'Direktorat / Pusat' };

/**
 * The server's case history (baca_riwayat_koreksi_r28: saves that changed status, decision, retest or verification
 * evidence) as R28 cycle records for the Riwayat tab. Rows saved before the role was recorded take the actor of the
 * step the case left (or, for the opening, the source reviewer), which R28's rules make the only role able to save it.
 */
export function applyServerHistory(state: OperationalWorkflowState, rows: ServerHistoryRow[]): OperationalWorkflowState {
  const sequence = new Map<string, number>();
  const correctionRevisionHistory: CorrectionRevisionEntry[] = rows.map(row => {
    const next = (sequence.get(row.kasus_id) ?? 0) + 1;
    sequence.set(row.kasus_id, next);
    const actor = (row.peran && ROLE_OF[row.peran]) || (row.sebelum ? correctionNextStep(row.sebelum).actor : correctionReviewer(row.sesudah));
    return {
      caseId: row.kasus_id, sequence: next, attempt: row.ajuan, recordedOn: String(row.waktu).slice(0, 10), actor,
      activity: correctionDisplayStatus(row.sesudah), before: row.sebelum ?? undefined, after: row.sesudah,
    };
  });
  return { ...state, correctionRevisionHistory };
}

export async function loadServerCorrections(state: OperationalWorkflowState, signal?: AbortSignal, request: ApiRequest = browserRequest) {
  const [cases, history] = await Promise.all([
    readServerCases(state.project.id, signal, request),
    // History is for reading only: if it fails, the cases still load and the Riwayat tab shows fewer records.
    request<{ data: ServerHistoryRow[] }>(`/paket/${state.project.id}/koreksi-r28/riwayat`, { signal })
      .then(result => {
        if (!Array.isArray(result.data)) throw new Error('Respons riwayat tidak sesuai kontrak.');
        return { rows: result.data, status: 'loaded' as const };
      })
      .catch(error => {
        if (signal?.aborted) throw error;
        return { rows: [], status: error instanceof ApiError && [401,403,404].includes(error.status) ? 'denied' as const : 'failed' as const };
      }),
  ]);
  return { ...applyServerHistory(applyServerCorrections(state, cases), history.rows), serverCorrectionHistory: history.status };
}

export async function runCorrectionActions(packageId: string, actions: CorrectionAction[], request: ApiRequest = browserRequest) {
  for (const { kasus_id, ...body } of actions) {
    await request(`/paket/${packageId}/koreksi-r28/${encodeURIComponent(kasus_id)}`, { method: 'PUT', body: JSON.stringify(body) });
  }
}

/**
 * The package list carries only each package's open-case count (koreksi_terbuka); the Tindakan Perbaikan pages and the
 * dashboard read every package's cases, so load the cases of packages that have open ones. A package that fails to load
 * keeps no marker, so its cases cannot be changed until the package is opened.
 * shortcut: one GET per package with open cases; switch to one list endpoint if packages with open cases reach the hundreds.
 */
export async function loadOpenCorrections(
  packages: Record<string, OperationalWorkflowState>, signal?: AbortSignal, request: ApiRequest = browserRequest,
): Promise<Record<string, OperationalWorkflowState>> {
  const loaded = await Promise.all(Object.entries(packages).map(async ([id, state]) => {
    if (!state.serverStage?.openCorrections) return [id, state] as const;
    try { return [id, applyServerCorrections(state, await readServerCases(id, signal, request))] as const; }
    catch (error) { if (signal?.aborted) throw error; return [id, state] as const; }
  }));
  return Object.fromEntries(loaded);
}

/**
 * R28 saves a case on every key typed into its form. A field edit that keeps the case's status (Penyedia drafting an
 * open proposal, the reviewer typing a note on a submitted one) is kept in the browser and saved shortly after typing
 * stops; every other change (submit, decide, execute, retest, close) is saved at once. These are the only same-status
 * saves simpan_koreksi_r28 accepts.
 */
export function isCaseDraftEdit(before: CorrectionCase, after: CorrectionCase): boolean {
  if (before.status !== after.status || before.retest !== after.retest) return false;
  if (after.status === 'Terbuka') return after.approval === 'Draft' || after.approval === 'Perlu Revisi';
  return after.status === 'Menunggu Persetujuan' && after.approval === before.approval;
}

/** Cases typed in this browser that differ from the server copy; null when none. */
export function caseDraftActions(state: OperationalWorkflowState): CorrectionAction[] | null {
  const meta = state.serverCorrections;
  if (!meta) return null;
  const actions = state.corrections
    .filter(item => meta.saved[item.id] && !same(meta.saved[item.id], item) && isCaseDraftEdit(meta.saved[item.id], item))
    .map(item => ({ kasus_id: item.id, expected_version: meta.versions[item.id] ?? 0, data: plain(item) }));
  return actions.length ? actions : null;
}

/**
 * The server copy after a draft save, keeping any case typed into again while that save ran (pending: save it next).
 */
export function keepTypedCases(current: OperationalWorkflowState, sent: CorrectionAction[], rows: ServerCase[]) {
  const fresh = applyServerCorrections(current, rows);
  const local = new Map(current.corrections.map(c => [c.id, c]));
  let pending = false;
  const corrections = fresh.corrections.map(item => {
    const typed = local.get(item.id), saved = sent.find(a => a.kasus_id === item.id);
    if (typed && saved && !same(plain(typed), saved.data)) { pending = true; return typed; }
    return item;
  });
  return { state: { ...fresh, corrections }, pending };
}

/**
 * Logged-in close: the client saves only that the case is Ditutup. The server then reopens the source stages as R28
 * does (trigger koreksi_r28_tutup_reset_tahap, 2026-12-06: Persiapan back to Perlu Revisi, Tahap 2 back to Draft with the
 * old BA number kept in audit_trail, 3B period review, Tahap 4 back to Draft, audits re-review, Tahap 6 terms and final
 * acceptance cleared); savedParts reads those stages again.
 * shortcut: R28's bridgeInspectionPermit reset is not done on the server (the permit is not stored there).
 */
export function closeServerCase(state: OperationalWorkflowState, caseId: string): OperationalWorkflowState {
  return { ...state, corrections: state.corrections.map(c => c.id === caseId ? { ...c, status: 'Ditutup' as const } : c) };
}
