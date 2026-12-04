/**
 * R28 attachments on the server, against the real backend and Supabase Storage, through the same module the R28
 * attachment fields use (serverAttachments): Penyedia uploads, PIC Balai sees and downloads the same bytes, only the
 * uploader replaces or deletes, wrong file types are refused, category/status links are shared.
 *
 * Run: JM_PROVIDER_EMAIL/PASSWORD, JM_PIC_EMAIL/PASSWORD and JM_JOURNEY_PAKET_ID in env, backend on :5000 with
 * LAMPIRAN_R28_RPC=true, then npm run verify:server-attachments. It leaves "ujian" attachments (deleted) on that package.
 */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { serverAttachments, setServerAttachmentTransport, type AttachmentTransport } from '../src/workflow/repository/serverAttachments';

const API = process.env.JM_API_URL ?? 'http://localhost:5000/api';
const PAKET = process.env.JM_JOURNEY_PAKET_ID;
if (!PAKET || !/^\d+$/.test(PAKET)) throw new Error('Set JM_JOURNEY_PAKET_ID to a test package id.');
const env = Object.fromEntries(readFileSync(new URL('../.env', import.meta.url), 'utf8').split(/\r?\n/)
  .filter(line => /^[A-Z_]+=/.test(line)).map(line => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1).trim()]));

async function login(emailVar: string, passwordVar: string): Promise<AttachmentTransport> {
  const email = process.env[emailVar], password = process.env[passwordVar];
  if (!email || !password) throw new Error(`${emailVar}/${passwordVar} belum di-set.`);
  const client = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error || !data.session) throw new Error(`Login ${emailVar} gagal: ${error?.message ?? 'tanpa sesi'}`);
  const token = data.session.access_token;
  const call = async (path: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${token}`);
    if (init.body && !(init.body instanceof FormData)) headers.set('Content-Type', 'application/json');
    const response = await fetch(API + path, { ...init, headers });
    if (!response.ok) { const body = await response.json().catch(() => null); throw new Error(`${init.method ?? 'GET'} ${path} -> ${response.status}: ${body?.error ?? ''}`); }
    return response;
  };
  return { json: async <T>(path: string, init?: RequestInit) => (await (await call(path, init)).json()) as T, blob: async path => (await call(path)).blob() };
}

let failures = 0;
async function step(name: string, run: () => Promise<void>) {
  try { await run(); console.log(`ok   ${name}`); }
  catch (error) { failures++; console.log(`FAIL ${name}\n     ${error instanceof Error ? error.message : error}`); }
}
function expect(condition: boolean, message: string) { if (!condition) throw new Error(message); }
async function refused(run: () => Promise<unknown>, pattern: RegExp) {
  try { await run(); } catch (error) { expect(pattern.test(String(error)), String(error)); return; }
  throw new Error('server menerima operasi yang seharusnya ditolak');
}

const provider = await login('JM_PROVIDER_EMAIL', 'JM_PROVIDER_PASSWORD');
const pic = await login('JM_PIC_EMAIL', 'JM_PIC_PASSWORD');
const as = (who: AttachmentTransport) => setServerAttachmentTransport(who); // also clears what the previous user read
const stamp = Date.now().toString(36);
const key = `${PAKET}:ujian-lampiran:${stamp}`;
const scope = `${PAKET}:ujian-lampiran`;
const pdf = new TextEncoder().encode(`%PDF-1.4\n% ujian ${stamp}\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n`);
const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

await step('Penyedia mengunggah PDF ke Storage; tercatat dengan SHA-256 yang sama', async () => {
  as(provider);
  const saved = await serverAttachments.put(key, new File([pdf], `ujian-${stamp}.pdf`, { type: 'application/pdf' }));
  expect(saved.digest === sha(pdf), `hash ${saved.digest}`);
  expect(serverAttachments.metadata()[key]?.size === pdf.length, JSON.stringify(serverAttachments.metadata()[key]));
});
await step('PIC Balai melihat lampiran itu dan mengunduh isi yang sama', async () => {
  as(pic);
  const record = await serverAttachments.get(key);
  expect(Boolean(record), 'lampiran tidak terlihat oleh PIC');
  const bytes = new Uint8Array(await record!.file.arrayBuffer());
  expect(sha(bytes) === sha(pdf), 'isi unduhan berbeda');
});
await step('PIC tidak bisa mengganti atau menghapus lampiran Penyedia', async () => {
  as(pic);
  await refused(() => serverAttachments.put(key, new File([pdf], 'ganti.pdf', { type: 'application/pdf' })), /403/);
  await refused(() => serverAttachments.remove(key), /403/);
});
await step('Jenis file lain dan isi palsu ditolak', async () => {
  as(provider);
  await refused(() => serverAttachments.put(`${PAKET}:ujian-lampiran:txt`, new File(['halo'], 'a.txt', { type: 'text/plain' })), /400/);
  await refused(() => serverAttachments.put(`${PAKET}:ujian-lampiran:palsu`, new File([pdf], 'palsu.png', { type: 'image/png' })), /400/);
});
await step('Kategori/status lampiran (tautan) disimpan Penyedia dan terbaca PIC', async () => {
  as(provider);
  await serverAttachments.get(key); // reads the package
  await serverAttachments.writeLinks(scope, { [key]: { category: 'Ujian', status: 'Tersedia' } });
  as(pic);
  await serverAttachments.get(key);
  expect(serverAttachments.links(scope)[key]?.category === 'Ujian', JSON.stringify(serverAttachments.links(scope)));
});
await step('Penyedia mengganti lalu menghapus lampirannya sendiri', async () => {
  as(provider);
  const next = new TextEncoder().encode(`%PDF-1.4\n% ganti ${stamp}\n%%EOF\n`);
  const replaced = await serverAttachments.put(key, new File([next], 'ganti.pdf', { type: 'application/pdf' }));
  expect(replaced.digest === sha(next), 'versi pengganti tidak tercatat');
  await serverAttachments.remove(key);
  as(pic);
  expect(await serverAttachments.get(key) === null, 'lampiran yang dihapus masih terlihat');
});

console.log(failures ? `\n${failures} langkah gagal.` : '\nSemua langkah lampiran lulus.');
process.exit(failures ? 1 : 0);
