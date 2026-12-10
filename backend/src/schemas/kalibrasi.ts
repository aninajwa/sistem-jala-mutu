import { z } from 'zod';
import { isoDate } from './common';
const date = isoDate();
const fields = z.object({ jenis: z.enum(['REFERENSI','RELATIF']), standar: z.string().trim().min(1).max(255), komponen: z.string().trim().min(1).max(255), tgl_kalibrasi: date, berlaku_sd: date.nullable().optional(), pelaksana: z.string().trim().min(1).max(255) });
export const calibrationCreateSchema = fields.extend({ alat_id: z.number().int().positive().max(2147483647) }).strict().refine(d=>!d.berlaku_sd || d.berlaku_sd>=d.tgl_kalibrasi,'Tanggal berakhir tidak boleh lebih awal dari tanggal kalibrasi');
export const calibrationPatchSchema = fields.partial().extend({ expected_version: z.number().int().min(1).max(2147483646) }).strict().refine(d=>Object.keys(d).some(k=>k!=='expected_version'),'Isi sekurang-kurangnya satu perubahan');
export const certificateUploadSchema = z.object({ expected_version: z.string().regex(/^[1-9]\d*$/).transform(Number).refine(n=>Number.isSafeInteger(n)&&n<=2147483646) }).strict();
const text = z.string().trim().min(1).max(255);
const r28Fields = z.object({
  jenis_survei_kode: text, nama_alat: text, nomor_seri: text, tahun_perolehan: z.number().int().min(1900).max(2100),
  kondisi: text, jenis: z.enum(['REFERENSI','RELATIF']), standar: text, tgl_kalibrasi: date, berlaku_sd: date,
  referensi_sertifikat: z.string().trim().max(255).nullable().optional(), penanggung_jawab: text,
  kualifikasi_valid: z.boolean(), pelatihan_terverifikasi: z.boolean(),
  alat_id: z.number().int().positive().max(2147483647).optional(),
  personel_id: z.number().int().positive().max(2147483647).optional(),
});
const r28Dates = (d: { tgl_kalibrasi: string; berlaku_sd: string }) => d.berlaku_sd >= d.tgl_kalibrasi;
/** One R28 "penugasan alat & personel" row (Tahap 1), saved whole by simpan_penugasan_kalibrasi_r28. */
export const r28AssignmentCreateSchema = r28Fields.strict().refine(r28Dates, 'Masa berlaku tidak boleh lebih awal dari tanggal kalibrasi').refine(d => (d.alat_id === undefined) === (d.personel_id === undefined), 'ID alat dan personel harus dikirim bersama');
export const r28AssignmentUpdateSchema = r28Fields.extend({ expected_version: z.number().int().min(1).max(2147483646) }).strict().refine(r28Dates, 'Masa berlaku tidak boleh lebih awal dari tanggal kalibrasi').refine(d => (d.alat_id === undefined) === (d.personel_id === undefined), 'ID alat dan personel harus dikirim bersama');
