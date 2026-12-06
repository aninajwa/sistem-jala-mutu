import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { denyAdminWorkflowWrites } from '../middleware/workflow-write';
import { paketIdSchema } from '../schemas/paket';
import { ApiError, supabaseRequest } from '../services/supabase';

/**
 * R28 Tahap 4 "Penyiapan data & gerbang RNI/LRS": the package's R28 submission state and the staged (V&V bertahap)
 * source-form answers. simpan_penyerahan_r28 checks who may change which field; VALID and readiness confirmation
 * never come from this screen.
 */
const router = Router();
router.use(denyAdminWorkflowWrites);

const r28SubmissionEnabled = () => process.env.STAGE4_R28_PENYERAHAN_RPC === 'true';
const r28SubmissionGate: RequestHandler = (_req, _res, next) => {
  if (!r28SubmissionEnabled()) throw new ApiError(503, 'Penyiapan data R28 belum diaktifkan');
  next();
};
const providerOrPic: RequestHandler = (_req, res, next) => {
  if (!res.locals.identity.roles.some((r: { nama: string }) => ['penyedia_jasa', 'pic_balai'].includes(r.nama))) {
    throw new ApiError(403, 'Hanya Penyedia Jasa atau PIC Balai boleh mengisi penyiapan data');
  }
  next();
};

function packageId(req: Parameters<RequestHandler>[0]) {
  const id = paketIdSchema.safeParse(req.params.id);
  if (!id.success) throw new ApiError(400, 'ID paket tidak valid');
  return id.data;
}

// Field names and values are checked again in simpan_penyerahan_r28 (R28 SubmissionState fields, "<survey>:staged" answers).
const submissionSchema = z.object({
  expected_version: z.number().int().min(0).max(2147483646),
  data: z.record(z.string().max(50), z.unknown()).refine(v => Object.keys(v).length <= 30, 'Isian terlalu banyak'),
  jawaban: z.record(z.string().max(80), z.record(z.string().max(200), z.string().max(5000))).refine(v => Object.keys(v).length <= 20, 'Jawaban terlalu banyak'),
}).strict();

const rpc = (name: string, token: string, body: Record<string, unknown>) =>
  supabaseRequest(`/rest/v1/rpc/${name}`, token, { method: 'POST', body: JSON.stringify(body) });

router.get('/paket/:id/tahap4-r28', r28SubmissionGate, async (req, res) => {
  const id = packageId(req);
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ data: await rpc('baca_penyerahan_r28', res.locals.identity.token, { p_paket_id: id }) });
});

router.put('/paket/:id/tahap4-r28', r28SubmissionGate, providerOrPic, async (req, res) => {
  const id = packageId(req);
  const parsed = submissionSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Data penyerahan tidak valid', details: parsed.error.flatten() }); return; }
  const data = await rpc('simpan_penyerahan_r28', res.locals.identity.token, {
    p_paket_id: id, p_expected_version: parsed.data.expected_version, p_data: parsed.data.data, p_jawaban: parsed.data.jawaban,
  });
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ data });
});

export default router;
