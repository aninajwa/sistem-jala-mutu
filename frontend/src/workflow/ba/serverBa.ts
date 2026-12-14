/**
 * Logged-in users keep R28 Berita Acara records ({draft, versions}) on the server (/paket/:id/ba) instead of this
 * browser. documentRepository switches here once a transport is set. The server key is the browser key without
 * "jala-ba-source-v1:", so it starts with "<paket_id>:". A package is read once and kept in memory; writes show at
 * once and are sent in order per key (the newest record wins, sent with the version the server last returned).
 */
import type { AttachmentTransport } from '../repository/serverAttachments';

export const BA_SERVER_LOADED = 'jala-ba-server-loaded';
export const BA_SAVE_FAILED = 'jala-ba-save-failed';
const PREFIX = 'jala-ba-source-v1:';
export type BaRecord<V> = { draft: Record<string, string>; versions: V[] };
type Row = { kunci: string; data: BaRecord<unknown>; versi: number };
type Entry = { data: BaRecord<unknown>; versi: number | null; sending: boolean; dirty: boolean };

let session = 0;
let transport: Pick<AttachmentTransport, 'json'> | null = null;
const packages = new Map<string, Map<string, Entry>>();
const loading = new Map<string, Promise<void>>();

/** null = demo mode (BA stays in this browser). Clears everything read for the previous user. */
export function setServerBaTransport(next: Pick<AttachmentTransport, 'json'> | null) {
  session++;
  transport = next;
  packages.clear(); loading.clear();
}
export const serverBaOn = () => transport !== null;
export const serverBaPackageLoaded = (id: string) => packages.has(id);

const serverKey = (browserKey: string) => browserKey.startsWith(PREFIX) ? browserKey.slice(PREFIX.length) : null;
const packageOf = (kunci: string) => /^([1-9]\d{0,9}):/.exec(kunci)?.[1] ?? null;
function emit(event: string, detail: Record<string, string>) {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(event, { detail }));
}
function required() {
  if (!transport) throw new Error('Berita acara server tidak aktif.');
  return transport;
}

export function ensureServerBa(id: string): Promise<void> {
  if (packages.has(id)) return Promise.resolve();
  const pending = loading.get(id);
  if (pending) return pending;
  const currentSession = session;
  const load = required().json<{ data: Row[] }>(`/paket/${id}/ba`).then(({ data }) => {
    if (currentSession !== session || loading.get(id) !== load) return;
    if (!Array.isArray(data) || data.some(row => !row || typeof row.kunci !== 'string' || packageOf(row.kunci) !== id ||
      !Number.isSafeInteger(row.versi) || row.versi < 1 || !row.data?.draft || Array.isArray(row.data.draft) ||
      typeof row.data.draft !== 'object' || !Array.isArray(row.data.versions)) ||
      new Set(data.map(row => row.kunci)).size !== data.length) {
      throw new Error('Daftar berita acara paket belum dapat dibaca.');
    }
    packages.set(id, new Map(data.map(r => [r.kunci, { data: r.data, versi: r.versi, sending: false, dirty: false }])));
    emit(BA_SERVER_LOADED, { packageId: id });
  }).finally(() => { if (loading.get(id) === load) loading.delete(id); });
  loading.set(id, load);
  return load;
}

/** Browser-style keys of every BA read so far, for the document list. */
export function serverBaKeys(): string[] {
  return [...packages.values()].flatMap(p => [...p.keys()].map(k => PREFIX + k));
}

export function readServerBa<V>(browserKey: string): BaRecord<V> {
  const kunci = serverKey(browserKey);
  const id = kunci && packageOf(kunci);
  if (!kunci || !id) return { draft: {}, versions: [] };
  if (!packages.has(id)) void ensureServerBa(id).catch(() => undefined);
  const entry = packages.get(id)?.get(kunci);
  return entry ? structuredClone(entry.data) as BaRecord<V> : { draft: {}, versions: [] };
}

/** Shows the record at once and sends it. A failed save reads the package again and reports BA_SAVE_FAILED. */
export function writeServerBa<V>(browserKey: string, record: BaRecord<V>): void {
  const kunci = serverKey(browserKey);
  const id = kunci && packageOf(kunci);
  if (!kunci || !id) throw new Error('Berita acara ini tidak terkait paket dan belum tersambung ke server.');
  const cache = packages.get(id);
  if (!cache) throw new Error('Berita acara paket belum dimuat dari server. Tunggu sebentar lalu coba lagi.');
  const entry = cache.get(kunci) ?? { data: { draft: {}, versions: [] }, versi: null, sending: false, dirty: false };
  entry.data = structuredClone(record) as BaRecord<unknown>;
  cache.set(kunci, entry);
  if (entry.sending) { entry.dirty = true; return; }
  void send(id, kunci, entry);
}

async function send(id: string, kunci: string, entry: Entry): Promise<void> {
  const currentSession = session;
  const api = required();
  entry.sending = true;
  try {
    do {
      entry.dirty = false;
      const { data } = await api.json<{ data: { versi: number } }>(`/paket/${id}/ba`, {
        method: 'PUT', body: JSON.stringify({ kunci, data: entry.data, versi: entry.versi }),
      });
      if (currentSession !== session || packages.get(id)?.get(kunci) !== entry) return;
      entry.versi = data.versi;
    } while (entry.dirty);
  } catch (error) {
    if (currentSession !== session || packages.get(id)?.get(kunci) !== entry) return;
    packages.delete(id);
    emit(BA_SAVE_FAILED, { packageId: id, message: error instanceof Error ? error.message : 'Berita acara gagal disimpan ke server.' });
    void ensureServerBa(id).catch(() => undefined);
  } finally {
    entry.sending = false;
  }
}
