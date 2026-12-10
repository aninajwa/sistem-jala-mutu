import { Router, type RequestHandler } from 'express';
import { createWorkObjectSchema, updateWorkObjectSchema, workObjectReadSchema, workObjectReceiptSchema, workObjectsEnabled } from '../schemas/p1-work-objects';
import { ruasJalanCreateSchema } from '../schemas/ruas-jalan';
import { packageRoadAssignmentSchema } from '../schemas/package-road-assignment';
import { paketIdSchema } from '../schemas/paket';
import { readDeclaredSurveyScopes } from '../services/package-declared-survey-scope';
import { ApiError, supabaseRequest } from '../services/supabase';

const router = Router();
export const packageRoadAssignmentEnabled = (config = {
  enabled: process.env.PACKAGE_ROAD_ASSIGNMENT_ENABLED,
  approved: process.env.PACKAGE_ROAD_ASSIGNMENT_APPROVED,
  installed: process.env.PACKAGE_ROAD_ASSIGNMENT_AUTHORIZATION_INSTALLED,
}) => config.enabled === 'true' && config.approved === 'true' && config.installed === 'true';

function requirePackageRoadAssignmentEnabled() {
  if (!packageRoadAssignmentEnabled()) {
    throw new ApiError(503, 'Penetapan ruas paket belum diaktifkan; SQL candidate, otorisasi database, dan persetujuan instalasi diperlukan.');
  }
}

function requireScopedPic(identity: Express.Locals['identity'], packageId: number, balaiId: number) {
  const picRoleIds = new Set(identity.roles.filter(role => role.nama === 'pic_balai').map(role => role.peran_id));
  if (!identity.assignments.some(assignment =>
    picRoleIds.has(assignment.peran_id) &&
    assignment.scope_balai_id === balaiId &&
    (assignment.scope_paket_id === null || assignment.scope_paket_id === packageId),
  )) {
    throw new ApiError(403, 'PIC Balai tidak ditugaskan pada Balai dan paket ini');
  }
}

function balaiId(value: unknown) {
  const result = paketIdSchema.safeParse(value);
  if (!result.success) throw new ApiError(400, 'ID Balai tidak valid');
  return result.data;
}

function mayManageBalai(identity: Express.Locals['identity'], id: number) {
  if (identity.roles.some(role => role.nama === 'admin')) return true;
  const picRoleIds = new Set(identity.roles.filter(role => role.nama === 'pic_balai').map(role => role.peran_id));
  return identity.assignments.some(assignment =>
    picRoleIds.has(assignment.peran_id) && assignment.scope_balai_id === id,
  );
}

async function visiblePackageBalai(packageId: number, token: string) {
  const rows = await supabaseRequest<Array<{ paket_id: number; balai_id: number }>>(
    `/rest/v1/paket_kontrak?select=paket_id,balai_id&paket_id=eq.${packageId}&limit=1`,
    token,
  );
  if (!rows[0]) throw new ApiError(404, 'Paket tidak ditemukan atau tidak boleh diakses');
  return rows[0].balai_id;
}

router.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'private, no-store');
  next();
});

router.get('/paket/:id/ruas-jalan', async (req, res) => {
  const parsedId = paketIdSchema.safeParse(req.params.id);
  if (!parsedId.success) throw new ApiError(400, 'ID paket tidak valid');
  await visiblePackageBalai(parsedId.data, res.locals.identity.token);
  const data = await supabaseRequest(
    '/rest/v1/rpc/baca_ruas_paket',
    res.locals.identity.token,
    { method: 'POST', body: JSON.stringify({ p_paket_id: parsedId.data }) },
  );
  res.json({ data });
});

router.get('/paket/:id/lokasi-pekerjaan', async (req, res) => {
  const parsedId = paketIdSchema.safeParse(req.params.id);
  if (!parsedId.success) throw new ApiError(400, 'ID paket tidak valid');
  const token = res.locals.identity.token;
  await visiblePackageBalai(parsedId.data, token);
  const data = await supabaseRequest<unknown>('/rest/v1/rpc/baca_lokasi_paket_p1', token, {
    method: 'POST', body: JSON.stringify({ p_paket_id: parsedId.data }),
  });
  if (!Array.isArray(data)) throw new ApiError(502, 'Respons lokasi pekerjaan tidak sesuai');
  res.json({ data });
});

// Internal context registry; no external asset code or source API is inferred.
router.get('/paket/:id/objek-pekerjaan', async (req, res) => {
  const parsedId = paketIdSchema.safeParse(req.params.id);
  if (!parsedId.success) throw new ApiError(400, 'ID paket tidak valid.');
  const packageId = parsedId.data;
  const token = res.locals.identity.token;
  await visiblePackageBalai(packageId, token);
  res.setHeader('Cache-Control', 'private, no-store');
  if (!workObjectsEnabled()) { res.json({ enabled: false, data: null }); return; }
  const raw = await supabaseRequest<unknown>('/rest/v1/rpc/p1_read_work_objects', token, {
    method: 'POST', body: JSON.stringify({ p_paket_id: packageId }),
  });
  const parsed = workObjectReadSchema.safeParse(raw);
  if (!parsed.success || parsed.data.paket_id !== packageId) throw new ApiError(502, 'Respons objek pekerjaan tidak sesuai.');
  res.json({ enabled: true, data: parsed.data });
});

const saveWorkObject: RequestHandler = async (req, res) => {
  if (!workObjectsEnabled()) throw new ApiError(503, 'Pengelolaan objek pekerjaan belum diaktifkan.');
  const packageId = paketIdSchema.safeParse(req.params.id);
  const objectId = req.params.objekId === undefined ? null : paketIdSchema.safeParse(req.params.objekId);
  if (!packageId.success || (objectId !== null && !objectId.success)) throw new ApiError(400, 'ID paket atau objek tidak valid.');
  const id = objectId?.data ?? null;
  const { identity } = res.locals;
  if (identity.roles.some(role => role.nama === 'admin') || !identity.roles.some(role => role.nama === 'pic_balai')) throw new ApiError(403, 'Hanya PIC Balai boleh menetapkan objek pekerjaan.');
  const balai = await visiblePackageBalai(packageId.data, identity.token);
  requireScopedPic(identity, packageId.data, balai);
  const parsed = (id === null ? createWorkObjectSchema : updateWorkObjectSchema).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Data objek pekerjaan tidak valid.', details: parsed.error.flatten() }); return; }
  const d = parsed.data;
  const [scope] = await readDeclaredSurveyScopes([packageId.data], identity.token);
  if (scope.version !== d.expected_scope_version) throw new ApiError(409, 'Lingkup kontrak berubah. Muat ulang.');
  const raw = await supabaseRequest<unknown>('/rest/v1/rpc/p1_save_work_object', identity.token, {
    method: 'POST', body: JSON.stringify({ p_paket_id: packageId.data, p_id: id,
      p_expected_version: 'expected_version' in d ? d.expected_version : null,
      p_scope_version: d.expected_scope_version, p_lokasi_id: d.lokasi_id, p_data: d.data }),
  });
  const receipt = workObjectReceiptSchema.safeParse(raw);
  if (!receipt.success || receipt.data.lokasi_id !== d.lokasi_id || receipt.data.scope_version !== d.expected_scope_version ||
      (id !== null && receipt.data.objek_id !== id) || receipt.data.versi !== ('expected_version' in d ? Number(d.expected_version) + 1 : 1)) {
    throw new ApiError(502, 'Penyimpanan objek belum dapat dikonfirmasi. Muat ulang sebelum mengulang.');
  }
  res.status(id === null ? 201 : 200).json({ data: receipt.data });
};
router.post('/paket/:id/objek-pekerjaan', saveWorkObject);
router.patch('/paket/:id/objek-pekerjaan/:objekId', saveWorkObject);

router.get('/paket/:id/ruas-jalan/assignment', async (req, res) => {
  requirePackageRoadAssignmentEnabled();
  const parsedId = paketIdSchema.safeParse(req.params.id);
  if (!parsedId.success) throw new ApiError(400, 'ID paket tidak valid');
  const { identity } = res.locals;
  if (!identity.roles.some(role => role.nama === 'pic_balai')) {
    throw new ApiError(403, 'Hanya PIC Balai boleh mengelola keanggotaan ruas paket');
  }
  const balai = await visiblePackageBalai(parsedId.data, identity.token);
  requireScopedPic(identity, parsedId.data, balai);
  const data = await supabaseRequest<Record<string, unknown>>(
    '/rest/v1/rpc/daftar_opsi_ruas_paket',
    identity.token,
    { method: 'POST', body: JSON.stringify({ p_paket_id: parsedId.data }) },
  );
  // An old RPC is not safe for new location writes. Fail closed until the P1
  // versioned SQL is installed and its read shape is available.
  if (!data || !Object.prototype.hasOwnProperty.call(data, 'scope_version')) {
    throw new ApiError(503, 'Kontrak penetapan ruas P1 belum tersedia');
  }
  const [scope] = await readDeclaredSurveyScopes([parsedId.data], identity.token);
  if (scope.version !== data.scope_version) throw new ApiError(409, 'Lingkup kontrak berubah. Muat ulang.');
  const allowed = new Set(scope.surveys.filter(item => item.aktif === true).map(item => item.jenis_survei_id));
  if (!Array.isArray(data.survei)) throw new ApiError(502, 'Respons opsi survei tidak sesuai');
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ data: { ...data, survei: data.survei.filter(item => allowed.has(item?.jenis_survei_id)) } });
});

router.post('/paket/:id/ruas-jalan/assignment', async (req, res) => {
  requirePackageRoadAssignmentEnabled();
  const parsedId = paketIdSchema.safeParse(req.params.id);
  if (!parsedId.success) throw new ApiError(400, 'ID paket tidak valid');
  const { identity } = res.locals;
  if (!identity.roles.some(role => role.nama === 'pic_balai')) {
    throw new ApiError(403, 'Hanya PIC Balai boleh menetapkan ruas paket');
  }
  const balai = await visiblePackageBalai(parsedId.data, identity.token);
  requireScopedPic(identity, parsedId.data, balai);
  const parsed = packageRoadAssignmentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Lingkup ruas paket tidak valid', details: parsed.error.flatten() });
    return;
  }
  const [scope] = await readDeclaredSurveyScopes([parsedId.data], identity.token);
  if (scope.version === null) throw new ApiError(409, 'Lingkup kontrak belum ditetapkan');
  if (parsed.data.expected_scope_version !== undefined && parsed.data.expected_scope_version !== scope.version) {
    throw new ApiError(409, 'Lingkup kontrak berubah. Muat ulang.');
  }
  if (!scope.surveys.some(item => item.jenis_survei_id === parsed.data.jenis_survei_id && item.aktif === true)) {
    throw new ApiError(400, 'Jenis survei di luar lingkup kontrak atau tidak aktif');
  }
  const data = await supabaseRequest(
    '/rest/v1/rpc/tambah_lokasi_ruas_paket_berversi',
    identity.token,
    {
      method: 'POST',
      body: JSON.stringify({
        p_paket_id: parsedId.data,
        p_ruas_id: parsed.data.ruas_id,
        p_jenis_survei_id: parsed.data.jenis_survei_id,
        p_semester: parsed.data.semester,
        p_expected_scope_version: scope.version,
      }),
    },
  );
  res.setHeader('Cache-Control', 'private, no-store');
  res.status(201).json({ data });
});

router.post('/balai/:balaiId/ruas-jalan', async (req, res) => {
  const id = balaiId(req.params.balaiId);
  const { identity } = res.locals;
  if (!mayManageBalai(identity, id)) {
    throw new ApiError(403, 'Hanya admin atau PIC Balai dengan scope Balai yang sesuai boleh mendaftarkan ruas');
  }

  const parsed = ruasJalanCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Data ruas tidak valid', details: parsed.error.flatten() });
    return;
  }

  const data = await supabaseRequest(
    '/rest/v1/rpc/buat_ruas_jalan',
    identity.token,
    {
      method: 'POST',
      body: JSON.stringify({
        p_balai_id: id,
        p_nomor_ruas: parsed.data.nomor_ruas,
        p_nama_ruas: parsed.data.nama_ruas,
      }),
    },
  );
  res.status(201).json({ data });
});

export default router;
