/**
 * Server adapter for R28 Tahap 5 "Audit tingkat 1-3". Each level (R28 AuditLevel) and the answers of its audit source
 * forms come from /paket/:id/tahap5-r28; a commit saves the active role's own level (Tingkat 1 Penyedia, Tingkat 2 PIC,
 * Tingkat 3 Direktorat). The Penyedia may also answer an open Tingkat 2 or 3 clarification. Flags R28 sets on other
 * levels (requiresReview) are set again by the server. Ditolak is saved with the correction cases it opens.
 * shortcut: R28's acceptance reset on rejection (finalReport, finalAcceptance, T3/T4) is not sent; the server refuses new
 * acceptance until Audit 3 passes again.
 */
import { apiRequest } from '../auth/client';
import type { AuditLevel, OperationalWorkflowState, SurveyType } from '../workflow/model';
import { readLocal, writeLocal } from '../workflow/repository/localPersistence';
import { SOURCE_FORM_CHANGED } from '../workflow/repository/workflowReconciliation';
import { sourceDocument, sourceDocumentKey } from '../workflow/sourceDocumentModel';
import type { ApiRequest } from './serverPreparation';

type Answers = Record<string, Record<string, string>>;
type Level = 1 | 2 | 3;
export type ServerAuditLevel = { tingkat: Level; data: AuditLevel; jawaban: Answers; versi: number };
export type ServerAudit = { tingkat: ServerAuditLevel[] };
export type AuditAction = { tingkat: Level; expected_version: number; data: AuditLevel; jawaban: Answers };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const plain = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const blankLevel = (level: Level): AuditLevel => ({ level, status: 'Belum Dimulai', sampleIds: [], decisionNote: '', baNumber: '', bridgeTrustScore: 0 });
/** No audit started (never the demo values). */
export const blankAudits = (): OperationalWorkflowState['audits'] => [blankLevel(1), blankLevel(2), blankLevel(3)];

const ownLevel = (role: OperationalWorkflowState['role']): Level | null =>
  role === 'Penyedia Jasa / Ketua Tim' ? 1 : role === 'PIC Balai / Pengguna Jasa' ? 2 : role === 'Direktorat / Pusat' ? 3 : null;

function formKey(state: OperationalWorkflowState, type: SurveyType, level: Level) {
  const document = sourceDocument(type, 'audit', state.productionTests.PCI.pciManual !== false, level);
  return document ? sourceDocumentKey(`${state.project.id}::audit-${level}`, document.id) : null;
}

export function applyServerAudit(state: OperationalWorkflowState, data: ServerAudit): OperationalWorkflowState {
  const seen = new Set<number>();
  for (const row of data.tingkat) {
    if (![1, 2, 3].includes(row.tingkat) || seen.has(row.tingkat) || row.data.level !== row.tingkat) {
      throw new Error('Identitas tingkat audit tidak sesuai; perlu rekonsiliasi.');
    }
    seen.add(row.tingkat);
  }
  const audits = blankAudits();
  const versions: Record<number, number> = {}, answers: Record<number, Answers> = {};
  let changedForms = false;
  for (const row of data.tingkat) {
    audits[row.tingkat - 1] = { ...blankLevel(row.tingkat), ...row.data, level: row.tingkat };
    versions[row.tingkat] = row.versi;
    answers[row.tingkat] = row.jawaban;
    for (const type of state.project.surveyTypes) {
      const values = row.jawaban[`${type}:audit`] ?? {};
      const key = formKey(state, type, row.tingkat);
      if (!key) continue;
      const marker = `${key}:server-versi`;
      if (readLocal<number>(marker, -1) >= row.versi) continue; // keep this browser's newer draft
      writeLocal(key, values);
      writeLocal(marker, row.versi);
      changedForms = true;
    }
  }
  if (changedForms && typeof window !== 'undefined') window.dispatchEvent(new Event(SOURCE_FORM_CHANGED));
  return { ...state, audits, serverAudit: { versions, answers } };
}

/** The level's stored answers overlaid with this browser's audit forms. */
function answersToSend(state: OperationalWorkflowState, level: Level): Answers {
  const jawaban: Answers = { ...(state.serverAudit?.answers[level] ?? {}) };
  for (const type of state.project.surveyTypes) {
    const key = formKey(state, type, level);
    if (!key) continue;
    const values = readLocal<Record<string, string>>(key, {});
    if (Object.keys(values).length) jawaban[`${type}:audit`] = values; else delete jawaban[`${type}:audit`];
  }
  return jawaban;
}

/** R28 Tahap 5 commits as saves of the role's own level; null when no audit changed. */
export function auditActions(prev: OperationalWorkflowState, next: OperationalWorkflowState): AuditAction[] | null {
  const meta = prev.serverAudit;
  if (!meta || same(prev.audits, next.audits)) return null;
  // A rejection's new cases go with it (serverActions saves them first); simpan_audit_r28 needs an open case.
  const own = ownLevel(prev.role);
  if (!own) throw new Error('Peran aktif tidak mengisi audit.');
  if (own === 2 && next.audits[2].status !== prev.audits[2].status) throw new Error('Audit Tingkat 3 diisi oleh Direktorat.');
  const actions: AuditAction[] = [];
  if (!same(prev.audits[own - 1], next.audits[own - 1])) {
    actions.push({ tingkat: own, expected_version: meta.versions[own] ?? 0, data: plain(next.audits[own - 1]), jawaban: answersToSend(next, own) });
  }
  // R28 checks the response (respondAuditClarification); the server checks that only the last response was added.
  for (const tingkat of own === 1 ? [2, 3] as const : []) {
    const before = prev.audits[tingkat - 1].clarifications ?? [], after = next.audits[tingkat - 1].clarifications ?? [];
    if (after.length && after.length === before.length && !before.at(-1)?.response && after.at(-1)?.response) {
      actions.push({ tingkat, expected_version: meta.versions[tingkat] ?? 0,
        data: plain({ ...prev.audits[tingkat - 1], clarifications: after }), jawaban: meta.answers[tingkat] ?? {} });
    }
  }
  return actions.length ? actions : null;
}

/**
 * R28 commits audit form answers only when a passed level must be re-checked. For the auditor this builds the save of
 * the answers with the level unchanged; null when they match the server.
 */
export function auditFormActions(state: OperationalWorkflowState): AuditAction[] | null {
  const meta = state.serverAudit, own = ownLevel(state.role);
  if (!meta || !own) return null;
  const jawaban = answersToSend(state, own);
  const sorted = (answers: Answers) => Object.keys(answers).sort().map(type => [type, Object.keys(answers[type]).sort().map(k => [k, answers[type][k]])]);
  if (same(sorted(jawaban), sorted(meta.answers[own] ?? {}))) return null;
  return [{ tingkat: own, expected_version: meta.versions[own] ?? 0, data: plain(state.audits[own - 1]), jawaban }];
}

const browserRequest: ApiRequest = (path, init) => apiRequest(path, init);

export async function loadServerAudit(state: OperationalWorkflowState, signal?: AbortSignal, request: ApiRequest = browserRequest) {
  const result = await request<{ data: ServerAudit }>(`/paket/${state.project.id}/tahap5-r28`, { signal });
  if (!result.data || !Array.isArray(result.data.tingkat)) throw new Error('Respons audit dari server tidak sesuai kontrak.');
  return applyServerAudit(state, result.data);
}

export async function runAuditActions(packageId: string, actions: AuditAction[], request: ApiRequest = browserRequest) {
  for (const { tingkat, ...body } of actions) {
    await request(`/paket/${packageId}/tahap5-r28/${tingkat}`, { method: 'PUT', body: JSON.stringify(body) });
  }
}
