import { Router, type Request, type RequestHandler } from 'express';
import { z } from 'zod';
import { denyAdminWorkflowWrites } from '../middleware/workflow-write';
import { paketIdSchema } from '../schemas/paket';
import { ApiError, supabaseRequest } from '../services/supabase';

/**
 * R28 Berita Acara records ({draft, versions} per BA key) on the server. Attached files stay in lampiran-r28.
 * The RPCs decide who reads (package readers) and who writes (package members except Admin).
 * A write names the version it read; a stale version is a 409.
 */
const router = Router();
router.use(denyAdminWorkflowWrites);

const baGate: RequestHandler = (_req, _res, next) => {
  if (process.env.BA_R28_RPC !== 'true') throw new ApiError(503, 'Berita acara server belum diaktifkan');
  next();
};
const noStore: RequestHandler = (_req, res, next) => { res.setHeader('Cache-Control', 'private, no-store'); next(); };

function packageId(req: Request) {
  const id = paketIdSchema.safeParse(req.params.id);
  if (!id.success) throw new ApiError(400, 'ID paket tidak valid');
  return id.data;
}
const rpc = <T>(name: string, token: string, body: Record<string, unknown>) =>
  supabaseRequest<T>(`/rest/v1/rpc/${name}`, token, { method: 'POST', body: JSON.stringify(body) });

router.get('/paket/:id/ba', baGate, noStore, async (req, res) => {
  res.json({ data: await rpc('baca_ba_r28', res.locals.identity.token, { p_paket_id: packageId(req) }) });
});

const saveSchema = z.object({
  kunci: z.string().min(3).max(300).regex(/^[^\x00-\x1f\x7f]+$/),
  data: z.record(z.string(), z.unknown()),
  versi: z.number().int().positive().nullable(),
}).strict();
router.put('/paket/:id/ba', baGate, noStore, async (req, res) => {
  const id = packageId(req);
  const body = saveSchema.safeParse(req.body);
  if (!body.success || !body.data.kunci.startsWith(`${id}:`)) throw new ApiError(400, 'Berita acara tidak valid');
  if (JSON.stringify(body.data.data).length > 400000) throw new ApiError(400, 'Berita acara terlalu besar');
  const versi = await rpc<number>('simpan_ba_r28', res.locals.identity.token,
    { p_paket_id: id, p_kunci: body.data.kunci, p_data: body.data.data, p_versi: body.data.versi });
  res.json({ data: { kunci: body.data.kunci, versi } });
});

export default router;
