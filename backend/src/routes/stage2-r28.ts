import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { denyAdminWorkflowWrites } from '../middleware/workflow-write';
import { paketIdSchema } from '../schemas/paket';
import { ApiError, supabaseRequest } from '../services/supabase';

/**
 * R28 Tahap 2 "Validasi produksi": production test per survey (provider), package submission (provider),
 * PIC decision with BA reference, PIC note. The RPCs reset the decision when a submitted value changes.
 */
const router = Router();
router.use(denyAdminWorkflowWrites);

const r28ProductionEnabled = () => process.env.STAGE2_R28_PRODUKSI_RPC === 'true';
const r28ProductionGate: RequestHandler = (_req, _res, next) => {
  if (!r28ProductionEnabled()) throw new ApiError(503, 'Validasi produksi R28 belum diaktifkan');
  next();
};
const hasRole = (res: Parameters<RequestHandler>[1], role: string) => res.locals.identity.roles.some((r: { nama: string }) => r.nama === role);
const providerOnly: RequestHandler = (_req, res, next) => { if (!hasRole(res, 'penyedia_jasa')) throw new ApiError(403, 'Hanya Penyedia Jasa boleh mengisi validasi produksi'); next(); };
const picOnly: RequestHandler = (_req, res, next) => { if (!hasRole(res, 'pic_balai')) throw new ApiError(403, 'Hanya PIC Balai boleh memutuskan validasi produksi'); next(); };

function params(req: Parameters<RequestHandler>[0]) {
  const id = paketIdSchema.safeParse(req.params.id);
  if (!id.success) throw new ApiError(400, 'ID paket tidak valid');
  const kode = req.params.kode;
  if (kode !== undefined && typeof kode !== 'string') throw new ApiError(400, 'Kode jenis survei tidak valid');
  if (kode !== undefined && !/^[A-Z][A-Z_]{1,49}$/.test(kode)) throw new ApiError(400, 'Kode jenis survei tidak valid');
  return { packageId: id.data, kode };
}

const version = z.number().int().min(0).max(2147483646);
const scalar = z.union([z.number().finite(), z.string().max(5000), z.boolean(), z.null()]);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v), 'Tanggal tidak valid');
const failure = z.object({ reference: z.string().max(500), methodReview: z.string().max(2000), date: z.string().max(40) });
const productionSchema = z.object({
  expected_version: version,
  // Key names and shapes are checked again in simpan_produksi_r28 (R28 ProductionTest fields only).
  hasil: z.record(z.string().max(50), z.union([scalar, z.record(z.string().max(200), scalar)]))
    .refine(v => Object.keys(v).length <= 60, 'Isian terlalu banyak'),
  tanggal_uji: isoDate.nullable(),
  kegagalan: z.record(z.string().max(50), z.array(failure).max(50)).refine(v => Object.keys(v).length <= 10, 'Catatan gagal terlalu banyak'),
}).strict();
const submitSchema = z.object({ expected_version: version, catatan: z.string().max(2000) }).strict();
const reviewSchema = z.object({
  expected_version: version.min(1), keputusan: z.enum(['DISETUJUI', 'PERLU_REVISI']),
  catatan: z.string().max(2000), nomor_ba: z.string().max(255),
}).strict()
  .refine(d => d.keputusan !== 'PERLU_REVISI' || d.catatan.trim().length > 0, 'Perlu Revisi butuh alasan')
  .refine(d => d.keputusan !== 'DISETUJUI' || d.nomor_ba.trim().length > 0, 'Disetujui butuh nomor BA');
const noteSchema = z.object({ expected_version: version, catatan: z.string().max(2000) }).strict();

const rpc = (name: string, token: string, body: Record<string, unknown>) =>
  supabaseRequest(`/rest/v1/rpc/${name}`, token, { method: 'POST', body: JSON.stringify(body) });
function invalid(res: Parameters<RequestHandler>[1], message: string, error: z.ZodError) {
  res.status(400).json({ error: message, details: error.flatten() });
}

router.get('/paket/:id/tahap2-r28', r28ProductionGate, async (req, res) => {
  const { packageId } = params(req);
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ data: await rpc('baca_produksi_r28', res.locals.identity.token, { p_paket_id: packageId }) });
});
router.put('/paket/:id/tahap2-r28/produksi/:kode', r28ProductionGate, providerOnly, async (req, res) => {
  const { packageId, kode } = params(req);
  const parsed = productionSchema.safeParse(req.body);
  if (!parsed.success) { invalid(res, 'Hasil uji produksi tidak valid', parsed.error); return; }
  const d = parsed.data;
  const data = await rpc('simpan_produksi_r28', res.locals.identity.token, {
    p_paket_id: packageId, p_jenis_survei_kode: kode, p_expected_version: d.expected_version,
    p_hasil: d.hasil, p_tanggal_uji: d.tanggal_uji, p_kegagalan: d.kegagalan,
  });
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ data });
});
router.post('/paket/:id/tahap2-r28/pengajuan', r28ProductionGate, providerOnly, async (req, res) => {
  const { packageId } = params(req);
  const parsed = submitSchema.safeParse(req.body);
  if (!parsed.success) { invalid(res, 'Pengajuan validasi produksi tidak valid', parsed.error); return; }
  const data = await rpc('ajukan_produksi_r28', res.locals.identity.token, {
    p_paket_id: packageId, p_expected_version: parsed.data.expected_version, p_catatan: parsed.data.catatan.trim(),
  });
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ data });
});
router.post('/paket/:id/tahap2-r28/review', r28ProductionGate, picOnly, async (req, res) => {
  const { packageId } = params(req);
  const parsed = reviewSchema.safeParse(req.body);
  if (!parsed.success) { invalid(res, 'Keputusan validasi produksi tidak valid', parsed.error); return; }
  const d = parsed.data;
  const data = await rpc('review_produksi_r28', res.locals.identity.token, {
    p_paket_id: packageId, p_expected_version: d.expected_version, p_keputusan: d.keputusan,
    p_catatan: d.catatan.trim(), p_nomor_ba: d.nomor_ba.trim(),
  });
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ data });
});
router.put('/paket/:id/tahap2-r28/catatan', r28ProductionGate, picOnly, async (req, res) => {
  const { packageId } = params(req);
  const parsed = noteSchema.safeParse(req.body);
  if (!parsed.success) { invalid(res, 'Catatan tidak valid', parsed.error); return; }
  const data = await rpc('catat_produksi_r28', res.locals.identity.token, {
    p_paket_id: packageId, p_expected_version: parsed.data.expected_version, p_catatan: parsed.data.catatan.trim(),
  });
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ data });
});

export default router;
