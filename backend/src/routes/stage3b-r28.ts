import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { denyAdminWorkflowWrites } from '../middleware/workflow-write';
import { paketIdSchema } from '../schemas/paket';
import { ApiError, supabaseRequest } from '../services/supabase';

/**
 * R28 Tahap 3B "Verifikasi dan Validasi Berkala": the package survey schedule and one row per 14-day period
 * (R28 cycle + source-form answers). simpan_verval_r28 checks who may change which field, the submission,
 * the Balai decision and the BA, and keeps the legacy siklus_verval row of the period in step.
 */
const router = Router();
router.use(denyAdminWorkflowWrites);

const r28VervalEnabled = () => process.env.STAGE3B_R28_VERVAL_RPC === 'true';
const r28VervalGate: RequestHandler = (_req, _res, next) => {
  if (!r28VervalEnabled()) throw new ApiError(503, 'Verval berkala R28 belum diaktifkan');
  next();
};
const hasRole = (res: Parameters<RequestHandler>[1], ...names: string[]) =>
  res.locals.identity.roles.some((r: { nama: string }) => names.includes(r.nama));
const providerOnly: RequestHandler = (_req, res, next) => {
  if (!hasRole(res, 'penyedia_jasa')) throw new ApiError(403, 'Hanya Penyedia Jasa boleh mengubah jadwal survei');
  next();
};
const providerOrPic: RequestHandler = (_req, res, next) => {
  if (!hasRole(res, 'penyedia_jasa', 'pic_balai')) throw new ApiError(403, 'Hanya Penyedia Jasa atau PIC Balai boleh mengisi verval');
  next();
};

function params(req: Parameters<RequestHandler>[0]) {
  const id = paketIdSchema.safeParse(req.params.id);
  if (!id.success) throw new ApiError(400, 'ID paket tidak valid');
  if (req.params.periode === undefined) return { packageId: id.data, periode: null };
  const periode = z.coerce.number().int().min(1).max(500).safeParse(req.params.periode);
  if (!periode.success) throw new ApiError(400, 'Periode tidak valid');
  return { packageId: id.data, periode: periode.data };
}

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const scheduleSchema = z.object({ expected_version: z.number().int().min(0).max(2147483646), mulai: date, selesai: date }).strict();
// Field names and values are checked again in simpan_verval_r28 (R28 VervalCycle fields, "<survey>:<phase>" answers).
const periodSchema = z.object({
  expected_version: z.number().int().min(0).max(2147483646),
  siklus: z.record(z.string().max(50), z.unknown()).refine(v => Object.keys(v).length <= 40, 'Isian terlalu banyak'),
  jawaban: z.record(z.string().max(80), z.record(z.string().max(200), z.string().max(5000))).refine(v => Object.keys(v).length <= 60, 'Jawaban terlalu banyak'),
}).strict();

const rpc = (name: string, token: string, body: Record<string, unknown>) =>
  supabaseRequest(`/rest/v1/rpc/${name}`, token, { method: 'POST', body: JSON.stringify(body) });

type Answers = Record<string, Record<string, string>>;
type Links = { tautan?: { lingkup: string; data: { values?: Record<string, unknown> } }[] };
const LENDUTAN = 'Lendutan:internal';

/**
 * The R28 screen keeps the Lendutan V&V Internal answers with the package links (it has no source form), but
 * simpan_verval_r28 expects them among the period answers. On submission, add what the Penyedia saved there.
 */
async function withLendutanInternal(packageId: number, periode: number | null, siklus: Record<string, unknown>, jawaban: Answers, token: string): Promise<Answers> {
  const types = siklus.selectedTypes;
  if (siklus.periodCompleted !== true || !Array.isArray(types) || !types.includes('Lendutan') || process.env.LAMPIRAN_R28_RPC !== 'true') return jawaban;
  const lingkup = `${packageId}${periode === 1 ? '' : `::period-${periode}`}:lendutan-period:internal`;
  const links = await rpc('baca_lampiran_r28', token, { p_paket_id: packageId }) as Links;
  const values = Object.entries(links.tautan?.find(t => t.lingkup === lingkup)?.data.values ?? {})
    .filter((entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1].trim() !== '');
  return values.length ? { ...jawaban, [LENDUTAN]: Object.fromEntries(values) } : jawaban;
}

router.get('/paket/:id/tahap3b-r28', r28VervalGate, async (req, res) => {
  const { packageId } = params(req);
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ data: await rpc('baca_verval_r28', res.locals.identity.token, { p_paket_id: packageId }) });
});

router.put('/paket/:id/tahap3b-r28/jadwal', r28VervalGate, providerOnly, async (req, res) => {
  const { packageId } = params(req);
  const parsed = scheduleSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Jadwal survei tidak valid', details: parsed.error.flatten() }); return; }
  const data = await rpc('simpan_jadwal_verval_r28', res.locals.identity.token, {
    p_paket_id: packageId, p_expected_version: parsed.data.expected_version, p_mulai: parsed.data.mulai, p_selesai: parsed.data.selesai,
  });
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ data });
});

router.put('/paket/:id/tahap3b-r28/periode/:periode', r28VervalGate, providerOrPic, async (req, res) => {
  const { packageId, periode } = params(req);
  const parsed = periodSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Data periode tidak valid', details: parsed.error.flatten() }); return; }
  const { token } = res.locals.identity;
  const jawaban = hasRole(res, 'penyedia_jasa')
    ? await withLendutanInternal(packageId, periode, parsed.data.siklus, parsed.data.jawaban, token) : parsed.data.jawaban;
  const data = await rpc('simpan_verval_r28', token, {
    p_paket_id: packageId, p_periode: periode, p_expected_version: parsed.data.expected_version,
    p_siklus: parsed.data.siklus, p_jawaban: jawaban,
  });
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ data });
});

export default router;
