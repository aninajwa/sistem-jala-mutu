/**
 * Tahap 6 "Penerimaan" journey against the real backend, driven by the commits the R28 screen makes
 * (Stage6AcceptanceWorkspace toggleReceipt, updateTerm, updateAcceptanceCriterion, saveAcceptanceDecision,
 * updateSemesterEvidence) and the wiring usePackageStore uses (serverActions + re-read): PIC records partial BA T1/T2,
 * Penyedia fills term progress and Semester II evidence, PIC scores the criteria and rejects with a reason.
 * Cross-role writes, T3/T4, final acceptance (Diterima) and stale versions must be refused.
 *
 * Run: JM_PROVIDER_EMAIL/PASSWORD, JM_PIC_EMAIL/PASSWORD and JM_JOURNEY_PAKET_ID (a test package whose Tahap 2 approval
 * is effective and with an accepted Tahap 3B period) in env, backend on :5000 with STAGE6_R28_PENERIMAAN_RPC=true,
 * then npm run verify:server-stage6. It overwrites the Tahap 6 data of that package ("UJIAN ..." notes).
 */
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { commitState } from '../src/workflow/stages/commitState';
import { workflowMutationError } from '../src/workflow/access/workflowMutationGuard';
import { blankPackageState } from '../src/workflow/packageStore';
import { termReadiness } from '../src/workflow/flowRules';
import { ACCEPTANCE_CRITERIA } from '../src/workflow/acceptanceReadiness';
import { DEFAULT_SEMESTER_TWO, type AcceptanceTerm, type OperationalWorkflowState, type WorkflowRole } from '../src/workflow/model';
import type { ApiRequest } from '../src/pages/serverPreparation';
import { serverPackagesToWorkflows } from '../src/pages/serverPackages';
import { loadServerWorkflow, runServerActions, serverActions } from '../src/pages/serverWorkflow';
import { runAcceptanceActions } from '../src/pages/serverStage6Acceptance';
import { browserAnswerStore } from '../src/pages/serverStage1Review';

const memory = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  get length() { return memory.size; }, key: (i: number) => [...memory.keys()][i] ?? null, clear: () => memory.clear(),
  getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => void memory.set(k, String(v)), removeItem: (k: string) => void memory.delete(k),
};
const answers = browserAnswerStore;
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
    if (init.body && !(init.body instanceof FormData)) headers.set('Content-Type', 'application/json');
    const response = await fetch(API + path, { ...init, headers });
    const body = await response.json().catch(() => null);
    if (!response.ok) throw new Error(`${init.method ?? 'GET'} ${path} -> ${response.status}: ${body?.error ?? ''}`);
    return body as T;
  };
}

type Session = { role: WorkflowRole; request: ApiRequest; state: OperationalWorkflowState };
async function open(role: WorkflowRole, request: ApiRequest): Promise<Session> {
  const base = serverPackagesToWorkflows([{ paket_id: Number(PAKET), nama_paket: 'journey' }], [], role)[PAKET!];
  return { role, request, state: await loadServerWorkflow(base ?? blankPackageState(), undefined, request, answers) };
}
const reload = async (session: Session) => { session.state = await loadServerWorkflow(session.state, undefined, session.request, answers); };

type Acceptance = OperationalWorkflowState['acceptance'];
let eventNo = 0;
/** One R28 Stage 6 commit: same updater shape, guard and wiring as the screen. */
async function save(session: Session, activity: string, object: string, update: (a: Acceptance) => Acceptance) {
  const previous = { ...session.state, role: session.role };
  const committed = commitState(previous, s => ({ ...s, acceptance: update(s.acceptance) }), activity, object, `EVT-JOURNEY6-${++eventNo}`, '/entry:Penerimaan');
  if (committed.error !== undefined) throw new Error(`Layar R28 menolak: ${committed.error}`);
  const proposed = committed.state;
  const violation = workflowMutationError(previous, proposed, session.role);
  if (violation) throw new Error(`Guard R28 menolak: ${violation}`);
  const actions = serverActions(previous, proposed, answers);
  if (!actions) throw new Error('Aksi belum tersambung ke server (serverActions = null).');
  await runServerActions(PAKET!, actions, session.request);
  session.state = await loadServerWorkflow(previous, undefined, session.request, answers);
}
const toggleReceipt = (session: Session, id: AcceptanceTerm['id'], on: boolean) => {
  const receipt = `BA penerimaan ${id}`;
  if (on && termReadiness(session.state, id).length) throw new Error(`R28 menolak ${receipt}: ${termReadiness(session.state, id).join(' · ')}`);
  return save(session, on ? 'Catat BA penerimaan parsial' : 'Hapus BA penerimaan parsial simulasi', receipt, a => ({
    ...a, finalAcceptance: false,
    partialReceipts: on ? [...new Set([...a.partialReceipts, receipt])] : a.partialReceipts.filter(x => x !== receipt),
    terms: on ? a.terms : a.terms.map(t => t.id === id ? { ...t, complete: false } : t),
  }));
};
const updateTerm = (session: Session, id: AcceptanceTerm['id'], patch: Partial<AcceptanceTerm>, activity: string) =>
  save(session, activity, id, a => ({ ...a, finalAcceptance: false, terms: a.terms.map(t => t.id === id ? { ...t, ...patch } : t) }));
/** Sends a forged acceptance straight to the server (what a modified browser could do). */
async function forged(session: Session, patch: Partial<Acceptance>, pattern: RegExp, version = session.state.serverAcceptance!.version) {
  const a = { ...session.state.acceptance, ...patch };
  const data = { partialReceipts: a.partialReceipts, terms: a.terms.map(({ id, complete, note, progress }) => ({ id, complete, note, ...(progress === undefined ? {} : { progress }) })),
    semesterTwoRevalidation: a.semesterTwoRevalidation, finalReport: a.finalReport, finalAcceptance: a.finalAcceptance,
    ...Object.fromEntries(Object.keys(patch).filter(k => !['partialReceipts', 'terms'].includes(k)).map(k => [k, a[k as keyof Acceptance]])) };
  try { await runAcceptanceActions(PAKET!, [{ expected_version: version, data }], session.request); }
  catch (error) { expect(pattern.test(String(error)), String(error)); return; }
  throw new Error('server menerima perubahan yang seharusnya ditolak');
}

let failures = 0;
async function step(name: string, run: () => Promise<void>) {
  try { await run(); console.log(`ok   ${name}`); }
  catch (error) { failures++; console.log(`FAIL ${name}\n     ${error instanceof Error ? error.message : error}`); }
}
function expect(condition: boolean, message: string) { if (!condition) throw new Error(message); }

const provider = await open('Penyedia Jasa / Ketua Tim', await login('JM_PROVIDER_EMAIL', 'JM_PROVIDER_PASSWORD'));
const pic = await open('PIC Balai / Pengguna Jasa', await login('JM_PIC_EMAIL', 'JM_PIC_PASSWORD'));
const stamp = Date.now().toString(36).toUpperCase();
console.log(`paket ${PAKET}: penerimaan versi ${pic.state.serverAcceptance?.version}, termin ${pic.state.acceptance.terms.map(t => `${t.id} ${t.percentage}% ${t.dueDate || '-'}`).join(' | ')}`);

await step('Awal: BA parsial lama dihapus PIC (journey bisa diulang)', async () => {
  for (const id of ['T2', 'T1'] as const) if (pic.state.acceptance.partialReceipts.includes(`BA penerimaan ${id}`)) await toggleReceipt(pic, id, false);
  expect(!pic.state.acceptance.partialReceipts.length, JSON.stringify(pic.state.acceptance.partialReceipts));
  expect(pic.state.acceptance.terms.every(t => !t.complete), 'termin masih selesai');
});
await step('Penyedia tidak bisa menyelesaikan T1 tanpa BA parsial; tidak bisa mencatat BA', async () => {
  await reload(provider);
  await forged(provider, { terms: provider.state.acceptance.terms.map(t => t.id === 'T1' ? { ...t, complete: true } : t) }, /400|BA penerimaan parsialnya/);
  await forged(provider, { partialReceipts: ['BA penerimaan T1'] }, /403|PIC Balai/);
});
await step('PIC mencatat BA penerimaan T1 dan T2 -> tersimpan', async () => {
  const before = pic.state.serverAcceptance!.version;
  await toggleReceipt(pic, 'T1', true);
  await toggleReceipt(pic, 'T2', true);
  expect(pic.state.acceptance.partialReceipts.join() === 'BA penerimaan T1,BA penerimaan T2', JSON.stringify(pic.state.acceptance.partialReceipts));
  expect(pic.state.serverAcceptance!.version === before + 2, `versi ${before} -> ${pic.state.serverAcceptance!.version}`);
});
await step('Penyedia mengisi progres dan menyelesaikan T1/T2; PIC tidak bisa mengubah termin', async () => {
  await reload(provider);
  for (const id of ['T1', 'T2'] as const) {
    await updateTerm(provider, id, { progress: 100, note: `UJIAN ${stamp}` }, `Perbarui progres termin ${id}`);
    await updateTerm(provider, id, { complete: true }, `Tandai termin ${id} selesai`);
  }
  const done = provider.state.acceptance.terms.filter(t => t.complete).map(t => t.id).join();
  expect(done === 'T1,T2', done);
  expect(provider.state.acceptance.terms[0].note === `UJIAN ${stamp}` && provider.state.acceptance.terms[0].progress === 100, JSON.stringify(provider.state.acceptance.terms[0]));
  await reload(pic);
  await forged(pic, { terms: pic.state.acceptance.terms.map(t => t.id === 'T1' ? { ...t, note: 'palsu' } : t) }, /403|Penyedia/);
});
await step('T3/T4, laporan akhir dan penerimaan akhir ditolak (layar dan server)', async () => {
  await reload(pic);
  expect((() => { try { serverActions(pic.state, { ...pic.state, acceptance: { ...pic.state.acceptance, finalAcceptance: true, acceptanceDecision: 'Diterima' } }); return false; } catch { return true; } })(), 'adapter mengirim penerimaan akhir');
  await forged(pic, { finalAcceptance: true, acceptanceDecision: 'Diterima' }, /409|VALID dan Audit Tingkat 3/);
  await forged(pic, { partialReceipts: [...pic.state.acceptance.partialReceipts, 'BA penerimaan T3'] }, /409|VALID dan Audit Tingkat 3/);
  await forged(provider, { finalReport: true }, /409|VALID dan Audit Tingkat 3/);
});
await step('Penyedia mencatat bukti Semester II -> T4 progres 0, tersimpan', async () => {
  await reload(provider);
  await save(provider, 'Catat bukti siklus IRI Semester II', provider.state.project.packageName, a => ({
    ...a, semesterTwoEvidence: { ...DEFAULT_SEMESTER_TWO, ...a.semesterTwoEvidence, calibrationReference: `UJIAN-KAL-${stamp}` },
    semesterTwoRevalidation: false, finalAcceptance: false, finalReport: false,
    terms: a.terms.map(t => t.id === 'T4' ? { ...t, complete: false, progress: 0 } : t),
  }));
  expect(provider.state.acceptance.semesterTwoEvidence?.calibrationReference === `UJIAN-KAL-${stamp}`, JSON.stringify(provider.state.acceptance.semesterTwoEvidence));
});
await step('PIC menilai kriteria lalu menolak dengan alasan; alasan kosong ditolak', async () => {
  await reload(pic);
  await save(pic, 'Nilai kriteria penerimaan data', ACCEPTANCE_CRITERIA[0], a => ({ ...a, acceptanceCriteria: { ...(a.acceptanceCriteria ?? {}), [ACCEPTANCE_CRITERIA[0]]: true }, acceptanceDecision: 'Belum Diperiksa', finalAcceptance: false }));
  await forged(pic, { acceptanceDecision: 'Ditolak', acceptanceRejectionReason: ' ' }, /400|Alasan penolakan/);
  await save(pic, 'Tolak penerimaan data', pic.state.project.packageName, a => ({ ...a, acceptanceDecision: 'Ditolak', acceptanceRejectionReason: `UJIAN ${stamp}`, finalAcceptance: false }));
  await reload(provider);
  const a = provider.state.acceptance;
  expect(a.acceptanceDecision === 'Ditolak' && a.acceptanceRejectionReason === `UJIAN ${stamp}` && a.acceptanceCriteria?.[ACCEPTANCE_CRITERIA[0]] === true, JSON.stringify(a));
  await forged(provider, { acceptanceDecision: 'Belum Diperiksa' }, /403|tidak berwenang/);
});
await step('Versi basi ditolak (PT409)', async () => {
  await reload(provider);
  await forged(provider, { semesterTwoEvidence: { ...DEFAULT_SEMESTER_TWO, ...provider.state.acceptance.semesterTwoEvidence, calibrationReference: 'basi' } }, /409/, provider.state.serverAcceptance!.version - 1);
});

console.log(failures ? `\n${failures} langkah gagal.` : '\nSemua langkah Tahap 6 lulus.');
process.exit(failures ? 1 : 0);
