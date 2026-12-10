import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { denyAdminWorkflowWrites } from '../middleware/workflow-write';
import { paketIdSchema } from '../schemas/paket';
import { ApiError, supabaseRequest } from '../services/supabase';

/**
 * R28 Tahap 1 langkah 2: per-survey checklist (with the source-form answers), PIC review per survey x subject
 * and the provider's response. The package confirmation (stage1_pic_konfirmasi) is derived in the RPCs.
 */
const router = Router();
router.use(denyAdminWorkflowWrites);

const r28ReviewEnabled = () => process.env.STAGE1_R28_REVIEW_RPC === 'true';
const r28ReviewGate: RequestHandler = (_req, _res, next) => {
  if (!r28ReviewEnabled()) throw new ApiError(503, 'Pemeriksaan kalibrasi R28 belum diaktifkan');
  next();
};
const hasRole = (res: Parameters<RequestHandler>[1], role: string) => res.locals.identity.roles.some((r: { nama: string }) => r.nama === role);
const providerOnly: RequestHandler = (_req, res, next) => { if (!hasRole(res, 'penyedia_jasa')) throw new ApiError(403, 'Hanya Penyedia Jasa boleh mengisi checklist kalibrasi'); next(); };
const picOnly: RequestHandler = (_req, res, next) => { if (!hasRole(res, 'pic_balai')) throw new ApiError(403, 'Hanya PIC Balai boleh memeriksa kalibrasi'); next(); };

function params(req: Parameters<RequestHandler>[0]) {
  const id = paketIdSchema.safeParse(req.params.id);
  if (!id.success) throw new ApiError(400, 'ID paket tidak valid');
  const kode = req.params.kode;
  if (kode !== undefined && typeof kode !== 'string') throw new ApiError(400, 'Kode jenis survei tidak valid');
  if (kode !== undefined && !/^[A-Z][A-Z_]{1,49}$/.test(kode)) throw new ApiError(400, 'Kode jenis survei tidak valid');
  return { packageId: id.data, kode };
}

const version = z.number().int().min(0).max(2147483646);
const subject = z.enum(['Alat dan personel', 'Sertifikat kalibrasi', 'Hasil kalibrasi', 'Dokumen pendukung']);
const checklistSchema = z.object({
  expected_version: version,
  jawaban: z.record(z.string().max(200), z.string().max(20000)).refine(value => Object.keys(value).length <= 2000, 'Jawaban terlalu banyak'),
  selesai: z.boolean(),
}).strict();
const reviewSchema = z.object({
  subjek: subject, expected_version: version,
  hasil: z.enum(['Sesuai', 'Perlu klarifikasi', 'Ada ketidaksesuaian']),
  catatan: z.string().trim().min(1).max(2000), referensi_bukti: z.string().trim().max(255),
  tanda_sumber: z.string().min(1).max(64),
}).strict().refine(d => d.hasil !== 'Ada ketidaksesuaian' || d.referensi_bukti.length > 0, 'Cantumkan referensi bukti ketidaksesuaian');
const responseSchema = z.object({
  subjek: subject, expected_version: version.min(1),
  catatan: z.string().trim().min(1).max(2000), referensi: z.string().trim().max(255),
}).strict();

const rpc = (name: string, token: string, body: Record<string, unknown>) =>
  supabaseRequest(`/rest/v1/rpc/${name}`, token, { method: 'POST', body: JSON.stringify(body) });

router.get('/paket/:id/tahap1-r28', r28ReviewGate, async (req, res) => {
  const { packageId } = params(req);
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ data: await rpc('baca_tahap1_r28', res.locals.identity.token, { p_paket_id: packageId }) });
});
router.put('/paket/:id/tahap1-r28/checklist/:kode', r28ReviewGate, providerOnly, async (req, res) => {
  const { packageId, kode } = params(req);
  const parsed = checklistSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Checklist kalibrasi tidak valid', details: parsed.error.flatten() }); return; }
  const data = await rpc('simpan_checklist_kalibrasi_r28', res.locals.identity.token, {
    p_paket_id: packageId, p_jenis_survei_kode: kode, p_expected_version: parsed.data.expected_version,
    p_jawaban: parsed.data.jawaban, p_selesai: parsed.data.selesai,
  });
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ data });
});
router.put('/paket/:id/tahap1-r28/review/:kode', r28ReviewGate, picOnly, async (req, res) => {
  const { packageId, kode } = params(req);
  const parsed = reviewSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Hasil pemeriksaan tidak valid', details: parsed.error.flatten() }); return; }
  const d = parsed.data;
  const data = await rpc('simpan_review_kalibrasi_r28', res.locals.identity.token, {
    p_paket_id: packageId, p_jenis_survei_kode: kode, p_subjek: d.subjek, p_expected_version: d.expected_version,
    p_hasil: d.hasil, p_catatan: d.catatan, p_referensi_bukti: d.referensi_bukti, p_tanda_sumber: d.tanda_sumber,
  });
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ data });
});
router.post('/paket/:id/tahap1-r28/review/:kode/tanggapan', r28ReviewGate, providerOnly, async (req, res) => {
  const { packageId, kode } = params(req);
  const parsed = responseSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Tanggapan tidak valid', details: parsed.error.flatten() }); return; }
  const d = parsed.data;
  const data = await rpc('tanggapi_review_kalibrasi_r28', res.locals.identity.token, {
    p_paket_id: packageId, p_jenis_survei_kode: kode, p_subjek: d.subjek, p_expected_version: d.expected_version,
    p_catatan: d.catatan, p_referensi: d.referensi,
  });
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ data });
});

export default router;
