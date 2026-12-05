import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth';
import { ApiError, supabaseRequest } from '../services/supabase';

/**
 * R28 notification state on the server: per-user read status, and the one notification settings record
 * that every signed-in user reads and only Admin writes (with the revision it read; stale is a 409).
 */
const router = Router();

const notifGate: RequestHandler = (_req, _res, next) => {
  if (process.env.NOTIFIKASI_R28_RPC !== 'true') throw new ApiError(503, 'Notifikasi server belum diaktifkan');
  next();
};
const noStore: RequestHandler = (_req, res, next) => { res.setHeader('Cache-Control', 'private, no-store'); next(); };
const rpc = <T>(name: string, token: string, body: Record<string, unknown> = {}) =>
  supabaseRequest<T>(`/rest/v1/rpc/${name}`, token, { method: 'POST', body: JSON.stringify(body) });

router.get('/notifikasi/dibaca', notifGate, requireAuth, noStore, async (_req, res) => {
  res.json({ data: await rpc('baca_notifikasi_dibaca_r28', res.locals.identity.token) });
});

const readSchema = z.object({ kunci: z.array(z.string().min(1).max(300).regex(/^[^\x00-\x1f\x7f]+$/)).min(1).max(500) }).strict();
router.post('/notifikasi/dibaca', notifGate, requireAuth, noStore, async (req, res) => {
  const body = readSchema.safeParse(req.body);
  if (!body.success) throw new ApiError(400, 'Daftar notifikasi tidak valid');
  const ditandai = await rpc<number>('tandai_notifikasi_dibaca_r28', res.locals.identity.token, { p_kunci: body.data.kunci });
  res.json({ data: { ditandai } });
});

router.get('/notifikasi/pengaturan', notifGate, requireAuth, noStore, async (_req, res) => {
  res.json({ data: await rpc('baca_pengaturan_notifikasi_r28', res.locals.identity.token) });
});

const settingsSchema = z.object({ data: z.record(z.string(), z.unknown()), revisi: z.number().int().positive().nullable() }).strict();
router.put('/notifikasi/pengaturan', notifGate, requireAuth, noStore, async (req, res) => {
  const { identity } = res.locals;
  if (!identity.roles.some((role: { nama: string }) => role.nama === 'admin')) throw new ApiError(403, 'Hanya Admin boleh mengubah pengaturan notifikasi');
  const body = settingsSchema.safeParse(req.body);
  if (!body.success) throw new ApiError(400, 'Pengaturan notifikasi tidak valid');
  if (JSON.stringify(body.data.data).length > 150000) throw new ApiError(400, 'Pengaturan notifikasi terlalu besar');
  const revisi = await rpc<number>('simpan_pengaturan_notifikasi_r28', identity.token, { p_data: body.data.data, p_revisi: body.data.revisi });
  res.json({ data: { revisi } });
});

export default router;
