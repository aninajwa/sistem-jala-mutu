import { Router, type RequestHandler } from 'express';
import { requireAuth } from '../middleware/auth';
import { ApiError, supabaseRequest } from '../services/supabase';

/**
 * R28 Admin "Data Master", read-only: Balai, jenis survei, alat survei and personel from the server.
 * The RPC checks that the caller is an active Admin and never returns NIK, NPWP or contact data.
 */
const router = Router();

const masterGate: RequestHandler = (_req, _res, next) => {
  if (process.env.ADMIN_MASTER_READ_RPC !== 'true') throw new ApiError(503, 'Data Master server belum diaktifkan');
  next();
};

router.get('/admin/data-master', masterGate, requireAuth, async (_req, res) => {
  const { identity } = res.locals;
  if (!identity.roles.some((role: { nama: string }) => role.nama === 'admin')) throw new ApiError(403, 'Hanya Admin boleh melihat Data Master');
  const data = await supabaseRequest('/rest/v1/rpc/admin_baca_data_master', identity.token, { method: 'POST', body: '{}' });
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ data });
});

export default router;
