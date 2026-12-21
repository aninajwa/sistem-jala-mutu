/**
 * Logged-in users keep R28 attachments on the server (/paket/:id/lampiran, Storage bucket lampiran-r28) instead of
 * this browser. attachmentRepository and evidenceLinks switch here once a transport is set. Every R28 attachment key
 * and links scope starts with "<paket_id>:", which tells which package to read. A package is read once, then kept
 * in memory; files are downloaded once per content hash.
 */
import type { AttachmentMetadata, LocalFile } from './attachmentRepository';
import type { EvidenceLink } from './evidenceLinks';

export type AttachmentTransport = {
  json<T>(path: string, init?: RequestInit): Promise<T>;
  blob(path: string): Promise<Blob>;
};
type ServerFile = { kunci: string; nama_file: string; mime: string; ukuran: number; sha256: string; diunggah_pada: string; milik_saya: boolean };
type ServerPackage = { lampiran: ServerFile[]; tautan: Array<{ lingkup: string; data: Record<string, EvidenceLink>; versi?: number }> };
type PackageCache = { ownedFiles:Set<string>; files: Record<string, AttachmentMetadata>; versions: Record<string, number | undefined>; links: Record<string, Record<string, EvidenceLink>> };

let transport: AttachmentTransport | null = null;
const packages = new Map<string, PackageCache>();
const loading = new Map<string, Promise<void>>();
const downloaded = new Map<string, LocalFile>();

/** null = demo mode (files stay in this browser). Clears everything read for the previous user. */
export function setServerAttachmentTransport(next: AttachmentTransport | null) {
  transport = next;
  packages.clear(); loading.clear(); downloaded.clear();
}
export const serverAttachmentsOn = () => transport !== null;
export const serverAttachmentIndexLoaded = (packageId: string) => packages.has(packageId);
/** Where attachments live, for R28's notes: "server" when logged in, else "perangkat ini". */
export const attachmentPlace = () => (transport ? 'server' : 'perangkat ini');

const packageOf = (key: string) => /^([1-9]\d{0,9}):/.exec(key)?.[1] ?? null;
const meta = (f: ServerFile): AttachmentMetadata => ({ name: f.nama_file, size: f.ukuran, mimeType: f.mime, updatedAt: f.diunggah_pada, digest: f.sha256 });
function notify(event: string, detail: Record<string, string>) {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(event, { detail }));
}
function changed(key: string) { notify('jala-attachment-changed', { key }); }
function required() {
  if (!transport) throw new Error('Lampiran server tidak aktif.');
  return transport;
}

export function ensureServerPackage(id: string, refresh = false): Promise<void> {
  const pending = loading.get(id);
  if (pending) return pending;
  if (!refresh && packages.has(id)) return Promise.resolve();
  const api = required();
  const load = api.json<{ data: ServerPackage }>(`/paket/${id}/lampiran`).then(({ data }) => {
    if (api !== transport || loading.get(id) !== load) throw new Error('Sesi lampiran berubah. Muat ulang paket.');
    if (!data || !Array.isArray(data.lampiran) || !Array.isArray(data.tautan)) throw new Error('Respons lampiran dari server tidak sesuai kontrak.');
    packages.set(id, {
      files: Object.fromEntries(data.lampiran.map(f => [f.kunci, meta(f)])),
      ownedFiles: new Set(data.lampiran.filter(file=>file.milik_saya).map(file=>file.kunci)),
      versions: Object.fromEntries(data.tautan.map(t => [t.lingkup, t.versi])),
      links: Object.fromEntries(data.tautan.map(t => [t.lingkup, t.data])),
    });
    changed(`${id}:`);
    notify('jala-evidence-link-changed', { scope: `${id}:`, key: '' });
  }).finally(() => { if (loading.get(id) === load) loading.delete(id); });
  loading.set(id, load);
  return load;
}
/** Starts reading a package in the background; listeners refresh when it arrives. */
function touch(key: string) {
  const id = packageOf(key);
  if (id && transport && !packages.has(id)) void ensureServerPackage(id).catch(() => undefined);
  return id;
}
function packageFor(key: string) {
  const id = packageOf(key);
  if (!id) throw new Error('Lampiran ini tidak terkait paket dan belum tersambung ke server.');
  return id;
}

export const serverAttachments = {
  /** Synchronous, like the browser index: the packages read so far. */
  metadata(): Record<string, AttachmentMetadata> {
    return Object.assign({}, ...[...packages.values()].map(p => p.files));
  },
  async canReplaceOwnFile(scope:string,key:string){
    const id=packageFor(scope);
    await ensureServerPackage(id,true);
    const cache=packages.get(id);
    return !!cache?.ownedFiles.has(key)&&Object.entries(cache.links).every(([linkedScope,links])=>
      Object.entries(links).every(([linkedKey,link])=>link.detached||
        (link.fileKey??linkedKey)!==key||(scope===linkedScope&&linkedKey===key)));
  },
  async get(key: string): Promise<LocalFile | null> {
    const id = packageOf(key);
    if (!id) return null;
    await ensureServerPackage(id);
    const info = packages.get(id)?.files[key];
    if (!info) return null;
    const cached = downloaded.get(`${key}#${info.digest}`);
    if (cached) return cached;
    const blob = await required().blob(`/paket/${id}/lampiran/berkas?kunci=${encodeURIComponent(key)}`);
    const record: LocalFile = { file: new File([blob], info.name, { type: info.mimeType }), name: info.name, savedAt: info.updatedAt, digest: info.digest };
    downloaded.set(`${key}#${info.digest}`, record);
    return record;
  },
  async put(key: string, file: File): Promise<LocalFile> {
    const id = packageFor(key);
    const form = new FormData();
    form.set('kunci', key);
    form.set('file', file, file.name);
    const { data } = await required().json<{ data: ServerFile }>(`/paket/${id}/lampiran`, { method: 'POST', body: form });
    await ensureServerPackage(id);
    const info = meta(data);
    packages.get(id)!.files[key] = info;
    if(data.milik_saya)packages.get(id)!.ownedFiles.add(key);
    const record: LocalFile = { file, name: info.name, savedAt: info.updatedAt, digest: info.digest };
    downloaded.set(`${key}#${info.digest}`, record);
    changed(key);
    return record;
  },
  async remove(key: string): Promise<void> {
    const id = packageFor(key);
    await required().json(`/paket/${id}/lampiran?kunci=${encodeURIComponent(key)}`, { method: 'DELETE' });
    delete packages.get(id)?.files[key];
    changed(key);
  },
  links(scope: string): Record<string, EvidenceLink> {
    const id = touch(scope);
    return (id && packages.get(id)?.links[scope]) || {};
  },
  // A read of the endpoint protected by the same flag establishes capability without a write probe.
  async versioningAvailable(id:string): Promise<boolean> {
    try { await required().json(`/paket/${id}/bukti-ba`); return true; }
    catch(error) {
      if (error instanceof Error && 'status' in error && error.status===503 &&
          error.message==='Riwayat bukti berita acara belum diaktifkan') return false;
      throw error;
    }
  },
  /** Shows the change at once and saves it; on failure the package is read again so the screen shows the server. */
  async writeLinks(scope: string, data: Record<string, EvidenceLink>, optimistic = true, versioned = false): Promise<void> {
    const id = packageFor(scope);
    const cache = packages.get(id);
    const api = required();
    if (versioned && !cache) throw new Error('Muat ulang versi lampiran sebelum menyimpan.');
    const versi = versioned ? cache?.versions[scope] ?? (cache?.links[scope] ? undefined : 0) : undefined;
    if (versioned && !Number.isSafeInteger(versi)) throw new Error('Versi tautan lampiran tidak tersedia.');
    if (cache && optimistic) cache.links[scope] = data;
    try {
      const result = await api.json<{data?:{lingkup:string;versi:number}}>(`/paket/${id}/lampiran-tautan`, { method: 'PUT', body: JSON.stringify({ lingkup: scope, data, versi }) });
      if (versioned && (result.data?.lingkup!==scope || result.data.versi!==(versi ?? 0)+1))
        throw new Error('Versi simpan belum terkonfirmasi. Muat ulang bukti sebelum mencoba lagi.');
      if (api !== transport) throw new Error('Sesi lampiran berubah. Muat ulang paket.');
      if (!optimistic) { const current=packages.get(id); if(current){current.links[scope]=data;if(versioned)current.versions[scope]=result.data?.versi;} }
    } catch (error) {
      if (api === transport) {
        packages.delete(id);
        void ensureServerPackage(id).catch(() => undefined);
      }
      throw error;
    }
  },
};
