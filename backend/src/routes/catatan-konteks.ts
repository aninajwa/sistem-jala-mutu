import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { denyAdminWorkflowWrites } from '../middleware/workflow-write';
import { paketIdSchema } from '../schemas/paket';
import { ApiError, supabaseRequest } from '../services/supabase';

/**
 * R28 "Catatan Direktorat" (Tahap 0-4) and "Catatan Pengawasan Lapangan" (Tahap 3A). Notes are coordination only:
 * they never change a check result. The RPCs check who may write (Direktorat; PIC Balai for tahap3a-lapangan),
 * who sees which note, that only the author edits or withdraws, and that only a recipient marks a note read.
 */
const router = Router();
router.use(denyAdminWorkflowWrites);

const catatanEnabled = () => process.env.CATATAN_KONTEKS_RPC === 'true';
const catatanGate: RequestHandler = (_req, _res, next) => {
  if (!catatanEnabled()) throw new ApiError(503, 'Catatan Direktorat belum diaktifkan');
  next();
};

function packageId(req: Parameters<RequestHandler>[0]) {
  const id = paketIdSchema.safeParse(req.params.id);
  if (!id.success) throw new ApiError(400, 'ID paket tidak valid');
  return id.data;
}
function noteId(req: Parameters<RequestHandler>[0]) {
  if (!/^[1-9]\d{0,15}$/.test(String(req.params.catatanId))) throw new ApiError(400, 'ID catatan tidak valid');
  return Number(req.params.catatanId);
}

const text = z.string().trim().min(3).max(2000);
const writeSchema = z.object({
  konteks: z.enum(['tahap0', 'tahap1', 'tahap2', 'tahap3a', 'tahap3a-lapangan', 'tahap3b', 'tahap4']),
  subkonteks: z.string().max(50).default(''),
  peran_penerima: z.enum(['penyedia_jasa', 'pic_balai']),
  objek: z.string().max(300).default(''),
  fase: z.enum(['awal', 'hasil']),
  teks: text,
}).strict();
// Either a new text or a withdrawal reason.
const editSchema = z.union([
  z.object({ teks: text }).strict(),
  z.object({ alasan: z.string().trim().min(1).max(2000) }).strict(),
]);

const rpc = (name: string, token: string, body: Record<string, unknown>) =>
  supabaseRequest(`/rest/v1/rpc/${name}`, token, { method: 'POST', body: JSON.stringify(body) });
const reply = (res: Parameters<RequestHandler>[1], data: unknown) => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ data });
};

// R28 Notifikasi page: every note addressed to the caller's roles across their packages, with their read status.
router.get('/catatan-saya', catatanGate, async (_req, res) => {
  reply(res, await rpc('baca_catatan_saya', res.locals.identity.token, {}));
});

router.get('/paket/:id/catatan', catatanGate, async (req, res) => {
  reply(res, await rpc('baca_catatan_konteks', res.locals.identity.token, { p_paket_id: packageId(req) }));
});

router.post('/paket/:id/catatan', catatanGate, async (req, res) => {
  const id = packageId(req);
  const parsed = writeSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Catatan tidak valid', details: parsed.error.flatten() }); return; }
  const b = parsed.data;
  reply(res, await rpc('tulis_catatan_konteks', res.locals.identity.token, {
    p_paket_id: id, p_konteks: b.konteks, p_subkonteks: b.subkonteks, p_peran_penerima: b.peran_penerima,
    p_objek: b.objek, p_fase: b.fase, p_teks: b.teks,
  }));
});

router.patch('/paket/:id/catatan/:catatanId', catatanGate, async (req, res) => {
  packageId(req);
  const catatan = noteId(req);
  const parsed = editSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Perubahan catatan tidak valid', details: parsed.error.flatten() }); return; }
  const body = parsed.data;
  reply(res, await rpc('ubah_catatan_konteks', res.locals.identity.token, {
    p_catatan_id: catatan, p_teks: 'teks' in body ? body.teks : null, p_alasan: 'alasan' in body ? body.alasan : null,
  }));
});

router.post('/paket/:id/catatan/:catatanId/dibaca', catatanGate, async (req, res) => {
  packageId(req);
  reply(res, await rpc('tandai_catatan_konteks_dibaca', res.locals.identity.token, { p_catatan_id: noteId(req) }));
});

export default router;
