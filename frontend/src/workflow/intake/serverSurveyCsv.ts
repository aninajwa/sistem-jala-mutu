import { ApiError, apiRequest } from '../../auth/client';
import type { ApiRequest } from '../../pages/serverPreparation';
import type { ColumnMapping } from './surveyCsv';

export type ImportBatch = { impor_id: number; nama_file: string; jumlah_baris: number; diimpor_pada: string };
export type ImportResult = {
  disimpan: boolean; impor_id: number | null; jumlah_baris: number; jumlah_bermasalah: number;
  masalah: Array<{ baris: number; masalah: string[] }>;
};
const path = (id:number) => `/paket/${id}/impor-csv-r28`;

export async function readImportBatches(id:number, signal?:AbortSignal, request:ApiRequest=apiRequest) {
  const {data} = await request<{data:ImportBatch[]}>(path(id),{signal});
  if (!Array.isArray(data) || data.some(row=>!Number.isSafeInteger(row?.impor_id) ||
      typeof row.nama_file!=='string' || !Number.isSafeInteger(row.jumlah_baris) || typeof row.diimpor_pada!=='string'))
    throw new Error('Riwayat impor dari server tidak dapat dibaca.');
  return data;
}

export async function checkOrSaveSurveyCsv(id:number, file:string, raw:string, mapping:ColumnMapping, save:boolean, request:ApiRequest=apiRequest) {
  const {package: paket_id, balai: balai_id, road: ruas_id, survey: jenis_survei_id, semester, object} = mapping;
  const kolom = {paket_id,balai_id,ruas_id,jenis_survei_id,
    ...(semester>=0?{semester}:{}),...(object>=0?{objek_id:object}:{})};
  const data = await request<{data:ImportResult}>(path(id),{
    method:'POST',body:JSON.stringify({nama_file:file,isi:raw,kolom,simpan:save}),
  }).then(result=>result.data).catch(error=>{
    if (error instanceof ApiError && error.status===422 && error.responseData) return error.responseData as ImportResult;
    throw error;
  });
  if (!data || typeof data.disimpan!=='boolean' || !Number.isSafeInteger(data.jumlah_baris) ||
      !Number.isSafeInteger(data.jumlah_bermasalah) || !Array.isArray(data.masalah) ||
      data.masalah.some(row=>!Number.isSafeInteger(row?.baris)||!Array.isArray(row.masalah)||row.masalah.some(text=>typeof text!=='string')) ||
      (data.disimpan && (!save || !Number.isSafeInteger(data.impor_id))))
    throw new Error('Hasil impor belum dapat dikonfirmasi. Periksa riwayat di server.');
  return data;
}
