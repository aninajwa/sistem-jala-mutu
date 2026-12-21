import { apiRequest } from '../auth/client';
import { parseContractDetails } from './serverContractDetails';
import {
  PREPARATION_COORDINATION, PREPARATION_DOCUMENTS, PREPARATION_FIELD_PLAN, PREPARATION_SOURCE_REVIEWS,
  type ApprovalState, type PreparationAnswer, type OperationalWorkflowState, type PreparationState,
} from '../workflow/model';

export type ServerChecklistItem = {
  item_id: number;
  kode?: string;
  bagian?: string;
  uraian?: string;
  jawaban: PreparationAnswer;
  bukti_dokumen_id?: number | null;
  keterangan?: string | null;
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

// R28 document categories the server can store, and the checklist item each one is evidence for.
const SERVER_DOCUMENTS: Record<string, { jenis: 'LAPORAN_PENDAHULUAN' | 'PROGRAM_MUTU'; kode: 'DOK-01' | 'DOK-09' }> = {
  'Laporan Pendahuluan': { jenis: 'LAPORAN_PENDAHULUAN', kode: 'DOK-01' },
  'Program Mutu / Quality Management Plan': { jenis: 'PROGRAM_MUTU', kode: 'DOK-09' },
};
export const serverDocumentTarget = (category: string) => SERVER_DOCUMENTS[category] ?? null;

const STATUS_TO_R28: Record<string, ApprovalState> = { DRAFT: 'Draft', DIAJUKAN: 'Diajukan', PERLU_REVISI: 'Perlu Revisi', DISETUJUI: 'Disetujui' };

/** Puts the server's Tahap 0 checklist and submission into R28's preparation state. */
export function applyServerPreparation(
  state: OperationalWorkflowState,
  checklist: ServerChecklist,
  submission: ServerPreparationSubmission,
): OperationalWorkflowState {
  const itemIds: Record<string, number> = {};
  const gaps: string[] = [];
  const answers: NonNullable<NonNullable<OperationalWorkflowState["serverPreparation"]>["answers"]> = {};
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
      itemIds[`${group.key}:${label}`] = item.item_id;
      answers[`${group.key}:${label}`] = { answer: item.jawaban, note: item.keterangan ?? "" };
      values[label] = (item.jawaban === 'Ya' || (item.jawaban === 'Tidak Ada' || item.jawaban === 'Tidak Berlaku') && !!item.keterangan?.trim()) &&
        (!Object.values(SERVER_DOCUMENTS).some(target => target.kode === code) || !!item.bukti_dokumen_id);
    });
    preparation[group.key] = values;
  }
  const evidence: Record<string, { itemId: number; documentId: number | null }> = {};
  for (const { kode } of Object.values(SERVER_DOCUMENTS)) {
    const item = checklist.items.find(entry => entry.kode === kode);
    if (item && Number.isSafeInteger(item.item_id)) evidence[kode] = { itemId: item.item_id, documentId: item.bukti_dokumen_id ?? null };
  }
  preparation.reportApproval = STATUS_TO_R28[submission.status] ?? 'Draft';
  preparation.reviewerNote = submission.review?.catatan ?? '';
  return {
    ...state,
    project: { ...state.project, preparation },
    serverPreparation: { version: checklist.pengisian.versi, itemIds, gaps, answers, evidence },
  };
}

export type PreparationAction =
  | { kind: 'checklist'; expected_version: number; jawaban: Array<{ item_id: number; jawaban: PreparationAnswer; keterangan?: string }> }
  | { kind: 'submit'; expected_version: number }
  | { kind: 'review'; expected_version: number; keputusan: 'PERLU_REVISI' | 'DISETUJUI'; catatan: string };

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

  const jawaban: Array<{ item_id: number; jawaban: PreparationAnswer; keterangan?: string }> = [];
  for (const group of GROUPS) {
    for (const label of group.labels) {
      const was = Boolean(before[group.key][label]);
      const now = Boolean(after[group.key][label]);
      const key = `${group.key}:${label}`;
      const oldAnswer = meta.answers?.[key], answer = next.serverPreparation?.answers?.[key];
      const rawChanged = answer !== undefined && (oldAnswer?.answer !== answer.answer || oldAnswer?.note !== answer.note);
      if (was === now && !rawChanged) continue;
      const item_id = meta.itemIds[`${group.key}:${label}`];
      if (!item_id) throw new Error(`Butir "${label}" belum tersedia di server.`);
      if (rawChanged) jawaban.push({ item_id, jawaban: answer.answer, keterangan: answer.note });
      else jawaban.push({ item_id, jawaban: now ? 'Ya' : null });
    }
  }
  if (jawaban.length) {
    // An R28 tick (applyPreparationCheck) also resets later stages and sets the report back to Draft locally.
    // Only the answers go to the server; the state is then re-read from the server, which drops those local effects.
    const editable = before.reportApproval === 'Draft' || before.reportApproval === 'Perlu Revisi';
    const statusOk = after.reportApproval === before.reportApproval || after.reportApproval === 'Draft';
    return editable && statusOk ? [{ kind: 'checklist', expected_version, jawaban }] : null;
  }

  // Status changes. R28 also writes local history (events, reviewActivityHistory, ...) and, on a revision
  // request, resets later stages; the server keeps its own audit trail, and the state is re-read afterwards.
  if (before.reportApproval !== after.reportApproval) {
    if (after.reportApproval === 'Diajukan' && (before.reportApproval === 'Draft' || before.reportApproval === 'Perlu Revisi')) {
      return [{ kind: 'submit', expected_version }];
    }
    if (before.reportApproval === 'Diajukan' && (after.reportApproval === 'Disetujui' || after.reportApproval === 'Perlu Revisi')) {
      return [{ kind: 'review', expected_version, keputusan: after.reportApproval === 'Disetujui' ? 'DISETUJUI' : 'PERLU_REVISI', catatan: after.reviewerNote.trim() }];
    }
    return null;
  }
  return null;
}

/** HTTP layer; the browser uses apiRequest, scripts pass one with their own token. */
export type ApiRequest = <T>(path: string, init?: RequestInit) => Promise<T>;
const browserRequest: ApiRequest = (path, init) => apiRequest(path, init);

export async function loadServerPreparation(state: OperationalWorkflowState, signal?: AbortSignal, request: ApiRequest = browserRequest) {
  const id = state.project.id;
  const [checklist, submission, detail] = await Promise.all([
    request<{ data: ServerChecklist }>(`/paket/${id}/checklist-persiapan`, { signal }),
    request<{ data: ServerPreparationSubmission }>(`/paket/${id}/pengajuan-persiapan`, { signal }),
    request<unknown>(`/paket/${id}`, { signal }).then(value => parseContractDetails(value, Number(id))).catch(error => { if (signal?.aborted) throw error; return null; }),
  ]);
  if (!checklist.data?.pengisian || !Array.isArray(checklist.data.items) || !submission.data?.status) {
    throw new Error('Respons persiapan dari server tidak sesuai kontrak.');
  }
  const prepared = applyServerPreparation(state, checklist.data, submission.data);
  return { ...prepared, project: { ...prepared.project, spmkDate: detail?.tgl_spmk ?? '', ppk: detail?.nama_ppk ?? '', contractEndDate: detail?.tgl_selesai ?? undefined, contractDurationDays: detail?.durasi_hari_kalender ?? undefined } };
}

/** Runs the calls in order. Each call bumps the server version, so later ones use the version it returns. */
export async function runPreparationActions(packageId: string, actions: PreparationAction[], request: ApiRequest = browserRequest) {
  let version: number | null = null;
  for (const action of actions) {
    const expected_version: number = version ?? action.expected_version;
    const path = action.kind === 'checklist' ? 'checklist-persiapan' : action.kind === 'submit' ? 'pengajuan-persiapan' : 'pengajuan-persiapan/review';
    const body = action.kind === 'checklist' ? { expected_version, jawaban: action.jawaban }
      : action.kind === 'submit' ? { expected_version }
      : { expected_version, keputusan: action.keputusan, catatan: action.catatan };
    const result = await request<{ data: { versi?: number; pengisian?: { versi?: number } } }>(
      `/paket/${packageId}/${path}`,
      { method: action.kind === 'checklist' ? 'PATCH' : 'POST', body: JSON.stringify(body) },
    );
    version = result.data?.pengisian?.versi ?? result.data?.versi ?? null;
  }
}

export type ServerPreparationDocument = {
  dokumen_id: number;
  judul: string;
  versi_aktif: number;
  jenis_dokumen: { kode: string; nama: string } | null;
  dokumen_versi: Array<{ nama_file: string; ukuran_byte: number; versi_ke: number }>;
};

export async function listPreparationDocuments(packageId: string, signal?: AbortSignal, request: ApiRequest = browserRequest) {
  const result = await request<{ data: ServerPreparationDocument[] }>(`/paket/${packageId}/dokumen`, { signal });
  return Array.isArray(result.data) ? result.data : [];
}

/** Uploads one PDF for a server-backed category, then links it as evidence on its checklist item (DOK-01 / DOK-09). */
export async function uploadPreparationDocument(state: OperationalWorkflowState, category: string, file: File, request: ApiRequest = browserRequest) {
  const target = serverDocumentTarget(category);
  const meta = state.serverPreparation;
  const slot = target && meta?.evidence[target.kode];
  if (!target || !meta || !slot) throw new Error(`Jenis "${category}" belum didukung server.`);
  const form = new FormData();
  form.append('judul', file.name.replace(/\.pdf$/i, '').slice(0, 255) || category);
  form.append('jenis_dokumen', target.jenis);
  form.append('file', file);
  const uploaded = await request<{ data: { dokumen?: { dokumen_id?: number } } }>(`/paket/${state.project.id}/dokumen`, { method: 'POST', body: form });
  const documentId = uploaded.data?.dokumen?.dokumen_id;
  if (typeof documentId !== 'number' || !Number.isSafeInteger(documentId)) throw new Error('Respons upload dari server tidak sesuai kontrak.');
  const linked = await request<{ data: ServerChecklist }>(`/paket/${state.project.id}/checklist-persiapan/bukti`, {
    method: 'PATCH',
    body: JSON.stringify({ expected_version: meta.version, item_id: slot.itemId, bukti_dokumen_id: documentId }),
  });
  const version = linked.data?.pengisian?.versi;
  if (!Number.isSafeInteger(version) || !linked.data?.items?.some(item => item.item_id === slot.itemId && item.bukti_dokumen_id === documentId)) throw new Error("Tautan bukti belum terkonfirmasi. Muat ulang sebelum mencoba kembali.");
  const saved = await request<{data: ServerChecklist}>(`/paket/${state.project.id}/checklist-persiapan`, { method: "PATCH", body: JSON.stringify({ expected_version: version, jawaban: [{ item_id: slot.itemId, jawaban: "Ya" }] }) });
  if (!saved.data?.items?.some(item => item.item_id === slot.itemId && item.jawaban === "Ya" && item.bukti_dokumen_id === documentId)) throw new Error("Bukti tertaut, tetapi centang belum terkonfirmasi. Muat ulang checklist.");
}

/** Save a note using the existing versioned checklist API, preserving the raw answer. */
export async function savePreparationItemNote(state: OperationalWorkflowState, key: string, note: string, request: ApiRequest = browserRequest) {
  const meta = state.serverPreparation;
  const item = meta?.answers?.[key];
  const id = meta?.itemIds[key];
  if (!meta || !item || !id) throw new Error('Butir persiapan belum tersedia.');
  if (note.length > 2000) throw new Error('Catatan maksimal 2000 karakter.');
  const saved = await request<{data: ServerChecklist}>(`/paket/${state.project.id}/checklist-persiapan`, {method: "PATCH", body: JSON.stringify({expected_version: meta.version, jawaban: [{item_id:id, jawaban:item.answer, keterangan:note.trim()}]})});
  if (!saved.data?.items?.some(row => row.item_id === id && (row.keterangan ?? "") === note.trim() && row.jawaban === item.answer)) throw new Error("Catatan belum terkonfirmasi. Muat ulang checklist.");
}

/** Asks usePackageStore to re-read Tahap 0 of the package on screen. */
export const PREPARATION_CHANGED = 'jala-server-preparation-changed';

/** Mirrors the applied checklist contract; submission and evidence are still verified by the server. */
export function preparationAnswerChoices(state: OperationalWorkflowState, group: MapKey, label: string): PreparationAnswer[] {
  const spec = GROUPS.find(entry => entry.key === group);
  const index = spec?.labels.indexOf(label) ?? -1;
  if (!spec || index < 0) return [];
  const code = `${spec.prefix}-${String(index + 1).padStart(2, '0')}`;
  const choices: PreparationAnswer[] = [null, 'Ya', 'Tidak'];
  if (['AWAL-01','AWAL-02','AWAL-03','AWAL-04'].includes(code)) choices.push('Tidak Ada');
  const types = state.project.surveyTypes;
  const covered = (types.includes('Jembatan') && ['AWAL-02','DOK-04'].includes(code)) ||
    (types.includes('Lereng') && code === 'AWAL-04');
  if (!covered && ['AWAL-02','AWAL-04','KOOR-04','DOK-04','DOK-11'].includes(code)) choices.push('Tidak Berlaku');
  const evidence = state.serverPreparation?.evidence[code];
  return evidence && !evidence.documentId ? choices.filter(choice => choice !== 'Ya') : choices;
}

export function editPreparationAnswer(state: OperationalWorkflowState, group: MapKey, label: string, answer: PreparationAnswer, note: string): OperationalWorkflowState {
  const meta = state.serverPreparation;
  const key = `${group}:${label}`;
  if (!meta?.itemIds[key] || !preparationAnswerChoices(state, group, label).includes(answer))
    throw new Error('Pilihan jawaban tidak tersedia untuk butir ini.');
  if (answer !== null && answer !== 'Ya' && !note.trim()) throw new Error('Isi catatan alasan untuk jawaban ini.');
  return { ...state, serverPreparation: { ...meta, answers: { ...meta.answers, [key]: { answer, note: note.trim() } } } };
}
