import { apiRequest } from '../auth/client';
import {
  PREPARATION_COORDINATION, PREPARATION_DOCUMENTS, PREPARATION_FIELD_PLAN, PREPARATION_SOURCE_REVIEWS,
  type ApprovalState, type OperationalWorkflowState, type PreparationState,
} from '../workflow/model';

export type ServerChecklistItem = {
  item_id: number;
  kode?: string;
  bagian?: string;
  uraian?: string;
  jawaban: 'Ya' | 'Tidak' | null;
};
export type ServerChecklist = { paket_id: number; pengisian: { status: string; versi: number }; items: ServerChecklistItem[] };
export type ServerPreparationSubmission = {
  paket_id: number;
  status: string;
  versi: number;
  review: { keputusan: string; catatan: string | null } | null;
};

type MapKey = 'sourceReviews' | 'fieldPlan' | 'coordination' | 'documents';
// Server template JM-PERSIAPAN-TAHAP0 was built from R28's four Tahap 0 lists (same order and text).
const GROUPS: ReadonlyArray<{ key: MapKey; section: string; prefix: string; labels: readonly string[] }> = [
  { key: 'sourceReviews', section: 'Telaah data awal', prefix: 'AWAL', labels: PREPARATION_SOURCE_REVIEWS },
  { key: 'fieldPlan', section: 'Rencana lapangan', prefix: 'LAP', labels: PREPARATION_FIELD_PLAN },
  { key: 'coordination', section: 'Koordinasi', prefix: 'KOOR', labels: PREPARATION_COORDINATION },
  { key: 'documents', section: 'Dokumen persiapan', prefix: 'DOK', labels: PREPARATION_DOCUMENTS },
];

const STATUS_TO_R28: Record<string, ApprovalState> = { DRAFT: 'Draft', DIAJUKAN: 'Diajukan', PERLU_REVISI: 'Perlu Revisi', DISETUJUI: 'Disetujui' };

/** Puts the server's Tahap 0 checklist and submission into R28's preparation state. */
export function applyServerPreparation(
  state: OperationalWorkflowState,
  checklist: ServerChecklist,
  submission: ServerPreparationSubmission,
): OperationalWorkflowState {
  const itemIds: Record<string, number> = {};
  const gaps: string[] = [];
  const preparation: PreparationState = { ...state.project.preparation };
  for (const group of GROUPS) {
    const values: Record<string, boolean> = {};
    group.labels.forEach((label, index) => {
      const code = `${group.prefix}-${String(index + 1).padStart(2, '0')}`;
      const matches = checklist.items.filter(item => item.kode === code);
      const item = matches[0];
      if (matches.length !== 1 || item.bagian !== group.section || item.uraian !== label || !Number.isSafeInteger(item.item_id)) {
        gaps.push(`${code}: butir server tidak sesuai dengan "${label}".`);
        values[label] = false;
        return;
      }
      itemIds[label] = item.item_id;
      values[label] = item.jawaban === 'Ya';
    });
    preparation[group.key] = values;
  }
  preparation.reportApproval = STATUS_TO_R28[submission.status] ?? 'Draft';
  preparation.reviewerNote = submission.review?.catatan ?? '';
  return {
    ...state,
    project: { ...state.project, preparation },
    serverPreparation: { version: checklist.pengisian.versi, itemIds, gaps },
  };
}

export type PreparationAction =
  | { kind: 'checklist'; expected_version: number; jawaban: Array<{ item_id: number; jawaban: 'Ya' | null }> }
  | { kind: 'submit'; expected_version: number }
  | { kind: 'review'; expected_version: number; keputusan: 'PERLU_REVISI' | 'DISETUJUI'; catatan: string };

// R28 bookkeeping that the server keeps itself (audit trail), so it never blocks a save.
const comparable = (state: OperationalWorkflowState) =>
  JSON.stringify({ ...state, events: [], balaiDecisionHistory: undefined, project: { ...state.project, preparation: null } });

/**
 * Server calls for one R28 Tahap 0 save. null = the change has no server endpoint (the save is refused).
 * Throws when a ticked item has no matching server item.
 */
export function preparationActions(prev: OperationalWorkflowState, next: OperationalWorkflowState): PreparationAction[] | null {
  const meta = prev.serverPreparation;
  if (!meta) return null;
  const before = prev.project.preparation;
  const after = next.project.preparation;
  const expected_version = meta.version;

  if (before.reportApproval !== after.reportApproval) {
    if (after.reportApproval === 'Diajukan' && (before.reportApproval === 'Draft' || before.reportApproval === 'Perlu Revisi')) {
      return comparable(prev) === comparable(next) ? [{ kind: 'submit', expected_version }] : null;
    }
    if (before.reportApproval === 'Diajukan' && (after.reportApproval === 'Disetujui' || after.reportApproval === 'Perlu Revisi')) {
      // A revision request also resets later stages locally; the server does that itself.
      if (after.reportApproval === 'Disetujui' && comparable(prev) !== comparable(next)) return null;
      return [{ kind: 'review', expected_version, keputusan: after.reportApproval === 'Disetujui' ? 'DISETUJUI' : 'PERLU_REVISI', catatan: after.reviewerNote.trim() }];
    }
    return null;
  }

  if (comparable(prev) !== comparable(next)) return null;
  const jawaban: Array<{ item_id: number; jawaban: 'Ya' | null }> = [];
  for (const group of GROUPS) {
    for (const label of group.labels) {
      const was = Boolean(before[group.key][label]);
      const now = Boolean(after[group.key][label]);
      if (was === now) continue;
      const item_id = meta.itemIds[label];
      if (!item_id) throw new Error(`Butir "${label}" belum tersedia di server.`);
      jawaban.push({ item_id, jawaban: now ? 'Ya' : null });
    }
  }
  return jawaban.length ? [{ kind: 'checklist', expected_version, jawaban }] : null;
}

export async function loadServerPreparation(state: OperationalWorkflowState, signal?: AbortSignal) {
  const id = state.project.id;
  const [checklist, submission] = await Promise.all([
    apiRequest<{ data: ServerChecklist }>(`/paket/${id}/checklist-persiapan`, { signal }),
    apiRequest<{ data: ServerPreparationSubmission }>(`/paket/${id}/pengajuan-persiapan`, { signal }),
  ]);
  if (!checklist.data?.pengisian || !Array.isArray(checklist.data.items) || !submission.data?.status) {
    throw new Error('Respons persiapan dari server tidak sesuai kontrak.');
  }
  return applyServerPreparation(state, checklist.data, submission.data);
}

/** Runs the calls in order. Each call bumps the server version, so later ones use the version it returns. */
export async function runPreparationActions(packageId: string, actions: PreparationAction[]) {
  let version: number | null = null;
  for (const action of actions) {
    const expected_version: number = version ?? action.expected_version;
    const path = action.kind === 'checklist' ? 'checklist-persiapan' : action.kind === 'submit' ? 'pengajuan-persiapan' : 'pengajuan-persiapan/review';
    const body = action.kind === 'checklist' ? { expected_version, jawaban: action.jawaban }
      : action.kind === 'submit' ? { expected_version }
      : { expected_version, keputusan: action.keputusan, catatan: action.catatan };
    const result = await apiRequest<{ data: { versi?: number; pengisian?: { versi?: number } } }>(
      `/paket/${packageId}/${path}`,
      { method: action.kind === 'checklist' ? 'PATCH' : 'POST', body: JSON.stringify(body) },
    );
    version = result.data?.pengisian?.versi ?? result.data?.versi ?? null;
  }
}
