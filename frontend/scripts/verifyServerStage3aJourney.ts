/**
 * Tahap 3A "Survei harian" journey against the real backend, driven by the commit the R28 screen makes
 * (Stage3DailyWorkspace saveRecord -> recordDailyChange) and the wiring usePackageStore uses (serverActions + re-read):
 * Penyedia records a day, edits it; stale version, "Survei Ulang" without a reason and a future date are refused;
 * PIC reads it and cannot add one; Dashboard moves past Tahap 3A.
 *
 * Run: JM_PROVIDER_EMAIL/PASSWORD, JM_PIC_EMAIL/PASSWORD and JM_JOURNEY_PAKET_ID (a test package whose R28 Tahap 2
 * approval is effective and that has a road in lokasi_pekerjaan) in env, backend on :5000 with
 * STAGE3A_R28_HARIAN_RPC=true, then npm run verify:server-stage3a
 * It adds sesi_survei rows (rawValue "UJIAN-...") to that package. Never point it at a package someone is testing by hand.
 */
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import { commitState } from '../src/workflow/stages/commitState';
import { workflowMutationError } from '../src/workflow/access/workflowMutationGuard';
import { blankPackageState } from '../src/workflow/packageStore';
import { recordDailyChange } from '../src/workflow/workflowRevisions';
import { dailyChecks, dailyFields, evaluateDailySurvey } from '../src/workflow/surveyStandards';
import { evaluateStageGate } from '../src/workflow/workflowGate';
import { calibrationReady, effectiveProductionApproval, pendingQualityCases } from '../src/workflow/productionReadiness';
import { calibrationReviewIsSuitable } from '../src/workflow/calibrationReview';
import { evaluateProductionTest } from '../src/workflow/model';
import type { DailySurveyRecord, OperationalWorkflowState, WorkflowRole } from '../src/workflow/model';
import type { ApiRequest } from '../src/pages/serverPreparation';
import { serverPackagesToWorkflows } from '../src/pages/serverPackages';
import { loadServerWorkflow, runServerActions, serverActions } from '../src/pages/serverWorkflow';
import { browserAnswerStore } from '../src/pages/serverStage1Review';

// The R28 calibration signature reads the form answers from localStorage, as in the browser.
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
  // Same starting state as the app: a server package (today's date), then the wired stages.
  const base = serverPackagesToWorkflows([{ paket_id: Number(PAKET), nama_paket: 'journey' }], [], role)[PAKET!];
  return { role, request, state: await loadServerWorkflow(base ?? blankPackageState(), undefined, request, answers) };
}
const reload = async (session: Session) => { session.state = await loadServerWorkflow(session.state, undefined, session.request, answers); };

let eventNo = 0;
async function save(session: Session, activity: string, object: string, update: (s: OperationalWorkflowState) => OperationalWorkflowState) {
  const previous = { ...session.state, role: session.role };
  const committed = commitState(previous, update, activity, object, `EVT-JOURNEY3A-${++eventNo}`, '/entry:Survei harian');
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
async function rejected(session: Session, record: DailySurveyRecord, pattern: RegExp) {
  const previous = session.state;
  const actions = serverActions(previous, recordDailyChange(previous, record), answers);
  try { await runServerActions(PAKET!, actions!, session.request); } catch (error) { expect(pattern.test(String(error)), String(error)); return; }
  throw new Error('server menerima kegiatan yang seharusnya ditolak');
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
const type = provider.state.project.surveyTypes[0];
const road = provider.state.project.routes[0];
const today = provider.state.simulationDate;
console.log(`paket ${PAKET}: survei ${type}, ruas "${road}", tanggal kerja ${today}, Tahap 2 ${provider.state.serverStage2Production?.status} (efektif ${provider.state.serverStage2Production?.efektif}), ${provider.state.dailyRecords.length} sesi`);

/** The record Stage3DailyWorkspace builds: every technical field and daily check of the survey filled in. */
function newRecord(): DailySurveyRecord {
  const draft: DailySurveyRecord = {
    id: `HARIAN-${stamp}`, date: today, time: '08:00', surveyType: type, road, lengthKm: 2.5, trafficDurationMinutes: 0, lane: 'Lajur 1',
    direction: 'Normal', weather: 'Cerah', surfaceDry: true, glareFree: true, speedAndLaneCompliant: true, tool: 'Profilometer Laser',
    operator: 'UJIAN - Personel otomatis', driver: 'UJIAN - Pengemudi', poi: `UJIAN POI ${stamp}`, disturbances: '', eventNotes: '',
    dailyToolCheck: {}, rawValue: `UJIAN-RAW-${stamp}`, cleanedValue: `UJIAN-RAW-${stamp}`, cleaningReason: '', state: 'Tercatat', technicalData: {},
  };
  const numbers: Record<string, string> = { longitude: '106.8', latitude: '-6.2', crew: '3', targetSpeed: '40', actualSpeed: '40', warmup: '20' };
  for (const field of dailyFields(draft)) {
    draft.technicalData![field.key] = field.options ? field.options[0] : field.numeric ? numbers[field.key] ?? '1' : `UJIAN-${field.key}`;
  }
  draft.dailyToolCheck = Object.fromEntries(dailyChecks(draft).map(key => [key, true]));
  return draft;
}
const mine = (s: OperationalWorkflowState) => s.dailyRecords.find(record => record.rawValue === `UJIAN-RAW-${stamp}`);

await step('Prasyarat: Tahap 2 R28 efektif, ruas paket terbaca, tanggal kerja = hari ini', async () => {
  expect(provider.state.serverStage2Production?.efektif === true, JSON.stringify(provider.state.serverStage2Production));
  expect(Boolean(road), 'ruas paket kosong');
  const s = provider.state;
  expect(evaluateStageGate(s, 'Tahap 2').readyToComplete, `gerbang Tahap 2 lokal belum lulus: persiapan ${s.project.preparation.reportApproval}, kalibrasi ${calibrationReady(s)}, persetujuan ${s.productionApproval}/BA "${s.productionApprovalBa}", efektif lokal ${effectiveProductionApproval(s)}, review kalibrasi ${s.project.surveyTypes.map(t => calibrationReviewIsSuitable(s, t))}, uji produksi ${s.project.surveyTypes.map(t => JSON.stringify(evaluateProductionTest(t, s.productionTests[t])))}, kasus terbuka ${pendingQualityCases(s).length}`);
  expect(today !== '2027-06-10', `tanggal kerja masih tanggal simulasi ${today}`);
  const errors = evaluateDailySurvey(newRecord(), provider.state.dailyRecords);
  expect(errors.length === 0, `isian journey belum lulus pemeriksaan R28: ${errors.join(' | ')}`);
});
await step('Penyedia "Simpan kegiatan" -> sesi baru di server dengan isian R28', async () => {
  const before = provider.state.dailyRecords.length;
  const record = newRecord();
  await save(provider, 'Catat survei harian', record.id, s => recordDailyChange(s, record));
  const saved = mine(provider.state);
  expect(Boolean(saved) && provider.state.dailyRecords.length === before + 1, 'kegiatan tidak terbaca ulang');
  expect(/^SESI-\d+$/.test(saved!.id), `id ${saved!.id}`);
  expect(saved!.poi === record.poi && saved!.road === road && saved!.date === today && saved!.time === '08:00', JSON.stringify(saved));
  expect(isDeepStrictEqual(saved!.technicalData, record.technicalData), `data teknis berubah: ${JSON.stringify(saved!.technicalData)}`);
  expect(Object.values(saved!.dailyToolCheck).every(Boolean), 'cek alat harian hilang');
  expect(provider.state.serverDaily?.versions[saved!.id] === 1, `versi ${provider.state.serverDaily?.versions[saved!.id]}`);
});
await step('Penyedia "Simpan perubahan" -> versi naik', async () => {
  const saved = mine(provider.state)!;
  await save(provider, 'Catat survei harian', saved.id, s => recordDailyChange(s, { ...saved, lengthKm: 3.75, disturbances: 'UJIAN - lalu lintas padat' }));
  const after = mine(provider.state)!;
  expect(after.lengthKm === 3.75 && after.disturbances === 'UJIAN - lalu lintas padat', JSON.stringify(after));
  expect(provider.state.serverDaily?.versions[saved.id] === 2, `versi ${provider.state.serverDaily?.versions[saved.id]}`);
});
await step('Versi basi ditolak (PT409)', async () => {
  const saved = mine(provider.state)!;
  const stale = { ...provider.state, serverDaily: { versions: { ...provider.state.serverDaily!.versions, [saved.id]: 1 } } };
  const actions = serverActions(stale, recordDailyChange(stale, { ...saved, lengthKm: 9 }), answers);
  try { await runServerActions(PAKET!, actions!, provider.request); } catch (error) { expect(/409/.test(String(error)), String(error)); return; }
  throw new Error('server menerima versi basi');
});
await step('Server menolak "Survei Ulang" tanpa alasan dan tanggal di masa depan', async () => {
  await rejected(provider, { ...newRecord(), id: `HARIAN-ULANG-${stamp}`, state: 'Survei Ulang', eventNotes: '' }, /400|alasan/);
  await rejected(provider, { ...newRecord(), id: `HARIAN-DEPAN-${stamp}`, date: '2099-01-01' }, /400|masa depan/);
});
await step('PIC melihat kegiatan dan tidak bisa mencatat kegiatan', async () => {
  await reload(pic);
  expect(Boolean(mine(pic.state)), 'PIC tidak melihat kegiatan');
  try { await save(pic, 'Catat survei harian', 'pic', s => recordDailyChange(s, { ...newRecord(), id: `HARIAN-PIC-${stamp}` })); }
  catch (error) { expect(/menolak|403/.test(String(error)), String(error)); return; }
  throw new Error('PIC berhasil mencatat kegiatan');
});
await step('Dashboard: paket sudah melewati Tahap 3A', async () => {
  const list = await provider.request<{ data: Array<{ paket_id: number; tahap: string }> }>('/paket-tahap');
  const row = list.data.find(item => String(item.paket_id) === PAKET);
  expect(Boolean(row) && !['Tahap 0', 'Tahap 1', 'Tahap 2', 'Tahap 3A'].includes(row!.tahap), `Dashboard: ${row?.tahap}`);
});

console.log(failures ? `\n${failures} langkah gagal.` : '\nSemua langkah Tahap 3A lulus.');
process.exit(failures ? 1 : 0);
