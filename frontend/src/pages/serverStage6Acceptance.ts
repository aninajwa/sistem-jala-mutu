/**
 * Server adapter for R28 Tahap 6 "Penerimaan". The package's acceptance state and its contract terms (table termin;
 * without rows the KAK T1-T4 template without dates) come from /paket/:id/tahap6-r28; a commit saves the whole state
 * and simpan_penerimaan_r28 checks which fields the active role changed. Not wired: T3/T4, Semester II revalidation,
 * final report and final acceptance (Diterima), which need VALID from the source system and Audit Tingkat 3.
 */
import { apiRequest } from '../auth/client';
import { DEFAULT_SEMESTER_TWO, type AcceptanceTerm, type OperationalWorkflowState } from '../workflow/model';
import type { ApiRequest } from './serverPreparation';

type Acceptance = OperationalWorkflowState['acceptance'];
type StoredTerm = { id: AcceptanceTerm['id']; complete: boolean; note: string; progress?: number };
export type ServerTermin = { nomor: number | string; persen_bobot: number | string | null; batas_waktu: string | null; output_wajib: string | null };
export type ServerAcceptance = { data: Partial<Omit<Acceptance, 'terms'>> & { terms?: StoredTerm[] }; versi: number; termin: ServerTermin[] };
export type AcceptanceAction = { expected_version: number; data: Record<string, unknown> & { terms: StoredTerm[] } };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const plain = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const REQUIRED = ['partialReceipts', 'terms', 'semesterTwoRevalidation', 'finalReport', 'finalAcceptance'] as const;
const OPTIONAL = ['finalAcceptanceBa', 'acceptanceCriteria', 'acceptanceDecision', 'acceptanceReviewNote', 'acceptanceRejectionReason', 'semesterTwoEvidence'] as const;
const NOT_WIRED = 'Termin T3/T4, laporan akhir, revalidasi Semester II dan penerimaan akhir menunggu status VALID dan Audit Tingkat 3 (belum tersambung ke server).';

/** KAK template (R28 terms) without dates: the package has no rows in termin. */
const KAK_TERMS: AcceptanceTerm[] = [
  { id: 'T1', percentage: 30, milestone: 'Mobilisasi, kalibrasi/validasi, survei pendahuluan, laporan awal & SMKK', dueDate: '', complete: false, note: '' },
  { id: 'T2', percentage: 30, milestone: 'Pengumpulan & pengolahan Semester I; BA hasil validasi', dueDate: '', complete: false, note: '' },
  { id: 'T3', percentage: 20, milestone: 'Upload VALID, laporan hasil Semester I, BA verval', dueDate: '', complete: false, note: '' },
  { id: 'T4', percentage: 20, milestone: 'IRI Semester II, BA validasi Semester II, laporan akhir', dueDate: '', complete: false, note: '' },
];

/** Nothing recorded (never the demo receipts and dates). */
export const blankAcceptance = (): Acceptance => ({
  partialReceipts: [], terms: plain(KAK_TERMS), semesterTwoRevalidation: false, finalReport: false, finalAcceptance: false,
  acceptanceCriteria: {}, acceptanceDecision: 'Belum Diperiksa', acceptanceRejectionReason: '',
});

function termDefinitions(termin: ServerTermin[]): AcceptanceTerm[] {
  const rows = termin.filter(row => [1, 2, 3, 4].includes(Number(row.nomor)));
  if (!rows.length) return plain(KAK_TERMS);
  return rows.map(row => ({
    id: `T${Number(row.nomor)}` as AcceptanceTerm['id'], percentage: Number(row.persen_bobot ?? 0),
    milestone: row.output_wajib ?? '', dueDate: row.batas_waktu ?? '', complete: false, note: '',
  }));
}

export function applyServerAcceptance(state: OperationalWorkflowState, server: ServerAcceptance): OperationalWorkflowState {
  const { terms: stored = [], ...fields } = server.data;
  const terms = termDefinitions(server.termin).map(term => {
    const saved = stored.find(s => s.id === term.id);
    return saved ? { ...term, complete: saved.complete, note: saved.note, ...(saved.progress === undefined ? {} : { progress: saved.progress }) } : term;
  });
  return { ...state, acceptance: { ...blankAcceptance(), ...fields, terms }, serverAcceptance: { version: server.versi, fields: Object.keys(server.data) } };
}

const blank = (key: typeof OPTIONAL[number], value: unknown) =>
  value === undefined || value === '' || (key === 'acceptanceDecision' && value === 'Belum Diperiksa')
  || (key === 'acceptanceCriteria' && same(value, {})) || (key === 'semesterTwoEvidence' && same(value, DEFAULT_SEMESTER_TWO));

/** R28 Tahap 6 commits as one save of the acceptance state; null when it did not change. */
export function acceptanceActions(prev: OperationalWorkflowState, next: OperationalWorkflowState): AcceptanceAction[] | null {
  const meta = prev.serverAcceptance;
  if (!meta || same(prev.acceptance, next.acceptance)) return null;
  const a = next.acceptance;
  if (a.finalAcceptance || a.finalReport || a.semesterTwoRevalidation || a.semesterTwoEvidence?.uploadValid
    || a.acceptanceDecision === 'Diterima' || a.acceptanceDecision === 'Diterima dengan Catatan'
    || a.partialReceipts.some(r => r === 'BA penerimaan T3' || r === 'BA penerimaan T4')
    || a.terms.some(t => (t.id === 'T3' || t.id === 'T4') && t.complete)) throw new Error(NOT_WIRED);
  const data: AcceptanceAction['data'] = {
    partialReceipts: [...a.partialReceipts],
    terms: a.terms.map(({ id, complete, note, progress }) => ({ id, complete, note, ...(progress === undefined ? {} : { progress }) })),
    semesterTwoRevalidation: a.semesterTwoRevalidation, finalReport: a.finalReport, finalAcceptance: a.finalAcceptance,
  };
  // The server counts a field as changed when it differs from what it stored (missing = not set).
  for (const key of OPTIONAL) if (meta.fields.includes(key) || !blank(key, a[key])) data[key] = plain(a[key] ?? '');
  for (const key of REQUIRED) if (data[key] === undefined) throw new Error(`Isian ${key} kosong.`);
  return [{ expected_version: meta.version, data }];
}

const browserRequest: ApiRequest = (path, init) => apiRequest(path, init);

export async function loadServerAcceptance(state: OperationalWorkflowState, signal?: AbortSignal, request: ApiRequest = browserRequest) {
  const result = await request<{ data: ServerAcceptance }>(`/paket/${state.project.id}/tahap6-r28`, { signal });
  if (!result.data || typeof result.data.data !== 'object' || !Array.isArray(result.data.termin)) throw new Error('Respons penerimaan dari server tidak sesuai kontrak.');
  return applyServerAcceptance(state, result.data);
}

export async function runAcceptanceActions(packageId: string, actions: AcceptanceAction[], request: ApiRequest = browserRequest) {
  for (const body of actions) await request(`/paket/${packageId}/tahap6-r28`, { method: 'PUT', body: JSON.stringify(body) });
}
