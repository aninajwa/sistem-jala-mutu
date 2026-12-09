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
    tahun_perolehan: number | null; kondisi: Text; milik_djbm: boolean | null; penyedia: Text }>;
  personel: Array<{ id: number; nama: string; penyedia: Text; pendidikan: Text; pengalaman_tahun: number | null }>;
};

/** Only filled values, as strings (R28 fields are text). */
const fields = (values: Record<string, string | number | null | undefined>) =>
  Object.fromEntries(Object.entries(values).filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => [k, String(v)]));
const status = (active: boolean) => (active ? 'Aktif' as const : 'Nonaktif' as const);

export function serverMasterRows(data: ServerMaster): MasterRow[] {
  const surveys = registryRows([], data.jenis_survei.map(s => s.nama), [], []).map(row => {
    const s = data.jenis_survei.find(x => x.nama === row.name)!;
    return { ...row, code: s.kode ?? row.code, status: status(s.aktif),
      fields: fields({ kodeResmi: s.kode, metode: s.metode_uji, satuanVolume: s.satuan_volume }) };
  });
  const surveyRef = new Map(data.jenis_survei.map(s => [s.id, builtinMasterId('Jenis survei', s.nama)]));
  const server = (id: string, code: string, name: string, category: MasterRow['category'], active: boolean, f: Record<string, string>): MasterRow =>
    ({ id, code, name, category, origin: 'Ditambahkan', status: status(active), fields: f, recordState: 'Referensi server' });
  return [
    ...data.balai.map(b => server(`server-balai-${b.id}`, b.kode ?? `BAL-${b.id}`, b.nama, 'Balai & wilayah', b.aktif,
      fields({ kodeResmi: b.kode, provinsi: b.provinsi, wilayahKerja: b.wilayah_kerja }))),
    ...surveys,
    ...data.alat.map(a => server(`server-alat-${a.id}`, `ALT-${a.id}`, a.nama, 'Alat survei', true, fields({
      surveyId: a.jenis_survei_id === null ? null : surveyRef.get(a.jenis_survei_id), merekTipe: a.merek_tipe, nomorSeri: a.nomor_seri,
      penyedia: a.penyedia, kelas: a.kelas, tahunPerolehan: a.tahun_perolehan, kondisi: a.kondisi,
      kepemilikan: a.milik_djbm === null ? null : a.milik_djbm ? 'Milik DJBM' : 'Milik penyedia',
    }))),
    ...data.personel.map(s => server(`server-personel-${s.id}`, `PRS-${s.id}`, s.nama, 'Personel', true,
      fields({ penyedia: s.penyedia, pendidikan: s.pendidikan, pengalamanTahun: s.pengalaman_tahun }))),
  ];
}

const browserRequest: ApiRequest = (path, init) => apiRequest(path, init);

export async function loadServerMaster(request: ApiRequest = browserRequest): Promise<ServerMaster> {
  const { data } = await request<{ data: ServerMaster }>('/admin/data-master');
  if (!data || !['balai', 'jenis_survei', 'alat', 'personel'].every(k => Array.isArray((data as Record<string, unknown>)[k])))
    throw new Error('Respons Data Master dari server tidak sesuai kontrak.');
  return data;
}
