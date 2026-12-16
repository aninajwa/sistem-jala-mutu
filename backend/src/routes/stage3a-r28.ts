import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { denyAdminWorkflowWrites } from '../middleware/workflow-write';
import { paketIdSchema } from '../schemas/paket';
import { ApiError, supabaseRequest } from '../services/supabase';
import { workObjectsEnabled } from '../schemas/p1-work-objects';

/**
 * R28 Tahap 3A "Survei harian": each R28 daily record is a sesi_survei row plus its R28 fields
 * (stage3_r28_harian). Create and edit go through simpan_harian_r28, which checks the Tahap 2 approval,
 * scope, road, date and the Tahap 1 team/tool calibration.
 */
const router = Router();
router.use(denyAdminWorkflowWrites);

const r28DailyEnabled = () => process.env.STAGE3A_R28_HARIAN_RPC === 'true';
const r28DailyGate: RequestHandler = (_req, _res, next) => {
  if (!r28DailyEnabled()) throw new ApiError(503, 'Survei harian R28 belum diaktifkan');
  next();
};
const providerOnly: RequestHandler = (_req, res, next) => {
  if (!res.locals.identity.roles.some((r: { nama: string }) => r.nama === 'penyedia_jasa')) throw new ApiError(403, 'Hanya Penyedia Jasa boleh mencatat survei harian');
  next();
};

function params(req: Parameters<RequestHandler>[0]) {
  const id = paketIdSchema.safeParse(req.params.id);
  if (!id.success) throw new ApiError(400, 'ID paket tidak valid');
  if (req.params.sesiId === undefined) return { packageId: id.data, sesiId: null };
  const sesi = paketIdSchema.safeParse(req.params.sesiId);
  if (!sesi.success) throw new ApiError(400, 'ID sesi survei tidak valid');
  return { packageId: id.data, sesiId: sesi.data };
}

const scalar = z.union([z.number().finite(), z.string().max(5000), z.boolean(), z.null()]);
const dailySchema = z.object({
  expected_version: z.number().int().min(0).max(2147483646),
  jenis_survei_kode: z.string().regex(/^[A-Z][A-Z_]{1,49}$/),
  ruas_id: z.number().int().positive().max(2147483647),
  // Field names and values are checked again in simpan_harian_r28 (R28 DailySurveyRecord fields only).
  data: z.record(z.string().max(50), z.union([scalar, z.record(z.string().max(200), z.union([z.string().max(5000), z.boolean()]))]))
    .refine(v => Object.keys(v).length <= 40, 'Isian terlalu banyak'),
}).strict();

const rpc = (name: string, token: string, body: Record<string, unknown>) =>
  supabaseRequest(`/rest/v1/rpc/${name}`, token, { method: 'POST', body: JSON.stringify(body) });

router.get('/paket/:id/tahap3a-r28', r28DailyGate, async (req, res) => {
  const { packageId } = params(req);
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ data: await rpc('baca_harian_r28', res.locals.identity.token, { p_paket_id: packageId }) });
});

const save: RequestHandler = async (req, res) => {
  const { packageId, sesiId } = params(req);
  const parsed = dailySchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Kegiatan harian tidak valid', details: parsed.error.flatten() }); return; }
  const d = parsed.data;
  const hasLocation = Object.hasOwn(d.data, 'locationId');
  const hasObject = Object.hasOwn(d.data, 'objectId');
  const validId = (value: unknown) => typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 2147483647;
  if (hasLocation !== hasObject || (hasLocation && (!validId(d.data.locationId) || !validId(d.data.objectId)))) throw new ApiError(400, 'ID lokasi dan objek harus dipilih bersama.');
  if (!workObjectsEnabled() && hasLocation) throw new ApiError(503, 'Identitas objek pekerjaan belum diaktifkan.');
  if (workObjectsEnabled() && sesiId === null && !hasLocation) throw new ApiError(400, 'Pilih lokasi dan objek pekerjaan.');
  const data = await rpc('simpan_harian_r28', res.locals.identity.token, {
    p_paket_id: packageId, p_sesi_id: sesiId, p_expected_version: d.expected_version,
    p_jenis_survei_kode: d.jenis_survei_kode, p_ruas_id: d.ruas_id, p_data: d.data,
  });
  res.setHeader('Cache-Control', 'private, no-store');
  res.status(sesiId === null ? 201 : 200).json({ data });
};
router.post('/paket/:id/tahap3a-r28', r28DailyGate, providerOnly, save);
router.put('/paket/:id/tahap3a-r28/:sesiId', r28DailyGate, providerOnly, save);

export default router;
