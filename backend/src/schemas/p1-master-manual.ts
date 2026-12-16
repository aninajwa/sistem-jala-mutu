import { z } from 'zod';
const id = z.number().int().positive().max(2147483647);
const name = z.string().trim().min(1).max(255);
const text = z.string().trim().max(255).nullable();
const equipment = z.object({ penyedia_id: id, jenis_survei_id: id, nama: name, nomor_seri: name, kondisi: name, merek_tipe: text, kelas: text,
  tahun_perolehan: z.number().int().min(1900).max(2100).nullable(), milik_djbm: z.boolean(), aktif: z.boolean() }).strict();
const personnel = z.object({ penyedia_id: id, nama: name, pendidikan: text, pengalaman_tahun: z.number().int().min(0).max(2147483647).nullable(), aktif: z.boolean() }).strict();
export const manualMasterCreateSchema = z.discriminatedUnion('kind', [z.object({ kind: z.literal('alat'), data: equipment }).strict(), z.object({ kind: z.literal('personel'), data: personnel }).strict()]);
export const manualMasterUpdateSchema = z.discriminatedUnion('kind', [z.object({ kind: z.literal('alat'), id, expected_version: id, data: equipment }).strict(), z.object({ kind: z.literal('personel'), id, expected_version: id, data: personnel }).strict()]);
