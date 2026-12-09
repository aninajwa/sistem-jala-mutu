/**
 * R28 "Catatan Direktorat" (Tahap 0-4) and "Catatan Pengawasan Lapangan" (Tahap 3A) journey against the real backend,
 * through the same adapter the R28 note buttons use (contextNotesRequest + contextNotesFor/stage2NotesFor): Direktorat
 * writes, the Penyedia sees the unread badge and marks it read, an edit makes it unread again, the author withdraws;
 * PIC Balai writes field supervision notes. Wrong writers, wrong readers and edits after withdrawal must be refused.
 *
 * Run: JM_DIREKTORAT_EMAIL/PASSWORD, JM_PROVIDER_EMAIL/PASSWORD, JM_PIC_EMAIL/PASSWORD and JM_JOURNEY_PAKET_ID in env,
 * backend on :5000 with CATATAN_KONTEKS_RPC=true, then npm run verify:server-notes. It adds "UJIAN ..." notes to that package.
 */
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import type { ApiRequest } from '../src/pages/serverPreparation';
import { contextNotesFor, contextNotesRequest, loadMyNotes, stage2NotesFor, type NoteOperation, type ServerNotes } from '../src/pages/serverContextNotes';

const API = process.env.JM_API_URL ?? 'http://localhost:5000/api';
const PAKET = process.env.JM_JOURNEY_PAKET_ID;
if (!PAKET || !/^\d+$/.test(PAKET)) throw new Error('Set JM_JOURNEY_PAKET_ID to a test package id.');
const env = Object.fromEntries(readFileSync(new URL('../.env', import.meta.url), 'utf8').split(/\r?\n/)
  .filter(line => /^[A-Z_]+=/.test(line)).map(line => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1).trim()]));

async function login(emailVar: string, passwordVar: string): Promise<ApiRequest> {
  const email = process.env[emailVar], password = process.env[passwordVar];
  if (!email || !password) throw new Error(`${emailVar}/${passwordVar} belum di-set.`);
  const client = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error || !data.session) throw new Error(`Login ${emailVar} gagal: ${error?.message ?? 'tanpa sesi'}`);
  const token = data.session.access_token;
  return async <T>(path: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${token}`);
    if (init.body) headers.set('Content-Type', 'application/json');
    const response = await fetch(API + path, { ...init, headers });
    const body = await response.json().catch(() => null);
    if (!response.ok) throw new Error(`${init.method ?? 'GET'} ${path} -> ${response.status}: ${body?.error ?? ''}`);
    return body as T;
  };
}

let failures = 0;
async function step(name: string, run: () => Promise<void>) {
  try { await run(); console.log(`ok   ${name}`); }
  catch (error) { failures++; console.log(`FAIL ${name}\n     ${error instanceof Error ? error.message : error}`); }
}
function expect(condition: boolean, message: string) { if (!condition) throw new Error(message); }
const send = (request: ApiRequest, op: NoteOperation) => contextNotesRequest(PAKET!, op, request);
async function refused(request: ApiRequest, op: NoteOperation, pattern: RegExp) {
  try { await send(request, op); } catch (error) { expect(pattern.test(String(error)), String(error)); return; }
  throw new Error('server menerima operasi yang seharusnya ditolak');
}
// The id the R28 component compares with; any stable value of the logged-in principal works.
const ME = 'server:me';
const unread = (data: ServerNotes, context: Parameters<typeof contextNotesFor>[1], period = 1) =>
  contextNotesFor(data, context, period, ME).filter(n => n.recipientId === ME && !n.readAt).length;

// Without a Direktorat test account only the PIC/Penyedia steps run (reported as skipped, never as passed).
const hasDirector = Boolean(process.env.JM_DIREKTORAT_EMAIL && process.env.JM_DIREKTORAT_PASSWORD);
const director = hasDirector ? await login('JM_DIREKTORAT_EMAIL', 'JM_DIREKTORAT_PASSWORD') : null!;
let skipped = 0;
const directorStep = (name: string, run: () => Promise<void>) => hasDirector ? step(name, run)
  : (skipped++, console.log('skip ' + name + ' (JM_DIREKTORAT_EMAIL/PASSWORD belum di-set)'), Promise.resolve());
const provider = await login('JM_PROVIDER_EMAIL', 'JM_PROVIDER_PASSWORD');
const pic = await login('JM_PIC_EMAIL', 'JM_PIC_PASSWORD');
const stamp = Date.now().toString(36).toUpperCase();
const tahap1 = { konteks: 'tahap1', subkonteks: '', peran_penerima: 'penyedia_jasa' as const, objek: 'Bukti kalibrasi', fase: 'awal' as const };
let noteId = '';
let providerUnreadBefore = 0;

await directorStep('Direktorat menulis Catatan Direktorat Tahap 1 untuk Penyedia', async () => {
  providerUnreadBefore = unread(await send(provider, { kind: 'read' }), 'stage1');
  const data = await send(director, { kind: 'write', body: { ...tahap1, teks: `UJIAN ${stamp} tahap 1` } });
  const note = contextNotesFor(data, 'stage1', 1, ME).find(n => n.text === `UJIAN ${stamp} tahap 1`);
  expect(Boolean(note) && note!.authorId === ME && note!.authorLabel === 'Direktorat / Pusat' && note!.objectRef === 'Bukti kalibrasi', JSON.stringify(note));
  noteId = note!.id;
});
await directorStep('Penyedia melihat badge belum dibaca +1; Penyedia dan PIC tidak bisa menulis Catatan Direktorat', async () => {
  const data = await send(provider, { kind: 'read' });
  expect(unread(data, 'stage1') === providerUnreadBefore + 1, `belum dibaca ${providerUnreadBefore} -> ${unread(data, 'stage1')}`);
  await refused(provider, { kind: 'write', body: { ...tahap1, teks: 'palsu' } }, /403|Direktorat/);
  await refused(pic, { kind: 'write', body: { ...tahap1, teks: 'palsu' } }, /403|Direktorat/);
});
await directorStep('Halaman Notifikasi Penyedia memuat catatan itu (belum dibaca); PIC tidak menerimanya', async () => {
  const mine = (await loadMyNotes(provider)).find(n => n.noteId === noteId);
  expect(Boolean(mine) && !mine!.readAt && mine!.title === 'Catatan Direktorat · Tahap 1' && mine!.target.selection === '/documents:Kalibrasi & personel', JSON.stringify(mine));
  expect(!(await loadMyNotes(pic)).some(n => n.noteId === noteId), 'PIC menerima catatan untuk Penyedia');
});
await directorStep('PIC melihat catatan tapi bukan penerimanya (tidak bisa menandai dibaca)', async () => {
  const note = contextNotesFor(await send(pic, { kind: 'read' }), 'stage1', 1, ME).find(n => n.id === noteId);
  expect(Boolean(note) && note!.recipientId !== ME, JSON.stringify(note));
  await refused(pic, { kind: 'markRead', id: noteId }, /403|penerima/);
});
await directorStep('Penyedia menandai dibaca -> badge turun; Penyedia tidak bisa mengubah catatan', async () => {
  const data = await send(provider, { kind: 'markRead', id: noteId });
  expect(unread(data, 'stage1') === providerUnreadBefore, `belum dibaca ${unread(data, 'stage1')}`);
  expect(Boolean((await loadMyNotes(provider)).find(n => n.noteId === noteId)?.readAt), 'Notifikasi tidak ikut sudah dibaca');
  await refused(provider, { kind: 'edit', id: noteId, teks: 'palsu' }, /403|penulis/);
});
await directorStep('Direktorat mengubah catatan -> belum dibaca lagi bagi Penyedia, riwayat tersimpan', async () => {
  await send(director, { kind: 'edit', id: noteId, teks: `UJIAN ${stamp} tahap 1 diubah` });
  const data = await send(provider, { kind: 'read' });
  const note = contextNotesFor(data, 'stage1', 1, ME).find(n => n.id === noteId)!;
  expect(note.text.endsWith('diubah') && Boolean(note.editedAt) && note.history?.[0]?.action === 'edit', JSON.stringify(note));
  expect(unread(data, 'stage1') === providerUnreadBefore + 1, 'catatan yang diubah tidak kembali belum dibaca');
});
await directorStep('Direktorat menarik catatan dengan alasan; ubah setelah ditarik ditolak', async () => {
  const data = await send(director, { kind: 'withdraw', id: noteId, alasan: `UJIAN ${stamp}` });
  const note = contextNotesFor(data, 'stage1', 1, ME).find(n => n.id === noteId)!;
  expect(Boolean(note.withdrawnAt) && note.withdrawnReason === `UJIAN ${stamp}`, JSON.stringify(note));
  await refused(director, { kind: 'edit', id: noteId, teks: 'lagi' }, /409|ditarik/);
  await send(provider, { kind: 'markRead', id: noteId });
});
await step('PIC menulis Catatan Pengawasan Lapangan 3A; Direktorat tidak bisa', async () => {
  const body = { konteks: 'tahap3a-lapangan', subkonteks: '', peran_penerima: 'penyedia_jasa' as const, objek: '', fase: 'hasil' as const };
  await send(pic, { kind: 'write', body: { ...body, teks: `UJIAN ${stamp} lapangan` } });
  if (hasDirector) await refused(director, { kind: 'write', body: { ...body, teks: 'palsu' } }, /403|PIC Balai/);
  await refused(provider, { kind: 'write', body: { ...body, teks: 'palsu' } }, /403|PIC Balai/);
  const note = contextNotesFor(await send(provider, { kind: 'read' }), 'stage3a-field', 1, ME).find(n => n.text === `UJIAN ${stamp} lapangan`);
  expect(Boolean(note) && note!.authorLabel === 'PIC Balai / Pengguna Jasa' && note!.recipientId === ME, JSON.stringify(note));
  await send(provider, { kind: 'markRead', id: note!.id });
});
await directorStep('Tahap 2 per jenis survei dan Tahap 3B per periode terpisah', async () => {
  await send(director, { kind: 'write', body: { konteks: 'tahap2', subkonteks: 'IRI', peran_penerima: 'penyedia_jasa', objek: '', fase: 'hasil', teks: `UJIAN ${stamp} tahap 2` } });
  await send(director, { kind: 'write', body: { konteks: 'tahap3b', subkonteks: '2', peran_penerima: 'penyedia_jasa', objek: '', fase: 'awal', teks: `UJIAN ${stamp} periode 2` } });
  const data = await send(provider, { kind: 'read' });
  expect(stage2NotesFor(data, ME).some(n => n.surveyType === 'IRI' && n.text === `UJIAN ${stamp} tahap 2`), 'catatan Tahap 2 IRI tidak terbaca');
  expect(contextNotesFor(data, 'stage3b', 2, ME).some(n => n.text === `UJIAN ${stamp} periode 2`), 'catatan 3B periode 2 tidak terbaca');
  expect(!contextNotesFor(data, 'stage3b', 1, ME).some(n => n.text === `UJIAN ${stamp} periode 2`), 'catatan periode 2 muncul di periode 1');
  for (const note of contextNotesFor(data, 'stage3b', 2, ME).filter(n => !n.readAt)) await send(provider, { kind: 'markRead', id: note.id });
});

console.log(failures ? `\n${failures} langkah gagal.`
  : skipped ? `\nLangkah yang dijalankan lulus; ${skipped} langkah Direktorat dilewati.` : '\nSemua langkah catatan lulus.');
process.exit(failures ? 1 : 0);
