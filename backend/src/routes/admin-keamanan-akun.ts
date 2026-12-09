import { Router, type RequestHandler } from 'express';
import { requireAuth } from '../middleware/auth';
import { ApiError, supabaseRequest } from '../services/supabase';

/**
 * R28 Admin "Keamanan Akun" and "Riwayat Backup", read-only: MFA, locked status, sign-in sessions and backups.
 * The RPC checks that the caller is an active Admin and never returns email, auth or session ids or IP addresses. Failed sign-ins are not stored by Supabase Auth: null.
 */
const router = Router();

const securityGate: RequestHandler = (_req, _res, next) => {
  if (process.env.ADMIN_SECURITY_READ_RPC !== 'true') throw new ApiError(503, 'Keamanan akun server belum diaktifkan');
  next();
};

router.get('/admin/keamanan-akun', securityGate, requireAuth, async (_req, res) => {
  const { identity } = res.locals;
  if (!identity.roles.some((role: { nama: string }) => role.nama === 'admin')) throw new ApiError(403, 'Hanya Admin boleh melihat keamanan akun');
  const data = await supabaseRequest('/rest/v1/rpc/admin_baca_keamanan_akun', identity.token, { method: 'POST', body: '{}' });
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ data });
});

export default router;
