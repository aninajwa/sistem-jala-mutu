import { Router, type RequestHandler } from 'express';
import { requireAuth } from '../middleware/auth';
import { ApiError, supabaseRequest } from '../services/supabase';
import { manualMasterCreateSchema, manualMasterUpdateSchema } from '../schemas/p1-master-manual';
const router = Router();
const manualGate: RequestHandler = (_req, res, next) => {
  if (process.env.P1_MASTER_MANUAL_ENABLED !== 'true' || process.env.ADMIN_MASTER_READ_RPC !== 'true') throw new ApiError(503, 'Pengelolaan manual Data Master belum diaktifkan');
  if (!res.locals.identity.roles.some(role => role.nama === 'admin')) throw new ApiError(403, 'Hanya Admin boleh mengelola Data Master');
  res.setHeader('Cache-Control', 'private, no-store'); next();
};
router.get('/admin/data-master/manual', requireAuth, manualGate, async (_req, res) => {
  const data = await supabaseRequest('/rest/v1/rpc/p1_admin_manual_master_read', res.locals.identity.token, { method: 'POST', body: '{}' });
  res.json({ data });
});
router.post('/admin/data-master/manual', requireAuth, manualGate, async (req, res) => {
  const parsed = manualMasterCreateSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Data master manual tidak valid', details: parsed.error.flatten() }); return; }
  const {kind, data} = parsed.data;
  const result = await supabaseRequest('/rest/v1/rpc/p1_admin_manual_master_save', res.locals.identity.token, {method:'POST',body:JSON.stringify({p_kind:kind,p_id:null,p_expected_version:null,p_data:data})});
  res.status(201).json({ data: result });
});
router.patch('/admin/data-master/manual', requireAuth, manualGate, async (req, res) => {
  const parsed = manualMasterUpdateSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Perubahan master manual tidak valid', details: parsed.error.flatten() }); return; }
  const {kind, id, expected_version, data} = parsed.data;
  const result = await supabaseRequest('/rest/v1/rpc/p1_admin_manual_master_save', res.locals.identity.token, {method:'POST',body:JSON.stringify({p_kind:kind,p_id:id,p_expected_version:expected_version,p_data:data})});
  res.json({ data: result });
});
export default router;
