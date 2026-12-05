import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { denyAdminWorkflowWrites } from '../middleware/workflow-write';
import { paketIdSchema } from '../schemas/paket';
import { ApiError, supabaseRequest } from '../services/supabase';

/**
 * R28 Tahap 5 "Audit tingkat 1-3": one R28 AuditLevel object and its audit source-form answers per level.
 * simpan_audit_r28 checks who may write which level (Tingkat 1 Penyedia, Tingkat 2 PIC Balai, Tingkat 3 Direktorat;
 * Penyedia only answers a Tingkat 2 or 3 clarification). Not wired: the Ditolak decision (correction cases).
 */
const router = Router();
router.use(denyAdminWorkflowWrites);

const r28AuditEnabled = () => process.env.STAGE5_R28_AUDIT_RPC === 'true';
const r28AuditGate: RequestHandler = (_req, _res, next) => {
  if (!r28AuditEnabled()) throw new ApiError(503, 'Audit R28 belum diaktifkan');
  next();
};
const auditRole: RequestHandler = (_req, res, next) => {
  if (!res.locals.identity.roles.some((r: { nama: string }) => ['penyedia_jasa', 'pic_balai', 'direktorat'].includes(r.nama))) {
    throw new ApiError(403, 'Hanya Penyedia Jasa, PIC Balai atau Direktorat boleh mengisi audit');
  }
  next();
};

function packageId(req: Parameters<RequestHandler>[0]) {
  const id = paketIdSchema.safeParse(req.params.id);
  if (!id.success) throw new ApiError(400, 'ID paket tidak valid');
  return id.data;
}

const levelSchema = z.enum(['1', '2', '3']).transform(Number);
// Field names and values are checked again in simpan_audit_r28 (R28 AuditLevel fields, "<survey>:audit" answers).
const auditSchema = z.object({
  expected_version: z.number().int().min(0).max(2147483646),
  data: z.record(z.string().max(50), z.unknown()).refine(v => Object.keys(v).length <= 20, 'Isian terlalu banyak'),
  jawaban: z.record(z.string().max(80), z.record(z.string().max(200), z.string().max(5000))).refine(v => Object.keys(v).length <= 20, 'Jawaban terlalu banyak'),
}).strict();

const rpc = (name: string, token: string, body: Record<string, unknown>) =>
  supabaseRequest(`/rest/v1/rpc/${name}`, token, { method: 'POST', body: JSON.stringify(body) });

router.get('/paket/:id/tahap5-r28', r28AuditGate, async (req, res) => {
  const id = packageId(req);
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ data: await rpc('baca_audit_r28', res.locals.identity.token, { p_paket_id: id }) });
});

router.put('/paket/:id/tahap5-r28/:tingkat', r28AuditGate, auditRole, async (req, res) => {
  const id = packageId(req);
  const level = levelSchema.safeParse(req.params.tingkat);
  const parsed = auditSchema.safeParse(req.body);
  if (!level.success || !parsed.success) {
    res.status(400).json({ error: 'Data audit tidak valid', details: parsed.success ? undefined : parsed.error.flatten() }); return;
  }
  const data = await rpc('simpan_audit_r28', res.locals.identity.token, {
    p_paket_id: id, p_tingkat: level.data, p_expected_version: parsed.data.expected_version, p_data: parsed.data.data, p_jawaban: parsed.data.jawaban,
  });
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ data });
});

export default router;
