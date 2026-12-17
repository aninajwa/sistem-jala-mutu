import { Router, type RequestHandler } from 'express';
import { requireAuth } from '../middleware/auth';
import { ApiError, supabaseRequest } from '../services/supabase';

/** R28 due dates (3B periods, corrections, calibration) of the packages the user may see; the nightly job uses the same source. */
const router = Router();

const jatuhTempoGate: RequestHandler = (_req, _res, next) => {
  if (process.env.JATUH_TEMPO_R28_RPC !== 'true') throw new ApiError(503, 'Pengingat jatuh tempo server belum diaktifkan');
  next();
};
router.get('/jatuh-tempo', jatuhTempoGate, requireAuth, async (_req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ data: await supabaseRequest('/rest/v1/rpc/baca_jatuh_tempo_r28', res.locals.identity.token, { method: 'POST', body: '{}' }) });
});

export default router;
