import { supabaseRequest } from './supabase';
import { stage1ConfirmationEnabled } from './stage1-confirmation-policy';

export type ReviewQueueRow = {
  paket_id: number;
  nama_paket: string;
  balai_id: number | null;
  tahap: 'Tahap 0' | 'Tahap 1' | 'Tahap 2';
  jenis: string;
  status: string;
  uji_coba_id?: number;
};

type PackageRow = { paket_id: number; nama_paket: string; balai_id: number | null };
type Request = <T>(path: string, token: string, init?: RequestInit) => Promise<T>;

const PAGE_SIZE = 50;
const MAX_PAGES = 20;
// Packages read at once. Each costs 3 RPCs; 8 at once (24 RPCs) pushed other reads on the same page past
// the database statement timeout (57014), so stay lower until baca_antrean_review is installed.
const CONCURRENCY = 4;

const rpc = <T>(request: Request, token: string, name: string, packageId: number) =>
  request<T>(`/rest/v1/rpc/${name}`, token, { method: 'POST', body: JSON.stringify({ p_paket_id: packageId }) });

async function listPackages(token: string, request: Request): Promise<PackageRow[]> {
  const rows: PackageRow[] = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const batch = await request<PackageRow[]>(
      `/rest/v1/paket_kontrak?select=paket_id,nama_paket,balai_id&order=paket_id.desc&limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}`,
      token,
    );
    if (!Array.isArray(batch)) break;
    rows.push(...batch);
    if (batch.length < PAGE_SIZE) break;
  }
  return rows;
}

async function packageRows(pkg: PackageRow, token: string, request: Request): Promise<ReviewQueueRow[]> {
  const base = { paket_id: pkg.paket_id, nama_paket: pkg.nama_paket, balai_id: pkg.balai_id ?? null };
  const [preparation, confirmation, trials] = await Promise.all([
    rpc<{ status?: string }>(request, token, 'baca_pengajuan_persiapan', pkg.paket_id),
    stage1ConfirmationEnabled()
      ? rpc<{ status?: string }>(request, token, 'baca_konfirmasi_kalibrasi_tahap1', pkg.paket_id)
      : Promise.resolve(null),
    rpc<Array<{ uji_coba_id: number; status: string }>>(request, token, 'ambil_senarai_uji_coba', pkg.paket_id),
  ]);
  const rows: ReviewQueueRow[] = [];
  if (preparation?.status) rows.push({ ...base, tahap: 'Tahap 0', jenis: 'Review persiapan', status: preparation.status });
  if (confirmation?.status) rows.push({ ...base, tahap: 'Tahap 1', jenis: 'Konfirmasi kalibrasi', status: confirmation.status });
  for (const trial of Array.isArray(trials) ? trials : []) {
    rows.push({ ...base, tahap: 'Tahap 2', jenis: `Uji coba #${trial.uji_coba_id}`, status: trial.status, uji_coba_id: trial.uji_coba_id });
  }
  return rows;
}

/** Gate for the one-call RPC (migration 20261201000000_antrean_review). Off until it is installed. */
export const reviewQueueRpcEnabled = () => process.env.REVIEW_QUEUE_RPC === 'true';

/**
 * Server submission states for every package the caller can read, using the caller's
 * token so database scope rules apply.
 * With the gate on, one RPC returns every row. Otherwise each package costs 3 RPCs; a package
 * whose reads fail is skipped and reported through `partial` rather than failing the whole queue.
 */
export async function buildReviewQueue(token: string, request: Request = supabaseRequest, useRpc = reviewQueueRpcEnabled()) {
  if (useRpc) {
    const rows = await request<ReviewQueueRow[]>('/rest/v1/rpc/baca_antrean_review', token, {
      method: 'POST', body: JSON.stringify({ p_sertakan_tahap1: stage1ConfirmationEnabled() }),
    });
    return { rows: Array.isArray(rows) ? rows : [], partial: false };
  }
  const packages = await listPackages(token, request);
  const rows: ReviewQueueRow[] = [];
  let partial = false;
  for (let i = 0; i < packages.length; i += CONCURRENCY) {
    const results = await Promise.allSettled(packages.slice(i, i + CONCURRENCY).map(pkg => packageRows(pkg, token, request)));
    for (const result of results) {
      if (result.status === 'fulfilled') rows.push(...result.value);
      else partial = true;
    }
  }
  return { rows, partial };
}

type Queue = Awaited<ReturnType<typeof buildReviewQueue>>;
/**
 * Every full page load of a PIC, Direktorat or Admin asks for the queue, and on the per-package path that is
 * 3 RPCs per package. Keep each caller's answer for QUEUE_CACHE_MS so reloads do not repeat the work.
 * A caller's own write clears it (forgetReviewQueue), so their decisions show at once; another user's
 * submission appears within QUEUE_CACHE_MS. Partial answers and failures are never kept.
 */
const QUEUE_CACHE_MS = 30_000;
const QUEUE_CACHE_MAX = 500;
const queueCache = new Map<string, { expiresAt: number; value: Promise<Queue> }>();

export function cachedReviewQueue(token: string, build: () => Promise<Queue> = () => buildReviewQueue(token), now = Date.now): Promise<Queue> {
  const hit = queueCache.get(token);
  if (hit && hit.expiresAt > now()) return hit.value;
  if (queueCache.size >= QUEUE_CACHE_MAX) queueCache.delete(queueCache.keys().next().value!);
  const value = build().then(queue => {
    if (queue.partial) queueCache.delete(token);
    return queue;
  }, error => { queueCache.delete(token); throw error; });
  queueCache.set(token, { expiresAt: now() + QUEUE_CACHE_MS, value });
  return value;
}

export function forgetReviewQueue(token: string) {
  queueCache.delete(token);
}
