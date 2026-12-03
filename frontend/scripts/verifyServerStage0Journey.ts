/**
 * Tahap 0 journey against the real backend, driven by R28's own state updaters and our server wiring
 * (the same path usePackageStore takes): Penyedia ticks all items, uploads the Laporan Pendahuluan PDF,
 * submits; PIC asks for revision; Penyedia resubmits; PIC approves.
 *
 * Run: JM_PROVIDER_EMAIL/PASSWORD, JM_PIC_EMAIL/PASSWORD and JM_JOURNEY_PAKET_ID (a DRAFT test package) in env,
 * backend on :5000, then  node --import tsx scripts/verifyServerStage0Journey.ts
 * It changes that package on the server. Never point it at a package someone is testing by hand.
 */
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { applyPreparationCheck, PREPARATION_CHECKLIST_ACTION } from '../src/workflow/access/providerChecklistCascade';
import { commitState } from '../src/workflow/stages/commitState';
import { workflowMutationError } from '../src/workflow/access/workflowMutationGuard';
import { invalidateDependentStages } from '../src/workflow/dependentStageInvalidation';
import { blankPackageState } from '../src/workflow/packageStore';
import {
  PREPARATION_COORDINATION, PREPARATION_DOCUMENTS, PREPARATION_FIELD_PLAN, PREPARATION_SOURCE_REVIEWS,
  type ApprovalState, type OperationalWorkflowState, type WorkflowRole,
} from '../src/workflow/model';
import {
  loadServerPreparation, preparationActions, runPreparationActions, uploadPreparationDocument, type ApiRequest,
} from '../src/pages/serverPreparation';

const API = process.env.JM_API_URL ?? 'http://localhost:5000/api';
const PAKET = process.env.JM_JOURNEY_PAKET_ID;
if (!PAKET || !/^\d+$/.test(PAKET)) throw new Error('Set JM_JOURNEY_PAKET_ID to a DRAFT test package id.');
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
  const base = { ...blankPackageState(), role };
  base.project = { ...base.project, id: PAKET! };
  return { role, request, state: await loadServerPreparation(base, undefined, request) };
}

const SELECTION = '/entry:Persiapan & SPMK';
let eventNo = 0;
/** Screen commit() (guard + history + event), then usePackageStore.saveToServer minus React: guard, map to calls, run, re-read. */
async function save(session: Session, activity: string, object: string, update: (s: OperationalWorkflowState) => OperationalWorkflowState) {
  const previous = { ...session.state, role: session.role };
  const committed = commitState(previous, update, activity, object, `EVT-JOURNEY-${++eventNo}`, SELECTION);
  if (committed.error !== undefined) throw new Error(`Layar R28 menolak: ${committed.error}`);
  const proposed = committed.state;
  if (proposed === previous) throw new Error('R28 updater tidak mengubah apa pun (aksi ditolak di layar).');
  const violation = workflowMutationError(previous, proposed, session.role);
  if (violation) throw new Error(`Guard R28 menolak: ${violation}`);
  const actions = preparationActions(previous, proposed);
  if (!actions) throw new Error('Aksi belum tersambung ke server (preparationActions = null).');
  await runPreparationActions(PAKET!, actions, session.request);
  session.state = await loadServerPreparation(previous, undefined, session.request);
}

/** R28 setPreparation + approve(): status change, revision also resets later stages. */
const decide = (status: ApprovalState, note: string) => (s: OperationalWorkflowState) => {
  const next = { ...s, project: { ...s.project, preparation: { ...s.project.preparation, reportApproval: status, reviewerNote: note } } };
  return status === 'Perlu Revisi' ? invalidateDependentStages(next, 'Laporan pendahuluan perlu revisi; validasi dan audit harus diulang.') : next;
};

const GROUPS = [
  ['sourceReviews', PREPARATION_SOURCE_REVIEWS], ['fieldPlan', PREPARATION_FIELD_PLAN],
  ['coordination', PREPARATION_COORDINATION], ['documents', PREPARATION_DOCUMENTS],
] as const;
const ticked = (s: OperationalWorkflowState) => GROUPS.reduce((n, [key, labels]) => n + labels.filter(l => s.project.preparation[key][l]).length, 0);
const TOTAL = GROUPS.reduce((n, [, labels]) => n + labels.length, 0);

let failures = 0;
async function step(name: string, run: () => Promise<void>) {
  try { await run(); console.log(`ok   ${name}`); }
  catch (error) { failures++; console.log(`FAIL ${name}\n     ${error instanceof Error ? error.message : error}`); }
}
function expect(condition: boolean, message: string) { if (!condition) throw new Error(message); }

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');

const provider = await open('Penyedia Jasa / Ketua Tim', await login('JM_PROVIDER_EMAIL', 'JM_PROVIDER_PASSWORD'));
const pic = await open('PIC Balai / Pengguna Jasa', await login('JM_PIC_EMAIL', 'JM_PIC_PASSWORD'));
console.log(`paket ${PAKET}: status ${provider.state.project.preparation.reportApproval}, ${ticked(provider.state)}/${TOTAL} tercentang, gaps ${provider.state.serverPreparation?.gaps.length}`);

await step('server template cocok dengan 25 butir R28', async () => {
  expect(provider.state.serverPreparation?.gaps.length === 0, provider.state.serverPreparation?.gaps.join('; ') ?? 'tidak termuat');
});
await step('Penyedia mencentang semua butir satu per satu (termasuk label kembar)', async () => {
  for (const [key, labels] of GROUPS) for (const label of labels) {
    if (provider.state.project.preparation[key][label]) continue;
    await save(provider, PREPARATION_CHECKLIST_ACTION, label, s => applyPreparationCheck(s, key, label, true));
    expect(Boolean(provider.state.project.preparation[key][label]), `${key}:${label} tidak tercentang setelah dibaca ulang`);
  }
  expect(ticked(provider.state) === TOTAL, `${ticked(provider.state)}/${TOTAL}`);
});
await step('Penyedia hapus centang lalu centang lagi', async () => {
  const label = PREPARATION_FIELD_PLAN[4];
  await save(provider, PREPARATION_CHECKLIST_ACTION, label, s => applyPreparationCheck(s, 'fieldPlan', label, false));
  expect(!provider.state.project.preparation.fieldPlan[label], 'masih tercentang');
  await save(provider, PREPARATION_CHECKLIST_ACTION, label, s => applyPreparationCheck(s, 'fieldPlan', label, true));
  expect(Boolean(provider.state.project.preparation.fieldPlan[label]), 'tidak tercentang lagi');
});
await step('Penyedia unggah PDF Laporan Pendahuluan dan tertaut ke DOK-01', async () => {
  await uploadPreparationDocument(provider.state, 'Laporan Pendahuluan', new File([PDF], 'uji-otomatis.pdf', { type: 'application/pdf' }), provider.request);
  provider.state = await loadServerPreparation(provider.state, undefined, provider.request);
  expect(Boolean(provider.state.serverPreparation?.evidence['DOK-01']?.documentId), 'DOK-01 belum punya bukti');
});
await step('Penyedia mengajukan', async () => {
  await save(provider, `Status laporan pendahuluan: Diajukan`, 'paket uji', decide('Diajukan', provider.state.project.preparation.reviewerNote));
  expect(provider.state.project.preparation.reportApproval === 'Diajukan', provider.state.project.preparation.reportApproval);
});
await step('Penyedia tidak bisa mencentang saat Diajukan', async () => {
  const before = provider.state;
  const after = applyPreparationCheck({ ...before, role: provider.role }, 'fieldPlan', PREPARATION_FIELD_PLAN[0], false);
  expect(after === before || after.project.preparation.fieldPlan[PREPARATION_FIELD_PLAN[0]] === true, 'R28 masih mengizinkan ubah centang');
});
await step('PIC melihat status Diajukan', async () => {
  pic.state = await loadServerPreparation(pic.state, undefined, pic.request);
  expect(pic.state.project.preparation.reportApproval === 'Diajukan', pic.state.project.preparation.reportApproval);
});
await step('PIC minta perbaikan dengan catatan', async () => {
  await save(pic, `Status laporan pendahuluan: Perlu Revisi`, 'paket uji', decide('Perlu Revisi', 'Uji otomatis: lengkapi RKK.'));
  expect(pic.state.project.preparation.reportApproval === 'Perlu Revisi', pic.state.project.preparation.reportApproval);
  expect(pic.state.project.preparation.reviewerNote === 'Uji otomatis: lengkapi RKK.', `catatan: ${pic.state.project.preparation.reviewerNote}`);
});
await step('Penyedia melihat Perlu Revisi + catatan, ubah centang, lalu ajukan ulang', async () => {
  provider.state = await loadServerPreparation(provider.state, undefined, provider.request);
  expect(provider.state.project.preparation.reportApproval === 'Perlu Revisi', provider.state.project.preparation.reportApproval);
  expect(provider.state.project.preparation.reviewerNote === 'Uji otomatis: lengkapi RKK.', 'catatan PIC tidak terlihat');
  const label = PREPARATION_DOCUMENTS[9];
  await save(provider, PREPARATION_CHECKLIST_ACTION, label, s => applyPreparationCheck(s, 'documents', label, false));
  await save(provider, PREPARATION_CHECKLIST_ACTION, label, s => applyPreparationCheck(s, 'documents', label, true));
  await save(provider, `Status laporan pendahuluan: Diajukan`, 'paket uji', decide('Diajukan', provider.state.project.preparation.reviewerNote));
  expect(provider.state.project.preparation.reportApproval === 'Diajukan', provider.state.project.preparation.reportApproval);
});
await step('PIC menyetujui', async () => {
  pic.state = await loadServerPreparation(pic.state, undefined, pic.request);
  await save(pic, `Status laporan pendahuluan: Disetujui`, 'paket uji', decide('Disetujui', ''));
  expect(pic.state.project.preparation.reportApproval === 'Disetujui', pic.state.project.preparation.reportApproval);
});

console.log(failures ? `\n${failures} langkah gagal.` : '\nSemua langkah Tahap 0 lulus.');
process.exit(failures ? 1 : 0);
