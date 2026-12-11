/**
 * Server adapter for R28 Tahap 3A "Survei harian". Package roads come from /paket/:id/ruas-jalan (lokasi pekerjaan);
 * each R28 daily record is a server sesi_survei row plus its R28 fields (/paket/:id/tahap3a-r28).
 * Create and edit map to POST/PUT; removing a record is not wired.
 */
import { apiRequest } from '../auth/client';
import { SURVEY_TYPES, type DailySurveyRecord, type OperationalWorkflowState, type SurveyType } from '../workflow/model';
import { surveyKode } from './serverCalibration';
import type { ApiRequest } from './serverPreparation';
import { roadIdentityIndex, requireKnownSurveyCode } from './serverPackageLocations';
import { dailyWorkContextError, parseWorkObjects, workId } from './serverWorkObjects';

export type ServerRoad = { ruas_id: number; nomor_ruas: string | null; nama_ruas: string | null };
export type ServerDailyRow = {
  sesi_id: number; jenis_kode: string | null; ruas_id: number | null; tanggal: string | null; jam_mulai: string | null;
  lajur: string | null; arah: string | null; cuaca: string | null; kondisi_permukaan: string | null; panjang_km: number | string | null;
  data: Partial<Omit<DailySurveyRecord, 'id'>> | null; status: DailySurveyRecord['state'] | null; versi: number;
};
export type DailyAction = {
  sesiId: number | null; expected_version: number; jenis_survei_kode: string; ruas_id: number;
  data: Partial<Omit<DailySurveyRecord, 'id'>>;
};

const TYPE_BY_KODE = Object.fromEntries(SURVEY_TYPES.map(type => [surveyKode(type), type])) as Record<string, SurveyType>;
const recordId = (sesiId: number) => `SESI-${sesiId}`;
const sesiIdOf = (id: string) => { const match = /^SESI-(\d+)$/.exec(id); return match ? Number(match[1]) : null; };

export function applyServerRoutes(state: OperationalWorkflowState, roads: ServerRoad[]): OperationalWorkflowState {
  const serverRoutes = roadIdentityIndex(roads);
  return { ...state, project: { ...state.project, routes: Object.keys(serverRoutes) }, serverRoutes };
}

export function applyServerDaily(state: OperationalWorkflowState, rows: ServerDailyRow[]): OperationalWorkflowState {
  const labels = Object.fromEntries(Object.entries(state.serverRoutes ?? {}).map(([label, id]) => [id, label]));
  const versions: Record<string, number> = {};
  const dailyRecords = rows.map((row): DailySurveyRecord => {
    const id = recordId(row.sesi_id);
    versions[id] = row.versi;
    const surveyType = requireKnownSurveyCode(TYPE_BY_KODE, row.jenis_kode, row.sesi_id);
    // Columns of sesi_survei first (legacy sessions have nothing else); R28 fields on top.
    const base: DailySurveyRecord = {
      id, date: row.tanggal ?? '', time: (row.jam_mulai ?? '').slice(0, 5), surveyType,
      road: row.ruas_id != null ? labels[row.ruas_id] ?? `Ruas #${row.ruas_id}` : '', lengthKm: Number(row.panjang_km ?? 0),
      trafficDurationMinutes: 0, lane: row.lajur ?? '', direction: row.arah === 'Opposite' ? 'Opposite' : 'Normal',
      weather: row.cuaca === 'Hujan' || row.cuaca === 'Berawan' ? row.cuaca : 'Cerah', surfaceDry: row.kondisi_permukaan === 'Kering',
      glareFree: false, speedAndLaneCompliant: false, tool: '', operator: '', driver: '', poi: '', disturbances: '', eventNotes: '',
      dailyToolCheck: {}, rawValue: '', cleanedValue: '', cleaningReason: '', state: row.status ?? 'Tercatat', technicalData: {},
    };
    if (row.data && ((row.data.locationId === undefined) !== (row.data.objectId === undefined) ||
        (row.data.locationId !== undefined && (!workId(row.data.locationId) || !workId(row.data.objectId))))) throw new Error(`Identitas konteks sesi #${row.sesi_id} tidak valid.`);
    return row.data ? { ...base, ...row.data, id, surveyType, road: base.road, state: row.status ?? base.state } : base;
  });
  return { ...state, dailyRecords, serverDaily: { versions } };
}

/** R28 daily-record commits as server calls; null when the records did not change. */
export function dailyActions(prev: OperationalWorkflowState, next: OperationalWorkflowState): DailyAction[] | null {
  const meta = prev.serverDaily;
  if (!meta || prev.dailyRecords === next.dailyRecords) return null;
  const nextIds = new Set(next.dailyRecords.map(record => record.id));
  if (prev.dailyRecords.some(record => !nextIds.has(record.id))) throw new Error('Hapus kegiatan harian belum tersambung ke server.');
  const before = new Map(prev.dailyRecords.map(record => [record.id, record]));
  const actions: DailyAction[] = [];
  for (const record of next.dailyRecords) {
    const old = before.get(record.id);
    if (old && JSON.stringify(old) === JSON.stringify(record)) continue;
    const sesiId = old ? sesiIdOf(record.id) : null;
    const expected_version = old ? meta.versions[record.id] ?? 0 : 0;
    if (old && (!sesiId || !expected_version)) throw new Error('Sesi lama tanpa isian R28 belum bisa diubah dari layar ini.');
    const ruas_id = next.serverRoutes?.[record.road];
    if (!ruas_id) throw new Error(`Ruas "${record.road}" tidak ada dalam lokasi pekerjaan paket.`);
    // No write on a failed object lookup; only explicit disabled capability permits legacy mode.
    const error = dailyWorkContextError(next.serverWorkObjects, ruas_id, record, old);
    if (error) throw new Error(error);
    const { id: _id, ...fields } = record;
    actions.push({ sesiId, expected_version, jenis_survei_kode: surveyKode(record.surveyType), ruas_id, data: JSON.parse(JSON.stringify(fields)) });
  }
  return actions.length ? actions : null;
}

const browserRequest: ApiRequest = (path, init) => apiRequest(path, init);

export async function loadServerRoutes(state: OperationalWorkflowState, signal?: AbortSignal, request: ApiRequest = browserRequest) {
  const result = await request<{ data: ServerRoad[] }>(`/paket/${state.project.id}/ruas-jalan`, { signal });
  if (!Array.isArray(result.data)) throw new Error('Respons ruas paket dari server tidak sesuai kontrak.');
  return applyServerRoutes(state, result.data);
}

export async function loadServerWorkObjects(state: OperationalWorkflowState, signal?: AbortSignal, request: ApiRequest = browserRequest) {
  const result = await request<unknown>(`/paket/${state.project.id}/objek-pekerjaan`, { signal });
  return { ...state, serverWorkObjects: parseWorkObjects(result, Number(state.project.id)) };
}

export async function loadServerDaily(state: OperationalWorkflowState, signal?: AbortSignal, request: ApiRequest = browserRequest) {
  const result = await request<{ data: ServerDailyRow[] }>(`/paket/${state.project.id}/tahap3a-r28`, { signal });
  if (!Array.isArray(result.data)) throw new Error('Respons survei harian dari server tidak sesuai kontrak.');
  return applyServerDaily(state, result.data);
}

export async function runDailyActions(packageId: string, actions: DailyAction[], request: ApiRequest = browserRequest) {
  for (const { sesiId, ...body } of actions) {
    await request(`/paket/${packageId}/tahap3a-r28${sesiId ? `/${sesiId}` : ''}`, { method: sesiId ? 'PUT' : 'POST', body: JSON.stringify(body) });
  }
}
