import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { denyAdminWorkflowWrites } from '../middleware/workflow-write';
import { paketIdSchema } from '../schemas/paket';
import { ApiError, supabaseRequest } from '../services/supabase';

/**
 * R28 Tindakan Perbaikan: one R28 CorrectionCase per row (table koreksi_r28). simpan_koreksi_r28 checks who may open a
 * case, that the finding's identity never changes and the status transitions per role (Penyedia drafts, submits and
 * executes; the reviewer approves or returns, records the retest and closes; reviewer is Direktorat for Audit tingkat 3,
 * Penyedia for Audit tingkat 1, otherwise PIC Balai). The full technical checks stay in the R28 client.
 */
const router = Router();
router.use(denyAdminWorkflowWrites);

const koreksiEnabled = () => process.env.KOREKSI_R28_RPC === 'true';
const koreksiGate: RequestHandler = (_req, _res, next) => {
  if (!koreksiEnabled()) throw new ApiError(503, 'Tindakan perbaikan R28 belum diaktifkan');
  next();
};
const caseRole: RequestHandler = (_req, res, next) => {
  if (!res.locals.identity.roles.some((r: { nama: string }) => ['penyedia_jasa', 'pic_balai', 'direktorat'].includes(r.nama))) {
    throw new ApiError(403, 'Hanya Penyedia Jasa, PIC Balai atau Direktorat boleh mengisi tindakan perbaikan');
  }
  next();
};

function packageId(req: Parameters<RequestHandler>[0]) {
  const id = paketIdSchema.safeParse(req.params.id);
  if (!id.success) throw new ApiError(400, 'ID paket tidak valid');
  return id.data;
}

const caseIdSchema = z.string().regex(/^[A-Za-z0-9._:-]{1,80}$/);
// Field names and values are checked again in simpan_koreksi_r28 (R28 CorrectionCase fields).
const caseSchema = z.object({
  expected_version: z.number().int().min(0).max(2147483646),
  data: z.record(z.string().max(50), z.unknown()).refine(v => Object.keys(v).length <= 60, 'Isian terlalu banyak'),
}).strict();

const rpc = (name: string, token: string, body: Record<string, unknown>) =>
  supabaseRequest(`/rest/v1/rpc/${name}`, token, { method: 'POST', body: JSON.stringify(body) });

router.get('/paket/:id/koreksi-r28', koreksiGate, async (req, res) => {
  const id = packageId(req);
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ data: await rpc('baca_koreksi_r28', res.locals.identity.token, { p_paket_id: id }) });
});

// Case history (tab Riwayat): the saves that changed status, decision, retest or verification evidence, oldest first.
router.get('/paket/:id/koreksi-r28/riwayat', koreksiGate, async (req, res) => {
  const id = packageId(req);
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ data: await rpc('baca_riwayat_koreksi_r28', res.locals.identity.token, { p_paket_id: id }) });
});

router.put('/paket/:id/koreksi-r28/:kasusId', koreksiGate, caseRole, async (req, res) => {
  const id = packageId(req);
  const kasusId = caseIdSchema.safeParse(req.params.kasusId);
  const parsed = caseSchema.safeParse(req.body);
  if (!kasusId.success || !parsed.success) {
    res.status(400).json({ error: 'Data kasus tidak valid', details: parsed.success ? undefined : parsed.error.flatten() }); return;
  }
  const data = await rpc('simpan_koreksi_r28', res.locals.identity.token, {
    p_paket_id: id, p_kasus_id: kasusId.data, p_expected_version: parsed.data.expected_version, p_data: parsed.data.data,
  });
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ data });
});

export default router;
