import type { ProtectedRequest, SurveyToolAssignment } from './serverStage3Data';

/** Items from diagram 02 (alur-qaqc): bounce test kelas I, GPS, baterai, penyimpanan. */
export const CHECK_ITEMS = {
  GPS: 'GPS',
  BATERAI: 'Baterai',
  PENYIMPANAN: 'Penyimpanan data',
  BOUNCE_TEST_KELAS_I: 'Bounce test kelas I',
} as const;
export const CHECK_RESULTS = { OK: 'OK', BERMASALAH: 'Bermasalah', TIDAK_DILAKUKAN: 'Tidak dilakukan' } as const;

export type CheckItem = keyof typeof CHECK_ITEMS;
export type CheckResult = keyof typeof CHECK_RESULTS;
export type DailyEquipmentCheck = {
  pemeriksaan_id: number; alat_id: number; tanggal: string;
  item_pemeriksaan: CheckItem; hasil_pemeriksaan: CheckResult; catatan: string | null; created_at: string;
};
export type DailyEquipmentCheckInput = {
  alat_id: number; tanggal: string; item_pemeriksaan: CheckItem; hasil_pemeriksaan: CheckResult; catatan?: string;
};

const path = (packageId: string) => `/paket/${encodeURIComponent(packageId)}/pemeriksaan-harian-alat`;

/** Tools assigned to any team of the package, once each. */
export function assignedTools(assignmentsPerTeam: SurveyToolAssignment[][]) {
  const tools = new Map<number, string>();
  for (const row of assignmentsPerTeam.flat()) {
    if (!tools.has(row.alat_id)) tools.set(row.alat_id, row.alat_survei?.nama_alat ? `${row.alat_survei.nama_alat} (#${row.alat_id})` : `Alat #${row.alat_id}`);
  }
  return [...tools].map(([alat_id, label]) => ({ alat_id, label }));
}

export async function getDailyEquipmentChecks(packageId: string, request: ProtectedRequest, signal?: AbortSignal) {
  const response = await request<{ data: unknown }>(path(packageId), { signal });
  if (!Array.isArray(response?.data)) throw new Error('Respons pemeriksaan harian alat tidak sesuai kontrak (senarai dijangka).');
  return response.data as DailyEquipmentCheck[];
}

export async function recordDailyEquipmentCheck(packageId: string, input: DailyEquipmentCheckInput, request: ProtectedRequest) {
  const note = input.catatan?.trim();
  const body = { alat_id: input.alat_id, tanggal: input.tanggal, item_pemeriksaan: input.item_pemeriksaan, hasil_pemeriksaan: input.hasil_pemeriksaan, ...(note ? { catatan: note } : {}) };
  return request<{ data: DailyEquipmentCheck }>(path(packageId), { method: 'POST', body: JSON.stringify(body) });
}
