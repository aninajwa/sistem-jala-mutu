import { z } from 'zod';
const id = z.number().int().positive().max(2147483647);
const nullableText = z.string().nullable();
export const workObjectDataSchema = z.object({
  referensi_objek: z.string().trim().min(1).max(255),
  referensi_sumber: z.string().trim().min(1).max(1000),
  varian: z.string().trim().min(1).max(100).nullable(),
  aktif: z.boolean(),
}).strict();
const requestFields = { lokasi_id: id, expected_scope_version: id, data: workObjectDataSchema };
export const createWorkObjectSchema = z.object(requestFields).strict();
export const updateWorkObjectSchema = z.object({ ...requestFields, expected_version: id }).strict();
const locationSchema = z.object({
  lokasi_id: id, paket_id: id, ruas_id: id.nullable(), jenis_survei_id: id.nullable(), semester: z.number().int().nullable(),
  jembatan_id: id.nullable(), lereng_id: id.nullable(), nomor_ruas: nullableText, nama_ruas: nullableText,
  kode_survei: nullableText, nama_survei: nullableText, selectable: z.boolean(),
}).strict();
export const workObjectReadSchema = z.object({
  paket_id: id, scope_version: id.nullable(), locations: z.array(locationSchema),
  objects: z.array(workObjectDataSchema.extend({ objek_id: id, lokasi_id: id, versi: id, linked: z.boolean() }).strict()),
}).strict().superRefine((value, ctx) => {
  const locations = new Map(value.locations.map(row => [row.lokasi_id, row]));
  if (locations.size !== value.locations.length || new Set(value.objects.map(row => row.objek_id)).size !== value.objects.length ||
      value.locations.some(row => row.paket_id !== value.paket_id || (row.selectable && (!row.ruas_id || !row.jenis_survei_id || !row.kode_survei || !value.scope_version))) ||
      value.objects.some(row => !locations.has(row.lokasi_id))) {
    ctx.addIssue({ code: 'custom', message: 'Identitas lokasi/objek tidak konsisten.' });
  }
});
export const workObjectReceiptSchema = z.object({ objek_id: id, lokasi_id: id, versi: id, scope_version: id }).strict();
export const workObjectsEnabled = () => process.env.P1_WORK_OBJECTS_ENABLED === 'true';
