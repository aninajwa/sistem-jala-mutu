import { Router, type Request, type RequestHandler, type Response } from 'express';
import multer from 'multer';
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { denyAdminWorkflowWrites } from '../middleware/workflow-write';
import { paketIdSchema } from '../schemas/paket';
import { readPdfBytes } from '../services/pdf-storage';
import { ApiError, supabaseFetch, supabaseRequest } from '../services/supabase';

/**
 * R28 attachments (Tahap 1-6, BA, corrections) in the private Storage bucket lampiran-r28, plus the R28 "links"
 * record (categories and status per scope). The RPCs decide who reads (package readers), who writes (package
 * members except Admin) and that only the uploader replaces or deletes a file. Files: PDF, JPG, PNG up to 10 MB.
 */
const router = Router();
router.use(denyAdminWorkflowWrites);

const BUCKET = 'lampiran-r28';
const MAX = 10 * 1024 * 1024;
const lampiranGate: RequestHandler = (_req, _res, next) => {
  if (process.env.LAMPIRAN_R28_RPC !== 'true') throw new ApiError(503, 'Lampiran server belum diaktifkan');
  next();
};

/** Replaced and deleted files stay in Storage; package readers may open them as history (r28-10). */
const riwayatGate: RequestHandler = (_req, _res, next) => {
  if (process.env.RIWAYAT_LAMPIRAN_R28_RPC !== 'true') throw new ApiError(503, 'Riwayat lampiran belum diaktifkan');
  next();
};

/** Accepted types, checked on the declared type, the extension and the first bytes. */
const TYPES: Record<string, { ext: string; names: RegExp; magic: (b: Buffer) => boolean }> = {
  'application/pdf': { ext: 'pdf', names: /\.pdf$/i, magic: b => b.subarray(0, 5).toString('ascii') === '%PDF-' },
  'image/jpeg': { ext: 'jpg', names: /\.jpe?g$/i, magic: b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'image/png': { ext: 'png', names: /\.png$/i, magic: b => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
};
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX, files: 1, fields: 1, parts: 2, fieldSize: 400 }, fileFilter(_req, file, callback) {
  const type = TYPES[file.mimetype];
  if (!type || !type.names.test(file.originalname)) { callback(new ApiError(400, 'File harus PDF, JPG atau PNG')); return; }
  callback(null, true);
} }).single('file');

function packageId(req: Request) {
  const id = paketIdSchema.safeParse(req.params.id);
  if (!id.success) throw new ApiError(400, 'ID paket tidak valid');
  return id.data;
}
/** Every R28 attachment key and links scope starts with "<paket_id>:". */
function scopedText(value: unknown, id: number, label: string) {
  if (typeof value !== 'string' || value.length < 3 || value.length > 300 || !value.startsWith(`${id}:`) || /[\x00-\x1f\x7f]/.test(value)) {
    throw new ApiError(400, `${label} tidak valid`);
  }
  return value;
}
const rpc = <T>(name: string, token: string, body: Record<string, unknown>) =>
  supabaseRequest<T>(`/rest/v1/rpc/${name}`, token, { method: 'POST', body: JSON.stringify(body) });
/** For RPCs returning void: PostgREST answers 204 without a body. */
const rpcVoid = async (name: string, token: string, body: Record<string, unknown>) => {
  const response = await supabaseFetch(`/rest/v1/rpc/${name}`, token, { method: 'POST', body: JSON.stringify(body) });
  await response.arrayBuffer();
};
interface StoredFile { bucket_id: string; object_path: string; nama_file: string; mime: string; ukuran: number; sha256: string }
/** Sends a registered file after its size and SHA-256 are checked. */
async function sendFile(res: Response, id: number, file: StoredFile | undefined) {
  if (!file || file.bucket_id !== BUCKET || !file.object_path.startsWith(`${id}/`)) throw new ApiError(404, 'Lampiran tidak ditemukan');
  const bytes = await readPdfBytes({ bucket_id: file.bucket_id, object_path: file.object_path, nama_file: file.nama_file, ukuran_byte: file.ukuran, hash_file: file.sha256 }, res.locals.identity.token);
  res.setHeader('Content-Type', file.mime);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(file.nama_file)}`);
  res.send(bytes);
}
const noStore: RequestHandler = (_req, res, next) => { res.setHeader('Cache-Control', 'private, no-store'); next(); };

router.get('/paket/:id/lampiran', lampiranGate, noStore, async (req, res) => {
  res.json({ data: await rpc('baca_lampiran_r28', res.locals.identity.token, { p_paket_id: packageId(req) }) });
});

router.post('/paket/:id/lampiran', lampiranGate, noStore, upload, async (req, res) => {
  const id = packageId(req);
  const kunci = scopedText(req.body?.kunci, id, 'Kunci lampiran');
  const file = req.file;
  if (!file || !file.size) throw new ApiError(400, 'Pilih satu file');
  const type = TYPES[file.mimetype];
  if (!type.magic(file.buffer)) throw new ApiError(400, 'Isi file tidak sesuai jenisnya');
  const namaFile = file.originalname.replace(/[\x00-\x1f\x7f/\\]/g, '_');
  if (namaFile.length > 255) throw new ApiError(400, 'Nama file terlalu panjang');
  const { token } = res.locals.identity;
  const objectPath = `${id}/${randomUUID()}.${type.ext}`;
  const stored = await supabaseFetch(`/storage/v1/object/${BUCKET}/${objectPath}`, token,
    { method: 'POST', headers: { 'Content-Type': file.mimetype, 'x-upsert': 'false' }, body: new Uint8Array(file.buffer) }, 60000);
  await stored.arrayBuffer();
  try {
    const data = await rpc('daftar_lampiran_r28', token, {
      p_paket_id: id, p_kunci: kunci, p_object_path: objectPath, p_nama_file: namaFile, p_mime: file.mimetype,
      p_ukuran: file.size, p_sha256: createHash('sha256').update(file.buffer).digest('hex'),
    });
    res.status(201).json({ data });
  } catch (error) {
    // Only a definite rejection is cleaned up; after a timeout the registration may have committed.
    if (error instanceof ApiError && [400, 403, 404, 409].includes(error.status)) {
      try { const removed = await supabaseFetch(`/storage/v1/object/${BUCKET}`, token, { method: 'DELETE', body: JSON.stringify({ prefixes: [objectPath] }) }); await removed.arrayBuffer(); }
      catch { req.log.warn('Pembersihan file lampiran gagal; perlu cek Storage'); }
    }
    throw error;
  }
});

router.get('/paket/:id/lampiran/berkas', lampiranGate, noStore, async (req, res) => {
  const id = packageId(req);
  const kunci = scopedText(req.query.kunci, id, 'Kunci lampiran');
  const [file] = await rpc<StoredFile[]>('berkas_lampiran_r28', res.locals.identity.token, { p_paket_id: id, p_kunci: kunci });
  await sendFile(res, id, file);
});

router.get('/paket/:id/lampiran/riwayat', lampiranGate, riwayatGate, noStore, async (req, res) => {
  const id = packageId(req);
  const kunci = req.query.kunci === undefined ? null : scopedText(req.query.kunci, id, 'Kunci lampiran');
  res.json({ data: await rpc('riwayat_lampiran_r28', res.locals.identity.token, { p_paket_id: id, p_kunci: kunci }) });
});

router.get('/paket/:id/lampiran/riwayat/:lampiranId/berkas', lampiranGate, riwayatGate, noStore, async (req, res) => {
  const id = packageId(req);
  const lampiranId = z.string().regex(/^[1-9]\d{0,14}$/).safeParse(req.params.lampiranId);
  if (!lampiranId.success) throw new ApiError(400, 'ID lampiran tidak valid');
  const [file] = await rpc<StoredFile[]>('berkas_riwayat_lampiran_r28', res.locals.identity.token, { p_paket_id: id, p_lampiran_id: Number(lampiranId.data) });
  await sendFile(res, id, file);
});

router.delete('/paket/:id/lampiran', lampiranGate, noStore, async (req, res) => {
  const id = packageId(req);
  const kunci = scopedText(req.query.kunci, id, 'Kunci lampiran');
  await rpcVoid('hapus_lampiran_r28', res.locals.identity.token, { p_paket_id: id, p_kunci: kunci });
  res.json({ data: { kunci } });
});

/** versi (optional, 0 = new): the links version that was read. Without it the last write wins, as the R28 screens do now. */
const linksSchema = z.object({ lingkup: z.string(), data: z.record(z.string(), z.unknown()), versi: z.number().int().min(0).optional() }).strict();
router.put('/paket/:id/lampiran-tautan', lampiranGate, noStore, async (req, res) => {
  const id = packageId(req);
  const body = linksSchema.safeParse(req.body);
  if (!body.success) throw new ApiError(400, 'Tautan lampiran tidak valid');
  if (JSON.stringify(body.data.data).length > 90000) throw new ApiError(400, 'Tautan lampiran terlalu besar');
  const args = { p_paket_id: id, p_lingkup: scopedText(body.data.lingkup, id, 'Lingkup tautan'), p_data: body.data.data };
  if (body.data.versi !== undefined) {
    if (process.env.BUKTI_BA_R28_RPC !== 'true') throw new ApiError(503, 'Versi tautan lampiran belum diaktifkan');
    const versi = await rpc<number>('simpan_tautan_lampiran_r28', res.locals.identity.token, { ...args, p_versi: body.data.versi });
    res.json({ data: { lingkup: body.data.lingkup, versi } });
    return;
  }
  await rpcVoid('simpan_tautan_lampiran_r28', res.locals.identity.token, args);
  res.json({ data: { lingkup: body.data.lingkup } });
});

export default router;
