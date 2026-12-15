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

router.get('/admin/data-master/infrastructure', masterGate, requireAuth, async (req, res) => {
  const { identity } = res.locals;
  if (!identity.roles.some(role => role.nama === 'admin')) throw new ApiError(403, 'Hanya Admin boleh melihat Data Master');
  const kind = req.query.kind;
  const page = Number(req.query.page ?? 1);
  const q = req.query.q ?? '';
  if (typeof kind !== 'string' || !['ruas','jembatan','lereng','titik'].includes(kind) ||
      !Number.isSafeInteger(page) || page < 1 || page > 100000 || typeof q !== 'string' || q.length > 100)
    throw new ApiError(400, 'Filter referensi tidak valid');
  const data = await supabaseRequest('/rest/v1/rpc/p1_admin_infrastructure_catalog', identity.token, {
    method: 'POST', body: JSON.stringify({p_kind:kind,p_page:page,p_query:q}),
  });
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ data });
});
export default router;
