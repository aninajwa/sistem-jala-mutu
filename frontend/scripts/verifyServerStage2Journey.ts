/**
 * Tahap 2 "Validasi produksi" journey against the real backend, driven by the commits the R28 screen makes
 * (Stage2ProductionWorkspace) and the wiring usePackageStore uses (serverActions + re-read):
 * Penyedia records a failed attempt, enters passing tests, submits; PIC asks for revision; Penyedia edits and
 * resubmits; PIC saves a note, approves with a BA; Dashboard shows Tahap 2 done; a later edit resets to Draft.
 *
 * Run: JM_PROVIDER_EMAIL/PASSWORD, JM_PIC_EMAIL/PASSWORD and JM_JOURNEY_PAKET_ID (a DRAFT test package whose
 * Tahap 1 confirmation is approved) in env, backend on :5000 with STAGE2_R28_PRODUKSI_RPC=true, then
 * npm run verify:server-stage2
 * It writes production tests to that package and leaves its decision at Draft. Never point it at a package
 * someone is testing by hand.
 */
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { commitState } from '../src/workflow/stages/commitState';
import { workflowMutationError } from '../src/workflow/access/workflowMutationGuard';
import { invalidateDependentStages } from '../src/workflow/dependentStageInvalidation';
import { blankPackageState } from '../src/workflow/packageStore';
import { createDemoWorkflow } from '../src/workflow/demoScenario';
import { withProductionReferences } from '../src/workflow/testing/productionFixture';
import { recordProductionFailure, productionFailureKey } from '../src/workflow/productionFailures';
import { evaluateProductionTest, type OperationalWorkflowState, type ProductionTest, type SurveyType, type WorkflowRole } from '../src/workflow/model';
import type { ApiRequest } from '../src/pages/serverPreparation';
import { loadServerWorkflow, runServerActions, serverActions } from '../src/pages/serverWorkflow';
import { browserAnswerStore } from '../src/pages/serverStage1Review';

const memory = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  get length() { return memory.size; }, key: (i: number) => [...memory.keys()][i] ?? null, clear: () => memory.clear(),
  getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => void memory.set(k, String(v)), removeItem: (k: string) => void memory.delete(k),
};
const answers = browserAnswerStore;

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
  return { role, request, state: await loadServerWorkflow(base, undefined, request, answers) };
}
const reload = async (session: Session) => { session.state = await loadServerWorkflow(session.state, undefined, session.request, answers); };

const SELECTION = '/documents:Validasi produksi';
let eventNo = 0;
/** Screen commit() then usePackageStore.saveToServer minus React. */
async function save(session: Session, activity: string, object: string, update: (s: OperationalWorkflowState) => OperationalWorkflowState) {
  const previous = { ...session.state, role: session.role };
  const committed = commitState(previous, update, activity, object, `EVT-JOURNEY2-${++eventNo}`, SELECTION);
  if (committed.error !== undefined) throw new Error(`Layar R28 menolak: ${committed.error}`);
  const proposed = committed.state;
  if (proposed === previous) throw new Error('R28 updater tidak mengubah apa pun.');
  const violation = workflowMutationError(previous, proposed, session.role);
  if (violation) throw new Error(`Guard R28 menolak: ${violation}`);
  const actions = serverActions(previous, proposed, answers);
  if (!actions) throw new Error('Aksi belum tersambung ke server (serverActions = null).');
  await runServerActions(PAKET!, actions, session.request);
  session.state = await loadServerWorkflow(previous, undefined, session.request, answers);
}

/** The updater ProductionCalculator "apply" / updateField commits. */
const putTest = (type: SurveyType, test: ProductionTest) => (s: OperationalWorkflowState) => ({
  ...invalidateDependentStages(s, `Hasil uji ${type} berubah; validasi dan audit harus diulang.`),
  productionTestDates: { ...s.productionTestDates, [type]: s.simulationDate },
  productionTests: { ...s.productionTests, [type]: test },
});

let failures = 0;
async function step(name: string, run: () => Promise<void>) {
  try { await run(); console.log(`ok   ${name}`); }
  catch (error) { failures++; console.log(`FAIL ${name}\n     ${error instanceof Error ? error.message : error}`); }
}
function expect(condition: boolean, message: string) { if (!condition) throw new Error(message); }
const status = (s: OperationalWorkflowState) => s.serverStage2Production?.status;

const provider = await open('Penyedia Jasa / Ketua Tim', await login('JM_PROVIDER_EMAIL', 'JM_PROVIDER_PASSWORD'));
const pic = await open('PIC Balai / Pengguna Jasa', await login('JM_PIC_EMAIL', 'JM_PIC_PASSWORD'));
const surveys = provider.state.project.surveyTypes;
const first = surveys[0];
const stamp = Date.now().toString(36).toUpperCase();
const passing = withProductionReferences(createDemoWorkflow('audit1-provider')).productionTests;
const passingTest = (type: SurveyType): ProductionTest => ({
  ...passing[type], evidenceReference: `UJIAN-BUKTI-${stamp}`,
  ...(type === 'PCI' ? { pciManual: provider.state.productionTests.PCI.pciManual } : {}),
});
console.log(`paket ${PAKET}: survei ${surveys.join(', ')}; konfirmasi Tahap 1 ${provider.state.serverStage1Review?.konfirmasi.status}, Tahap 2 ${status(provider.state)}`);

await step('Prasyarat: konfirmasi Tahap 1 berlaku (stage2_allowed)', async () => {
  expect(provider.state.serverStage1Review?.konfirmasi.stage2_allowed === true, JSON.stringify(provider.state.serverStage1Review?.konfirmasi));
  for (const type of surveys) expect(evaluateProductionTest(type, passingTest(type)).passed, `nilai uji ${type} untuk journey tidak lulus evaluasi R28`);
});
await step('Penyedia mencatat uji yang gagal lalu "Catat uji gagal"', async () => {
  await save(provider, `Ubah uji produksi ${first}`, `${first} · Panjang uji`, putTest(first, { ...passingTest(first), trialKm: 1 }));
  expect(provider.state.productionTests[first].trialKm === 1, `trialKm ${provider.state.productionTests[first].trialKm}`);
  const key = productionFailureKey(provider.state, first);
  const before = provider.state.productionFailures?.[key]?.length ?? 0;
  await save(provider, 'Catat kegagalan uji produksi', key, s => recordProductionFailure(s, first, `UJIAN-GAGAL-${stamp}`, 'Uji otomatis: panjang uji kurang.'));
  expect((provider.state.productionFailures?.[key]?.length ?? 0) === before + 1, 'catatan uji gagal tidak terbaca ulang');
});
await step('Penyedia mengisi uji produksi lulus untuk semua survei paket', async () => {
  for (const type of surveys) {
    await save(provider, `Ubah uji produksi ${type}`, type, putTest(type, passingTest(type)));
    expect(evaluateProductionTest(type, provider.state.productionTests[type]).passed, `${type} tidak lulus setelah dibaca ulang`);
    expect(Boolean(provider.state.productionTestDates?.[type]), `tanggal uji ${type} kosong`);
  }
  expect(status(provider.state) === 'DRAFT', `status ${status(provider.state)}`);
});
await step('Versi uji basi ditolak (PT409)', async () => {
  const stale = { ...provider.state, serverStage2Production: { ...provider.state.serverStage2Production!, versions: { ...provider.state.serverStage2Production!.versions, [first]: 1 } } };
  const actions = serverActions(stale, putTest(first, { ...stale.productionTests[first], trialKm: 99 })(stale), answers);
  try { await runServerActions(PAKET!, actions!, provider.request); } catch (error) { expect(/409/.test(String(error)), String(error)); return; }
  throw new Error('server menerima versi basi');
});
await step('PIC tidak bisa mengubah uji produksi', async () => {
  try { await save(pic, `Ubah uji produksi ${first}`, first, putTest(first, { ...passingTest(first), trialKm: 50 })); }
  catch (error) { expect(/menolak|403/.test(String(error)), String(error)); return; }
  throw new Error('PIC berhasil mengubah uji produksi');
});
const submit = (note: string) => (s: OperationalWorkflowState) => ({ ...s, productionApproval: 'Diajukan' as const, productionSubmissionNote: note, productionApprovalNote: '' });
await step('Penyedia "Ajukan hasil validasi produksi" -> DIAJUKAN', async () => {
  await save(provider, 'Ajukan hasil validasi produksi', provider.state.project.packageName, submit(`Uji otomatis ${stamp}`));
  expect(status(provider.state) === 'DIAJUKAN' && provider.state.productionApproval === 'Diajukan', `status ${status(provider.state)}`);
  expect(provider.state.productionSubmissionNote === `Uji otomatis ${stamp}`, 'catatan pengajuan tidak tersimpan');
});
const decide = (decision: 'Perlu Revisi' | 'Disetujui', note: string, ba = '') => (s: OperationalWorkflowState) => ({
  ...s, productionApproval: decision, productionApprovalBa: decision === 'Disetujui' ? ba : s.productionApprovalBa, productionApprovalNote: note,
  bridgeInspectionPermit: decision === 'Disetujui' && s.project.surveyTypes.includes('Jembatan') ? true : s.bridgeInspectionPermit,
});
await step('PIC "Perlu Revisi" dengan alasan -> PERLU_REVISI', async () => {
  await reload(pic);
  expect(pic.state.productionApproval === 'Diajukan', `PIC melihat ${pic.state.productionApproval}`);
  await save(pic, 'Keputusan metode: Perlu Revisi', pic.state.project.packageName, decide('Perlu Revisi', 'Uji otomatis: lengkapi bukti seksi.'));
  expect(status(pic.state) === 'PERLU_REVISI' && pic.state.productionApprovalNote === 'Uji otomatis: lengkapi bukti seksi.', `status ${status(pic.state)}`);
});
await step('Penyedia memperbaiki uji dan mengajukan ulang', async () => {
  await reload(provider);
  expect(provider.state.productionApproval === 'Perlu Revisi', `Penyedia melihat ${provider.state.productionApproval}`);
  await save(provider, `Ubah uji produksi ${first}`, first, putTest(first, { ...passingTest(first), evidenceReference: `UJIAN-BUKTI-REVISI-${stamp}` }));
  expect(status(provider.state) === 'DRAFT', `setelah ubah: ${status(provider.state)}`);
  await save(provider, 'Ajukan hasil validasi produksi', provider.state.project.packageName, submit('Uji otomatis: bukti dilengkapi.'));
  expect(status(provider.state) === 'DIAJUKAN', `status ${status(provider.state)}`);
});
await step('PIC "Simpan catatan" tanpa mengubah keputusan', async () => {
  await reload(pic);
  await save(pic, 'Simpan catatan produksi', pic.state.project.id, s => ({ ...s, productionApprovalNote: 'Uji otomatis: sedang diperiksa.' }));
  expect(status(pic.state) === 'DIAJUKAN' && pic.state.productionApprovalNote === 'Uji otomatis: sedang diperiksa.', `status ${status(pic.state)}`);
});
await step('PIC "Disetujui" dengan nomor BA -> DISETUJUI, efektif, Dashboard Tahap 2 selesai', async () => {
  await save(pic, 'Keputusan metode: Disetujui', pic.state.project.packageName, decide('Disetujui', 'Uji otomatis: metode sesuai.', `BA-UJIAN-${stamp}`));
  expect(status(pic.state) === 'DISETUJUI' && pic.state.serverStage2Production?.efektif === true, JSON.stringify(pic.state.serverStage2Production));
  expect(pic.state.productionApprovalBa === `BA-UJIAN-${stamp}`, 'BA tidak tersimpan');
  const list = await pic.request<{ data: Array<{ paket_id: number; tahap: string }> }>('/paket-tahap');
  const row = list.data.find(item => String(item.paket_id) === PAKET);
  expect(Boolean(row) && row!.tahap !== 'Tahap 2' && row!.tahap !== 'Tahap 1' && row!.tahap !== 'Tahap 0', `Dashboard: ${row?.tahap}`);
});
await step('Penyedia mengubah uji setelah disetujui -> keputusan kembali Draft, BA dikosongkan', async () => {
  await reload(provider);
  await save(provider, `Ubah uji produksi ${first}`, first, putTest(first, { ...passingTest(first), evidenceReference: `UJIAN-BUKTI-AKHIR-${stamp}` }));
  expect(status(provider.state) === 'DRAFT' && provider.state.productionApprovalBa === '' && provider.state.productionApproval === 'Draft', JSON.stringify(provider.state.serverStage2Production));
});

console.log(failures ? `\n${failures} langkah gagal.` : '\nSemua langkah Tahap 2 lulus.');
process.exit(failures ? 1 : 0);
