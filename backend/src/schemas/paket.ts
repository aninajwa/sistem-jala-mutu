import { z } from 'zod';
import { isoDate } from './common';

export const surveySelectionSchema = z.array(
  z.number().int().positive().max(2147483647),
).min(1).max(50).transform(ids => [...new Set(ids)].sort((a, b) => a - b));

export const paketDraftSchema = z.object({
  nama_paket: z.string().trim().min(1).max(255),
  nomor_kontrak: z.string().trim().min(1).max(100),
  tahun_anggaran: z.number().int().min(2000).max(2100),
  balai_id: z.number().int().positive(),
  jenis_survei_ids: surveySelectionSchema,
}).strict();

export const paketSurveyScopePatchSchema = z.object({
  expected_version: z.number().int().min(0).max(2147483647),
  jenis_survei_ids: surveySelectionSchema,
}).strict();

const validDate = isoDate('Tanggal harus valid dan memakai format YYYY-MM-DD');

const duration = z.number().int().positive().max(2147483647).nullable();
const expectedContractSchema = z.object({ tgl_spmk: validDate.nullable(), tgl_selesai: validDate.nullable(), durasi_hari_kalender: duration }).strict();

export const paketPatchSchema = z.object({
  nama_paket: z.string().trim().min(1).max(255).optional(),
  nomor_kontrak: z.string().trim().min(1).max(100).optional(),
  tahun_anggaran: z.number().int().min(2000).max(2100).optional(),
  nama_ppk: z.string().trim().max(255).transform(value => value || null).nullable().optional(),
  tgl_spmk: validDate.nullable().optional(),
  tgl_selesai: validDate.nullable().optional(),
  durasi_hari_kalender: duration.optional(),
  expected_contract: expectedContractSchema.optional(),
}).strict().refine(value => Object.keys(value).some(key => key !== 'expected_contract'), 'Isi sekurang-kurangnya satu perubahan')
.refine(value => !(('tgl_selesai' in value || 'durasi_hari_kalender' in value) && !value.expected_contract), 'Versi informasi kontrak diperlukan')
.refine(value => !(value.tgl_spmk && value.tgl_selesai && value.tgl_selesai < value.tgl_spmk), 'Tanggal selesai tidak boleh sebelum SPMK');

export const paketIdSchema = z.string().regex(/^[1-9]\d*$/).transform(Number).refine(
  value => Number.isSafeInteger(value) && value <= 2147483647, 'ID paket tidak valid',
);
