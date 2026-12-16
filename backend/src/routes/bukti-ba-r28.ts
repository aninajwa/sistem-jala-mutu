import { Router, type Request, type RequestHandler } from 'express';
import { z } from 'zod';
import { denyAdminWorkflowWrites } from '../middleware/workflow-write';
import { paketIdSchema } from '../schemas/paket';
import { ApiError, supabaseRequest } from '../services/supabase';

/**
 * Evidence behind a scoped R28 Berita Acara (one staged V&V activity, or one acceptance T1-T4/final): an append-only
 * history. The PIC names the source records; the database copies them, and adds the time and the actor itself.
 */
const router = Router();
router.use(denyAdminWorkflowWrites);

const buktiGate: RequestHandler = (_req, res, next) => {
  if (process.env.BUKTI_BA_R28_RPC !== 'true') throw new ApiError(503, 'Riwayat bukti berita acara belum diaktifkan');
  res.setHeader('Cache-Control', 'private, no-store');
  next();
};

function packageId(req: Request) {
  const id = paketIdSchema.safeParse(req.params.id);
  if (!id.success) throw new ApiError(400, 'ID paket tidak valid');
  return id.data;
}
const rpc = (name: string, token: string, body: Record<string, unknown>) =>
  supabaseRequest<unknown>(`/rest/v1/rpc/${name}`, token, { method: 'POST', body: JSON.stringify(body) });

router.get('/paket/:id/bukti-ba', buktiGate, async (req, res) => {
  res.json({ data: await rpc('baca_bukti_ba_r28', res.locals.identity.token, { p_paket_id: packageId(req) }) });
});

const text = z.string().trim().min(1).max(2000);
const shared = {
  survey: z.enum(['IRI', 'PCI', 'Lendutan', 'Jembatan', 'Lereng', 'Drainase', 'Lalu Lintas', 'RNI']),
  reference: text,
  recordIds: z.array(z.string().regex(/^SESI-[1-9]\d{0,8}$/)).min(1).max(1000),
  note: text,
  correctionReason: text.optional(),
};
const saveSchema = z.object({
  versi: z.number().int().min(0),
  data: z.discriminatedUnion('kind', [
    z.object({ ...shared, kind: z.literal('bertahap'), activityRef: z.string().regex(/^[A-Za-z0-9_]{1,64}$/),
      decision: z.enum(['Sesuai', 'Temuan']).optional(), volume: z.string().max(50).optional(), unit: z.string().max(50).optional() }).strict(),
    z.object({ ...shared, kind: z.literal('penerimaan'), acceptanceScope: z.enum(['T1', 'T2', 'T3', 'T4', 'final']),
      volume: text, unit: text, bridgeLength: text.optional() }).strict(),
  ]),
}).strict();
router.post('/paket/:id/bukti-ba', buktiGate, async (req, res) => {
  const id = packageId(req);
  const body = saveSchema.safeParse(req.body);
  if (!body.success) throw new ApiError(400, 'Bukti kegiatan tidak valid');
  res.status(201).json({ data: await rpc('simpan_bukti_ba_r28', res.locals.identity.token,
    { p_paket_id: id, p_versi: body.data.versi, p_data: body.data.data }) });
});

export default router;
