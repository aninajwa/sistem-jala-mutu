import { Router, type Request, type RequestHandler } from 'express';
import { z } from 'zod';
import { denyAdminWorkflowWrites } from '../middleware/workflow-write';
import { paketIdSchema } from '../schemas/paket';
import { ApiError, supabaseFetch, supabaseRequest } from '../services/supabase';

/**
 * R28 Tahap 6, source form "Berita Acara Penerimaan Data - Survei Lendutan". One source form holds one device (FWD/BB/LWD),
 * one period and five roads, so a package may have several. The client makes the UUID: a retry after a timeout cannot
 * create a second form (stale version, 409, then read again). The database checks role, lock, document, keys and values.
 */
const router = Router();
router.use(denyAdminWorkflowWrites);

const formulirGate: RequestHandler = (_req, res, next) => {
  if (process.env.STAGE6_R28_FORMULIR_RPC !== 'true') throw new ApiError(503, 'Formulir penerimaan belum diaktifkan');
  res.setHeader('Cache-Control', 'private, no-store');
  next();
};
function packageId(req: Request) {
  const id = paketIdSchema.safeParse(req.params.id);
  if (!id.success) throw new ApiError(400, 'ID paket tidak valid');
  return id.data;
}
function formId(req: Request) {
  const id = z.uuid().safeParse(req.params.formulirId);
  if (!id.success) throw new ApiError(400, 'ID formulir tidak valid');
  return id.data;
}
const post = (body: Record<string, unknown>) => ({ method: 'POST', body: JSON.stringify(body) });

router.get('/paket/:id/tahap6-r28/formulir/LENDUTAN', formulirGate, async (req, res) => {
  res.json({ data: await supabaseRequest('/rest/v1/rpc/baca_formulir_lendutan_r28', res.locals.identity.token, post({ p_paket_id: packageId(req) })) });
});

const saveSchema = z.object({
  expected_version: z.number().int().min(0).max(2147483646),
  dokumen_id: z.string().min(1).max(100),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  jawaban: z.record(z.string().min(1).max(80), z.string().max(4000)).refine(v => Object.keys(v).length <= 100, 'Isian terlalu banyak'),
}).strict();
router.put('/paket/:id/tahap6-r28/formulir/LENDUTAN/:formulirId', formulirGate, async (req, res) => {
  const [id, formulirId] = [packageId(req), formId(req)];
  const body = saveSchema.safeParse(req.body);
  if (!body.success) throw new ApiError(400, 'Data formulir penerimaan tidak valid');
  res.json({ data: await supabaseRequest('/rest/v1/rpc/simpan_formulir_lendutan_r28', res.locals.identity.token, post({
    p_paket_id: id, p_formulir_id: formulirId, p_expected_version: body.data.expected_version,
    p_dokumen_id: body.data.dokumen_id, p_sha256: body.data.sha256, p_jawaban: body.data.jawaban,
  })) });
});

router.delete('/paket/:id/tahap6-r28/formulir/LENDUTAN/:formulirId', formulirGate, async (req, res) => {
  const [id, formulirId] = [packageId(req), formId(req)];
  const versi = z.string().regex(/^[1-9]\d{0,8}$/).safeParse(req.query.versi);
  if (!versi.success) throw new ApiError(400, 'Versi formulir wajib dikirim');
  // The RPC returns void: PostgREST answers 204 without a body.
  const response = await supabaseFetch('/rest/v1/rpc/batalkan_formulir_lendutan_r28', res.locals.identity.token,
    post({ p_paket_id: id, p_formulir_id: formulirId, p_expected_version: Number(versi.data) }));
  await response.arrayBuffer();
  res.json({ data: { formulir_id: formulirId } });
});

export default router;
