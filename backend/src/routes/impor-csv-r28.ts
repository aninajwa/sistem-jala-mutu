import { createHash } from 'node:crypto';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { parseCsv, type CsvTable } from '../lib/csv';
import { denyAdminWorkflowWrites } from '../middleware/workflow-write';
import { paketIdSchema } from '../schemas/paket';
import { ApiError, supabaseRequest } from '../services/supabase';

/**
 * CSV import per package. The file is parsed here and checked row by row in impor_csv_r28 (package, Balai, road,
 * survey, semester, object, duplicates). `simpan: false` only checks. `simpan: true` stores the whole file or nothing.
 * Stored rows are the source record; they do not create survey sessions (the official column template is not decided).
 */
const router = Router();
router.use(denyAdminWorkflowWrites);

const importGate: RequestHandler = (_req, _res, next) => {
  if (!(process.env.IMPOR_CSV_R28_RPC === 'true')) throw new ApiError(503, 'Impor CSV belum diaktifkan');
  next();
};
const providerOnly: RequestHandler = (_req, res, next) => {
  if (!res.locals.identity.roles.some((r: { nama: string }) => r.nama === 'penyedia_jasa')) throw new ApiError(403, 'Hanya Penyedia Jasa boleh mengimpor CSV');
  next();
};

const maxBytes = 2 * 1024 * 1024;
const column = z.number().int().min(0).max(127);
const importSchema = z.object({
  nama_file: z.string().trim().max(255).regex(/\.csv$/i, 'Berkas harus .csv'),
  isi: z.string().refine(v => Buffer.byteLength(v, 'utf8') <= maxBytes, 'Ukuran CSV maksimal 2 MB'),
  kolom: z.object({
    paket_id: column, balai_id: column, ruas_id: column, jenis_survei_id: column,
    semester: column.optional(), objek_id: column.optional(),
  }).strict().refine(v => new Set(Object.values(v)).size === Object.values(v).length, 'Gunakan kolom berbeda untuk setiap identitas'),
  simpan: z.boolean(),
}).strict();

function packageId(value: unknown) {
  const id = paketIdSchema.safeParse(value);
  if (!id.success) throw new ApiError(400, 'ID paket tidak valid');
  return id.data;
}

router.get('/paket/:id/impor-csv-r28', importGate, async (req, res) => {
  const id = packageId(req.params.id);
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ data: await supabaseRequest('/rest/v1/rpc/baca_impor_csv_r28', res.locals.identity.token, { method: 'POST', body: JSON.stringify({ p_paket_id: id }) }) });
});

router.post('/paket/:id/impor-csv-r28', importGate, providerOnly, async (req, res) => {
  const id = packageId(req.params.id);
  const parsed = importSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Berkas impor tidak valid', details: parsed.error.flatten() }); return; }
  const { nama_file, isi, kolom, simpan } = parsed.data;
  let table: CsvTable;
  try { table = parseCsv(isi); } catch (error) { throw new ApiError(400, (error as Error).message); }
  if (Object.values(kolom).some(index => index !== undefined && index >= table.headers.length)) throw new ApiError(400, 'Kolom yang dipilih tidak ada pada berkas');
  const data = await supabaseRequest<{ disimpan: boolean }>('/rest/v1/rpc/impor_csv_r28', res.locals.identity.token, {
    method: 'POST',
    body: JSON.stringify({
      p_paket_id: id, p_nama_file: nama_file, p_sha256: createHash('sha256').update(isi).digest('hex'),
      p_judul: table.headers, p_kolom: kolom, p_baris: table.records.map(r => ({ baris: r.line, isi: r.cells })), p_simpan: simpan,
    }),
  });
  res.setHeader('Cache-Control', 'private, no-store');
  if (simpan && !data.disimpan) { res.status(422).json({ error: 'Berkas belum disimpan. Perbaiki baris yang bermasalah.', data }); return; }
  res.status(data.disimpan ? 201 : 200).json({ data });
});

export default router;
