/**
 * Server adapter for the R28 Data Master page: /admin/data-master (Admin only, read-only).
 * Balai, alat survei and personel rows come from the server as "Referensi server". Server survey types keep R28's
 * built-in identity (same names), so the KAK 2026 details and the KAK parameter rows still attach to them.
 */
import { apiRequest } from '../auth/client';
import { builtinMasterId } from '../admin/masterReference';
import { registryRows, type MasterRow } from '../admin/masterRegistry';
import type { ApiRequest } from './serverPreparation';

type Text = string | null;
export type ServerMaster = {
  balai: Array<{ id: number; kode: Text; nama: string; provinsi: Text; wilayah_kerja: Text; aktif: boolean }>;
  jenis_survei: Array<{ id: number; kode: Text; nama: string; metode_uji: Text; satuan_volume: Text; aktif: boolean }>;
  alat: Array<{ id: number; nama: string; jenis_survei_id: number | null; merek_tipe: Text; nomor_seri: Text; kelas: Text;
    tahun_perolehan: number | null; kondisi: Text; milik_djbm: boolean | null; penyedia: Text; master_origin?: Text; master_active?: boolean | null }>;
  personel: Array<{ id: number; nama: string; penyedia: Text; pendidikan: Text; pengalaman_tahun: number | null; master_origin?: Text; master_active?: boolean | null }>;
};

/** Only filled values, as strings (R28 fields are text). */
const fields = (values: Record<string, string | number | null | undefined>) =>
  Object.fromEntries(Object.entries(values).filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => [k, String(v)]));
const status = (active: boolean) => (active ? 'Aktif' as const : 'Nonaktif' as const);

export function serverMasterRows(data: ServerMaster): MasterRow[] {
  // Keep historical canonical IDs only when a server name is unambiguous.
  const nameCounts = new Map<string, number>();
  for (const survey of data.jenis_survei) nameCounts.set(survey.nama, (nameCounts.get(survey.nama) ?? 0) + 1);
  const surveyRef = new Map(data.jenis_survei.map(s => [s.id, nameCounts.get(s.nama) === 1
    ? builtinMasterId('Jenis survei', s.nama) : `server-survey-${s.id}`]));
  const surveys: MasterRow[] = data.jenis_survei.map(s => {
    const row = registryRows([], [s.nama], [], [])[0];
    const code = s.kode?.trim();
    return { ...row, id: surveyRef.get(s.id)!, code: code || `SRV-${s.id}`, status: status(s.aktif),
      recordState: nameCounts.get(s.nama) === 1 ? row.recordState : 'Referensi server',
      fields: fields({ serverId: s.id, kodeResmi: code || null, asalKode: code ? 'Kode server' : 'ID internal', metode: s.metode_uji, satuanVolume: s.satuan_volume }) };
  });
  const server = (id: string, code: string, name: string, category: MasterRow['category'], active: boolean, f: Record<string, string>): MasterRow =>
    ({ id, code, name, category, origin: 'Ditambahkan', status: status(active), fields: f, recordState: 'Referensi server' });
  return [
    ...data.balai.map(b => server(`server-balai-${b.id}`, b.kode?.trim() || `BAL-${b.id}`, b.nama, 'Balai & wilayah', b.aktif,
      fields({ asalKode: b.kode?.trim() ? 'Kode server' : 'ID internal', kodeResmi: b.kode?.trim() || null, provinsi: b.provinsi, wilayahKerja: b.wilayah_kerja }))),
    ...surveys,
    ...data.alat.map(a => server(`server-alat-${a.id}`, `ALT-${a.id}`, a.nama, 'Alat survei', a.master_active !== false, fields({
      asalData: a.master_origin === 'manual' ? 'Input manual' : undefined, statusMaster: typeof a.master_active === 'boolean' ? status(a.master_active) : undefined, asalKode: 'ID internal', surveyId: a.jenis_survei_id === null ? null : surveyRef.get(a.jenis_survei_id) ?? `server-survey-${a.jenis_survei_id}`, merekTipe: a.merek_tipe, nomorSeri: a.nomor_seri,
      penyedia: a.penyedia, kelas: a.kelas, tahunPerolehan: a.tahun_perolehan, kondisi: a.kondisi,
      kepemilikan: a.milik_djbm === null ? null : a.milik_djbm ? 'Milik DJBM' : 'Milik penyedia',
    }))),
    ...data.personel.map(s => server(`server-personel-${s.id}`, `PRS-${s.id}`, s.nama, 'Personel', s.master_active !== false,
      fields({ asalData: s.master_origin === 'manual' ? 'Input manual' : undefined, statusMaster: typeof s.master_active === 'boolean' ? status(s.master_active) : undefined, asalKode: 'ID internal', penyedia: s.penyedia, pendidikan: s.pendidikan, pengalamanTahun: s.pengalaman_tahun }))),
  ];
}

const browserRequest: ApiRequest = (path, init) => apiRequest(path, init);

export async function loadServerMaster(request: ApiRequest = browserRequest): Promise<ServerMaster> {
  const { data } = await request<{ data: ServerMaster }>('/admin/data-master');
  if (!data || !['balai', 'jenis_survei', 'alat', 'personel'].every(k => Array.isArray((data as Record<string, unknown>)[k])))
    throw new Error('Respons Data Master dari server tidak sesuai kontrak.');
  return data;
}
