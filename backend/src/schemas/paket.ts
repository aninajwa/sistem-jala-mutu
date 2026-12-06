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

export const paketPatchSchema = z.object({
  nama_paket: z.string().trim().min(1).max(255).optional(),
  nomor_kontrak: z.string().trim().min(1).max(100).optional(),
  tahun_anggaran: z.number().int().min(2000).max(2100).optional(),
  nama_ppk: z.string().trim().max(255).transform(value => value || null).nullable().optional(),
  tgl_spmk: validDate.nullable().optional(),
}).strict().refine(value => Object.keys(value).length > 0, 'Isi sekurang-kurangnya satu perubahan');

export const paketIdSchema = z.string().regex(/^[1-9]\d*$/).transform(Number).refine(
  value => Number.isSafeInteger(value) && value <= 2147483647, 'ID paket tidak valid',
);
