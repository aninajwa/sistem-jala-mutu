/**
 * Server adapter for R28 Tahap 1 langkah 2: "Simpan hasil checklist" per survey (with the source-form answers),
 * PIC review per survey x subject and the provider's response. The package confirmation that opens Tahap 2
 * on the server is derived by the RPCs; it is read back into state.serverStage1Review.konfirmasi.
 */
import { apiRequest } from '../auth/client';
import { CALIBRATION_REVIEW_SUBJECTS, calibrationReviewEntries } from '../workflow/calibrationReview';
import {
  SURVEY_TYPES, type CalibrationReview, type CalibrationReviewEntry, type CalibrationReviewSubject,
  type OperationalWorkflowState, type SurveyType,
} from '../workflow/model';
import { readLocal, writeLocal } from '../workflow/repository/localPersistence';
import { SOURCE_FORM_CHANGED } from '../workflow/repository/workflowReconciliation';
import { sourceDocument, sourceDocumentKey } from '../workflow/sourceDocumentModel';
import { surveyKode } from './serverCalibration';
import type { ApiRequest } from './serverPreparation';

type Result = CalibrationReviewEntry['result'];
type ServerHistory = { result: Result; note: string; evidenceReference: string; reviewedAt: string; sourceSignature: string; response: { note: string; reference?: string; respondedAt: string } | null };
export type ServerStage1Review = {
  paket_id: number;
  survei: Array<{ kode: string; jawaban_form: Record<string, string>; checklist_selesai: boolean; versi: number }>;
  review: Array<{
    kode: string; subjek: CalibrationReviewSubject; hasil: Result; catatan: string; referensi_bukti: string; tanda_sumber: string;
    diperiksa_pada: string; tanggapan: { note: string; reference?: string; respondedAt: string } | null; riwayat: ServerHistory[];
    versi: number; terkini: boolean;
  }>;
  konfirmasi: { status: string; versi: number; catatan: string | null; snapshot_sesuai: boolean; stage2_allowed: boolean };
};
export type Stage1ReviewAction =
  | { kind: 'checklist'; kode: string; expected_version: number; jawaban: Record<string, string>; selesai: boolean }
  | { kind: 'review'; kode: string; subjek: CalibrationReviewSubject; expected_version: number; hasil: Result; catatan: string; referensi_bukti: string; tanda_sumber: string }
  | { kind: 'response'; kode: string; subjek: CalibrationReviewSubject; expected_version: number; catatan: string; referensi: string };

/** Where the R28 source form keeps its answers: localStorage in the browser, memory in scripts and tests. */
export type AnswerStore = {
  read(state: OperationalWorkflowState, type: SurveyType): Record<string, string>;
  /** Stores server answers unless this browser already holds them (same or newer server version). */
  write(state: OperationalWorkflowState, type: SurveyType, answers: Record<string, string>, version: number): void;
};
export function memoryAnswerStore(): AnswerStore {
  const data = new Map<string, { answers: Record<string, string>; version: number }>();
  const key = (state: OperationalWorkflowState, type: SurveyType) => `${state.project.id}:${type}`;
  return {
    read: (state, type) => ({ ...data.get(key(state, type))?.answers }),
    write: (state, type, answers, version) => {
      const current = data.get(key(state, type));
      if (!current || version === 0 || version > current.version) data.set(key(state, type), { answers: { ...answers }, version });
    },
  };
}
const formKey = (state: OperationalWorkflowState, type: SurveyType) => {
  const document = sourceDocument(type, 'calibration', state.productionTests.PCI.pciManual !== false);
  return document ? { key: sourceDocumentKey(state.project.id, document.id), derived: document.derivedFrom ? sourceDocumentKey(state.project.id, document.derivedFrom) : undefined } : null;
};
/** Same keys the R28 form (SourceDocumentChecklist) and calibrationSourceSignature read. */
export const browserAnswerStore: AnswerStore = {
  read(state, type) {
    const form = formKey(state, type);
    return form ? readLocal<Record<string, string>>(form.key, form.derived ? readLocal(form.derived, {}) : {}) : {};
  },
  write(state, type, answers, version) {
    const form = formKey(state, type);
    if (!form) return;
    const marker = `${form.key}:server-versi`;
    if (readLocal<number>(marker, 0) >= version) return; // keep this browser's newer draft
    writeLocal(form.key, answers);
    writeLocal(marker, version);
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(SOURCE_FORM_CHANGED));
  },
};

const TYPE_BY_KODE = Object.fromEntries(SURVEY_TYPES.map(type => [surveyKode(type), type])) as Record<string, SurveyType>;
const reviewKey = (type: SurveyType, subject: CalibrationReviewSubject) => `${type}:${subject}`;

export function applyServerStage1Review(state: OperationalWorkflowState, data: ServerStage1Review, answers: AnswerStore): OperationalWorkflowState {
  const surveyVersions: Record<string, number> = {}, reviewVersions: Record<string, number> = {};
  const calibrationChecklist = Object.fromEntries(SURVEY_TYPES.map(type => [type, false])) as Record<SurveyType, boolean>;
  for (const row of data.survei) {
    const type = TYPE_BY_KODE[row.kode];
    if (!type) continue;
    calibrationChecklist[type] = row.checklist_selesai;
    surveyVersions[type] = row.versi;
    answers.write(state, type, row.jawaban_form, row.versi);
  }
  const calibrationReviews: Partial<Record<SurveyType, CalibrationReview>> = {};
  for (const row of [...data.review].sort((a, b) => a.diperiksa_pada.localeCompare(b.diperiksa_pada))) {
    const type = TYPE_BY_KODE[row.kode];
    if (!type) continue;
    reviewVersions[reviewKey(type, row.subjek)] = row.versi;
    const entry: CalibrationReviewEntry = {
      result: row.hasil, note: row.catatan, evidenceReference: row.referensi_bukti, reviewedAt: row.diperiksa_pada,
      reviewer: 'PIC Balai / Pengguna Jasa', sourceSignature: row.tanda_sumber,
      ...(row.tanggapan ? { response: row.tanggapan } : {}),
      history: row.riwayat.map(old => ({
        result: old.result, note: old.note, evidenceReference: old.evidenceReference, reviewedAt: old.reviewedAt,
        reviewer: 'PIC Balai / Pengguna Jasa' as const, sourceSignature: old.sourceSignature, ...(old.response ? { response: old.response } : {}),
      })),
    };
    const sections = { ...calibrationReviews[type]?.sections, [row.subjek]: entry };
    const { history: _history, response: _response, ...latest } = entry;
    calibrationReviews[type] = { ...latest, subject: row.subjek, sections };
  }
  return { ...state, calibrationChecklist, calibrationReviews, serverStage1Review: { surveyVersions, reviewVersions, konfirmasi: data.konfirmasi } };
}

const sameDecision = (a: CalibrationReviewEntry | undefined, b: CalibrationReviewEntry) => !!a && a.result === b.result
  && a.note === b.note && a.evidenceReference === b.evidenceReference && a.sourceSignature === b.sourceSignature && a.reviewedAt === b.reviewedAt;

/** R28 commits on the calibration checklist and reviews as server calls; null when neither changed. */
export function stage1ReviewActions(prev: OperationalWorkflowState, next: OperationalWorkflowState, answers: AnswerStore): Stage1ReviewAction[] | null {
  const meta = prev.serverStage1Review;
  if (!meta) return null;
  const actions: Stage1ReviewAction[] = [];
  for (const type of SURVEY_TYPES) {
    const kode = surveyKode(type);
    if (!!prev.calibrationChecklist[type] !== !!next.calibrationChecklist[type]) {
      actions.push({ kind: 'checklist', kode, expected_version: meta.surveyVersions[type] ?? 0, jawaban: answers.read(next, type), selesai: !!next.calibrationChecklist[type] });
    }
    if (prev.calibrationReviews?.[type] === next.calibrationReviews?.[type]) continue;
    const before = calibrationReviewEntries(prev, type), after = calibrationReviewEntries(next, type);
    for (const subjek of CALIBRATION_REVIEW_SUBJECTS) {
      const entry = after[subjek];
      if (!entry || entry === before[subjek]) continue;
      const expected_version = meta.reviewVersions[reviewKey(type, subjek)] ?? 0;
      if (!sameDecision(before[subjek], entry)) {
        actions.push({ kind: 'review', kode, subjek, expected_version, hasil: entry.result, catatan: entry.note.trim(),
          referensi_bukti: entry.evidenceReference.trim(), tanda_sumber: entry.sourceSignature });
      } else if (entry.response && !before[subjek]?.response) {
        actions.push({ kind: 'response', kode, subjek, expected_version, catatan: entry.response.note.trim(), referensi: (entry.response.reference ?? '').trim() });
      }
    }
  }
  return actions.length ? actions : null;
}

const browserRequest: ApiRequest = (path, init) => apiRequest(path, init);

export async function loadServerStage1Review(state: OperationalWorkflowState, signal?: AbortSignal, request: ApiRequest = browserRequest, answers: AnswerStore = browserAnswerStore) {
  const result = await request<{ data: ServerStage1Review }>(`/paket/${state.project.id}/tahap1-r28`, { signal });
  if (!Array.isArray(result.data?.survei) || !Array.isArray(result.data?.review) || !result.data.konfirmasi) {
    throw new Error('Respons pemeriksaan kalibrasi dari server tidak sesuai kontrak.');
  }
  return applyServerStage1Review(state, result.data, answers);
}

export async function runStage1ReviewActions(packageId: string, actions: Stage1ReviewAction[], request: ApiRequest = browserRequest) {
  for (const action of actions) {
    const base = `/paket/${packageId}/tahap1-r28`;
    if (action.kind === 'checklist') {
      await request(`${base}/checklist/${action.kode}`, { method: 'PUT', body: JSON.stringify({ expected_version: action.expected_version, jawaban: action.jawaban, selesai: action.selesai }) });
    } else if (action.kind === 'review') {
      const { kind: _kind, kode, ...body } = action;
      await request(`${base}/review/${kode}`, { method: 'PUT', body: JSON.stringify(body) });
    } else {
      const { kind: _kind, kode, ...body } = action;
      await request(`${base}/review/${kode}/tanggapan`, { method: 'POST', body: JSON.stringify(body) });
    }
  }
}
