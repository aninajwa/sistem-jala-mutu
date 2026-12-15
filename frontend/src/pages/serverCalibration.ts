/**
 * Server adapter for R28 Tahap 1 "penugasan alat & personel".
 * Reads /paket/:id/kalibrasi-alat into state.calibrations; maps R28 add/edit commits to
 * POST/PATCH /paket/:id/kalibrasi-r28 (RPC simpan_penugasan_kalibrasi_r28, one transaction).
 */
import { SURVEY_TYPES, type CalibrationRecord, type OperationalWorkflowState, type SurveyType } from '../workflow/model';
import type { ApiRequest } from './serverPreparation';
import { apiRequest } from '../auth/client';
import { positiveMasterId, masterIdPayload } from './serverAssignmentMaster';

export type ServerCalibrationRow = {
  kalibrasi_id: number; jenis: 'REFERENSI' | 'RELATIF'; standar: string; tgl_kalibrasi: string; berlaku_sd: string | null;
  status: string; versi: number; dokumen_id: number | null;
  kualifikasi_valid: boolean; pelatihan_terverifikasi: boolean; referensi_sertifikat: string | null;
  alat_id?: number;
  alat_survei: { alat_id?: number; nama_alat: string; nomor_seri: string | null; tahun_perolehan: number | null; kondisi: string | null; jenis_survei: { kode: string } | null } | null;
  anggota_tim: { personel: { personel_id?: number; nama: string } | null } | null;
};

export type CalibrationPayload = {
  jenis_survei_kode: string; nama_alat: string; nomor_seri: string; tahun_perolehan: number; kondisi: string;
  jenis: 'REFERENSI' | 'RELATIF'; standar: string; tgl_kalibrasi: string; berlaku_sd: string; referensi_sertifikat: string | null;
  penanggung_jawab: string; kualifikasi_valid: boolean; pelatihan_terverifikasi: boolean;
  alat_id?: number; personel_id?: number;
};
export type CalibrationAction =
  | { kind: 'create'; data: CalibrationPayload }
  | { kind: 'update'; kalibrasiId: number; expected_version: number; data: CalibrationPayload };

/** R28 survey type to jenis_survei.kode ("Lalu Lintas" -> "LALU_LINTAS"). */
export const surveyKode = (type: SurveyType) => type.toUpperCase().replace(/ /g, '_');
const TYPE_BY_KODE = Object.fromEntries(SURVEY_TYPES.map(type => [surveyKode(type), type])) as Record<string, SurveyType>;
const serverId = (kalibrasiId: number) => `KAL-${kalibrasiId}`;
const kalibrasiIdOf = (id: string) => /^KAL-(\d+)$/.exec(id)?.[1];

export function applyServerCalibration(state: OperationalWorkflowState, rows: ServerCalibrationRow[]): OperationalWorkflowState {
  const versions: Record<string, number> = {}, statuses: Record<string, string> = {};
  const identities: NonNullable<NonNullable<OperationalWorkflowState['serverCalibration']>['identities']> = {};
  const seen = new Set<number>();
  const calibrations = rows.map((row): CalibrationRecord => {
    if (!positiveMasterId(row.kalibrasi_id) || seen.has(row.kalibrasi_id)) throw new Error('Identitas kalibrasi server tidak sesuai.');
    seen.add(row.kalibrasi_id);
    const id = serverId(row.kalibrasi_id);
    versions[id] = row.versi; statuses[id] = row.status;
    const tool = row.alat_survei;
    const code = tool?.jenis_survei?.kode ?? '';
    const surveyType = Object.hasOwn(TYPE_BY_KODE, code) ? TYPE_BY_KODE[code] : undefined;
    if (positiveMasterId(row.alat_id) && positiveMasterId(tool?.alat_id) && row.alat_id !== tool.alat_id) throw new Error('Identitas alat server tidak konsisten.');
    const alatId = row.alat_id ?? tool?.alat_id;
    const personelId = row.anggota_tim?.personel?.personel_id;
    if (positiveMasterId(alatId) || positiveMasterId(personelId)) identities[id] = { ...(positiveMasterId(alatId) ? {alatId} : {}), ...(positiveMasterId(personelId) ? {personelId} : {}) };
    return {
      id, equipment: tool?.nama_alat ?? '', serialNumber: tool?.nomor_seri ?? '', year: tool?.tahun_perolehan ?? 0,
      condition: tool?.kondisi ?? '', calibrationKind: row.jenis === 'RELATIF' ? 'Relatif berkala' : 'Referensi tahunan',
      lastCalibrated: row.tgl_kalibrasi, dueDate: row.berlaku_sd ?? '', personInCharge: row.anggota_tim?.personel?.nama ?? '',
      qualificationValid: row.kualifikasi_valid, trainingVerified: row.pelatihan_terverifikasi,
      standardReference: row.standar, certificateReference: row.referensi_sertifikat ?? '',
      ...(surveyType ? { surveyType } : {}),
    };
  });
  return { ...state, calibrations, serverCalibration: { versions, statuses, ...(Object.keys(identities).length ? {identities} : {}) } };
}

function payload(record: CalibrationRecord): CalibrationPayload {
  if (!record.surveyType) throw new Error('Jenis survei penugasan belum dipilih.');
  return {
    jenis_survei_kode: surveyKode(record.surveyType), nama_alat: record.equipment.trim(), nomor_seri: record.serialNumber.trim(),
    tahun_perolehan: record.year, kondisi: record.condition.trim(), jenis: record.calibrationKind === 'Relatif berkala' ? 'RELATIF' : 'REFERENSI',
    standar: (record.standardReference ?? '').trim(), tgl_kalibrasi: record.lastCalibrated, berlaku_sd: record.dueDate,
    referensi_sertifikat: record.certificateReference?.trim() || null, penanggung_jawab: record.personInCharge.trim(),
    kualifikasi_valid: record.qualificationValid, pelatihan_terverifikasi: record.trainingVerified,
    ...masterIdPayload(record),
  };
}

/** R28 changes to state.calibrations as server calls; null when the rows did not change. */
export function calibrationActions(prev: OperationalWorkflowState, next: OperationalWorkflowState): CalibrationAction[] | null {
  const meta = prev.serverCalibration;
  if (!meta || prev.calibrations === next.calibrations) return null;
  const nextIds = new Set(next.calibrations.map(record => record.id));
  if (prev.calibrations.some(record => !nextIds.has(record.id))) throw new Error('Hapus penugasan belum tersambung ke server.');
  const before = new Map(prev.calibrations.map(record => [record.id, record]));
  const actions: CalibrationAction[] = [];
  for (const record of next.calibrations) {
    const old = before.get(record.id);
    // An unknown legacy survey must not block saving a different row.
    if (old && JSON.stringify(old) === JSON.stringify(record)) continue;
    const data = payload(record);
    if (!old) { actions.push({ kind: 'create', data }); continue; }
    const identity = meta.identities?.[record.id];
    const oldPayload = payload(old);
    // IDs are optional for the disabled feature's legacy clients; compare the actual
    // linked ID when an explicit ID selection is sent, including equal-name people.
    if (data.alat_id !== undefined && identity?.alatId !== undefined && data.alat_id !== identity.alatId) throw new Error('Alat penugasan tersimpan tidak boleh diganti.');
    if (data.alat_id !== undefined && identity?.alatId !== undefined && identity.personelId !== undefined) {
      oldPayload.alat_id = identity.alatId; oldPayload.personel_id = identity.personelId;
    }
    if (JSON.stringify(oldPayload) === JSON.stringify(data)) continue;
    const kalibrasiId = Number(kalibrasiIdOf(record.id));
    if (!kalibrasiId || meta.versions[record.id] === undefined) throw new Error('Penugasan ini belum tersimpan di server.');
    actions.push({ kind: 'update', kalibrasiId, expected_version: meta.versions[record.id], data });
  }
  return actions.length ? actions : null;
}

const browserRequest: ApiRequest = (path, init) => apiRequest(path, init);

export async function loadServerCalibration(state: OperationalWorkflowState, signal?: AbortSignal, request: ApiRequest = browserRequest) {
  const rows: ServerCalibrationRow[] = [];
  for (let page = 1; ; page++) {
    const result = await request<{ data: ServerCalibrationRow[]; page_size: number }>(`/paket/${state.project.id}/kalibrasi-alat?page=${page}`, { signal });
    if (!Array.isArray(result.data) || !Number.isSafeInteger(result.page_size) || result.page_size < 1 || result.data.length > result.page_size || page > 10000) throw new Error('Respons kalibrasi dari server tidak sesuai kontrak.');
    rows.push(...result.data);
    if (result.data.length < result.page_size) break;
  }
  rows.sort((a, b) => a.kalibrasi_id - b.kalibrasi_id);
  return applyServerCalibration(state, rows);
}

export async function runCalibrationActions(packageId: string, actions: CalibrationAction[], request: ApiRequest = browserRequest) {
  for (const action of actions) {
    if (action.kind === 'create') {
      await request(`/paket/${packageId}/kalibrasi-r28`, { method: 'POST', body: JSON.stringify(action.data) });
    } else {
      await request(`/paket/${packageId}/kalibrasi-r28/${action.kalibrasiId}`, {
        method: 'PATCH', body: JSON.stringify({ ...action.data, expected_version: action.expected_version }),
      });
    }
  }
}

/** Package scope (paket_survei_kontrak) as R28's project.surveyTypes, in R28's order. */
export function applyServerScope(state: OperationalWorkflowState, surveys: Array<{ kode: string | null }>): OperationalWorkflowState {
  const codes = new Set(surveys.map(survey => survey.kode));
  return { ...state, project: { ...state.project, surveyTypes: SURVEY_TYPES.filter(type => codes.has(surveyKode(type))) } };
}

export async function loadServerScope(state: OperationalWorkflowState, signal?: AbortSignal, request: ApiRequest = browserRequest) {
  const result = await request<{ data: { surveys: Array<{ kode: string | null }> } }>(`/paket/${state.project.id}/declared-survey-scope`, { signal });
  if (!Array.isArray(result.data?.surveys)) throw new Error('Respons lingkup survei dari server tidak sesuai kontrak.');
  return applyServerScope(state, result.data.surveys);
}
