import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { denyAdminWorkflowWrites } from '../middleware/workflow-write';
import { paketIdSchema } from '../schemas/paket';
import { ApiError, supabaseRequest } from '../services/supabase';

/**
 * R28 Tahap 6 "Penerimaan": the package's R28 acceptance state (term progress, partial acceptance BA, criteria,
 * Semester II evidence, decision) and its contract terms (public.termin). simpan_penerimaan_r28 checks who may change
 * which field. Not wired: T3/T4, revalidation Semester II, final report and final acceptance (need VALID and Audit Tingkat 3).
 */
const router = Router();
router.use(denyAdminWorkflowWrites);

const r28AcceptanceEnabled = () => process.env.STAGE6_R28_PENERIMAAN_RPC === 'true';
const r28AcceptanceGate: RequestHandler = (_req, _res, next) => {
  if (!r28AcceptanceEnabled()) throw new ApiError(503, 'Penerimaan R28 belum diaktifkan');
  next();
};
const providerOrPic: RequestHandler = (_req, res, next) => {
  if (!res.locals.identity.roles.some((r: { nama: string }) => ['penyedia_jasa', 'pic_balai'].includes(r.nama))) {
    throw new ApiError(403, 'Hanya Penyedia Jasa atau PIC Balai boleh mengisi penerimaan');
  }
  next();
};

function packageId(req: Parameters<RequestHandler>[0]) {
  const id = paketIdSchema.safeParse(req.params.id);
  if (!id.success) throw new ApiError(400, 'ID paket tidak valid');
  return id.data;
}

// Field names and values are checked again in simpan_penerimaan_r28 (R28 acceptance fields).
const acceptanceSchema = z.object({
  expected_version: z.number().int().min(0).max(2147483646),
  data: z.record(z.string().max(50), z.unknown()).refine(v => Object.keys(v).length <= 15, 'Isian terlalu banyak'),
}).strict();

const rpc = (name: string, token: string, body: Record<string, unknown>) =>
  supabaseRequest(`/rest/v1/rpc/${name}`, token, { method: 'POST', body: JSON.stringify(body) });

/** R28 screens (Tahap 4 document list) read every field of the Semester II evidence; a partly filled one crashes them. */
const BLANK_SEMESTER_TWO = {
  calibrationDate: '', calibrationReference: '', validationDate: '', validationReference: '',
  uploadDate: '', uploadValid: false, objectionsClosed: false, finalReportReference: '',
};
function withFullEvidence(data: Record<string, unknown>) {
  const evidence = data.semesterTwoEvidence;
  if (!evidence || typeof evidence !== 'object' || Array.isArray(evidence)) return data;
  return { ...data, semesterTwoEvidence: { ...BLANK_SEMESTER_TWO, ...evidence } };
}

router.get('/paket/:id/tahap6-r28', r28AcceptanceGate, async (req, res) => {
  const id = packageId(req);
  res.setHeader('Cache-Control', 'private, no-store');
  const saved = await rpc('baca_penerimaan_r28', res.locals.identity.token, { p_paket_id: id }) as { data?: Record<string, unknown> };
  res.json({ data: saved?.data ? { ...saved, data: withFullEvidence(saved.data) } : saved });
});

router.put('/paket/:id/tahap6-r28', r28AcceptanceGate, providerOrPic, async (req, res) => {
  const id = packageId(req);
  const parsed = acceptanceSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Data penerimaan tidak valid', details: parsed.error.flatten() }); return; }
  const data = await rpc('simpan_penerimaan_r28', res.locals.identity.token, {
    p_paket_id: id, p_expected_version: parsed.data.expected_version, p_data: withFullEvidence(parsed.data.data),
  });
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ data });
});

export default router;
