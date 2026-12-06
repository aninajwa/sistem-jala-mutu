/**
 * Tahap 3B "Verifikasi dan Validasi Berkala" journey against the real backend, driven by the commits the R28 screen
 * makes (Stage3PeriodicWorkspace: schedule, period switch, protocols, consistency, submission, Balai review, BA) and the
 * wiring usePackageStore uses (serverActions + re-read). Forged Balai fields, edits after submission and stale versions
 * must be refused.
 *
 * Run: JM_PROVIDER_EMAIL/PASSWORD, JM_PIC_EMAIL/PASSWORD and JM_JOURNEY_PAKET_ID (a test package whose R28 Tahap 2
 * approval is effective and that has Tahap 3A records dated today) in env, backend on :5000 with
 * STAGE3B_R28_VERVAL_RPC=true, then npm run verify:server-stage3b
 * Each run moves the schedule so that a new period contains today and records a BA "UJIAN-BA-VERVAL-..." for it.
 * Never point it at a package someone is testing by hand.
 */
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { commitState } from '../src/workflow/stages/commitState';
import { workflowMutationError } from '../src/workflow/access/workflowMutationGuard';
import { blankPackageState } from '../src/workflow/packageStore';
import { applyCycleEdit } from '../src/workflow/cycleEdit';
import { switchWorkflowCyclePeriod } from '../src/workflow/cyclePeriodTransition';
import { PERIOD_SUBMISSION_ACTION, periodicSubmissionBlockers, submitPeriodicResults } from '../src/workflow/periodicSubmission';
import { periodicBaBlockers, recordPeriodicBa } from '../src/workflow/periodicDecision';
import { reviewSurvey } from '../src/workflow/periodicReview';
import { periodicSurveyTypes } from '../src/workflow/reviewReadiness';
import { periodRange } from '../src/workflow/stages/periodSchedule';
import { CYCLE_PROTOCOLS, CYCLE_SHARED_PROTOCOLS, type OperationalWorkflowState, type WorkflowRole } from '../src/workflow/model';
import { sourceDocument, sourceDocumentKey } from '../src/workflow/sourceDocumentModel';
import { writeLocal } from '../src/workflow/repository/localPersistence';
import type { ApiRequest } from '../src/pages/serverPreparation';
import { serverPackagesToWorkflows } from '../src/pages/serverPackages';
import { loadServerWorkflow, runServerActions, serverActions } from '../src/pages/serverWorkflow';
import { browserAnswerStore } from '../src/pages/serverStage1Review';
import { fillSourceForm } from './fillSourceForm';

// One in-memory localStorage, like one browser: form answers and the chosen period live there.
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

const SELECTION = '/verification:Verval 14 hari';
let eventNo = 0;
async function save(session: Session, activity: string, object: string, update: (s: OperationalWorkflowState) => OperationalWorkflowState) {
  const previous = { ...session.state, role: session.role };
  const committed = commitState(previous, update, activity, object, `EVT-JOURNEY3B-${++eventNo}`, SELECTION);
  if (committed.error !== undefined) throw new Error(`Layar R28 menolak: ${committed.error}`);
  const proposed = committed.state;
  if (proposed === previous) throw new Error('R28 updater tidak mengubah apa pun.');
  const violation = workflowMutationError(previous, proposed, session.role);
  if (violation) throw new Error(`Guard R28 menolak: ${violation}`);
  const actions = serverActions(previous, proposed, answers);
  if (!actions) throw new Error(`Aksi belum tersambung ke server (serverActions = null; verval ${Boolean(previous.serverVerval)}, periode ${previous.activeCyclePeriod}->${proposed.activeCyclePeriod}, jadwal ${previous.project.surveyStartDate}->${proposed.project.surveyStartDate}).`);
  await runServerActions(PAKET!, actions, session.request);
  session.state = await loadServerWorkflow(previous, undefined, session.request, answers);
}
/** What usePackageStore.saveToServer does for an update without a journal entry (R28 period switch via onUpdate). */
async function update(session: Session, change: (s: OperationalWorkflowState) => OperationalWorkflowState) {
  const previous = { ...session.state, role: session.role };
  const proposed = change(previous);
  const violation = workflowMutationError(previous, proposed, session.role);
  if (violation) throw new Error(`Guard R28 menolak: ${violation}`);
  const actions = serverActions(previous, proposed, answers);
  if (!actions) throw new Error(`Aksi belum tersambung ke server (serverActions = null; verval ${Boolean(previous.serverVerval)}, periode ${previous.activeCyclePeriod}->${proposed.activeCyclePeriod}, jadwal ${previous.project.surveyStartDate}->${proposed.project.surveyStartDate}).`);
  await runServerActions(PAKET!, actions, session.request);
  session.state = await loadServerWorkflow(previous, undefined, session.request, answers);
}
/** Sends a forged change straight to the server (what a modified browser could do). */
async function forged(session: Session, patch: Partial<OperationalWorkflowState['cycle']>, pattern: RegExp) {
  const previous = { ...session.state, role: session.role };
  const actions = serverActions(previous, { ...previous, cycle: { ...previous.cycle, ...patch } }, answers);
  try { await runServerActions(PAKET!, actions!, session.request); } catch (error) { expect(pattern.test(String(error)), String(error)); return; }
  throw new Error('server menerima perubahan yang seharusnya ditolak');
}

let failures = 0;
async function step(name: string, run: () => Promise<void>) {
  try { await run(); console.log(`ok   ${name}`); }
  catch (error) { failures++; console.log(`FAIL ${name}\n     ${error instanceof Error ? error.message : error}`); }
}
function expect(condition: boolean, message: string) { if (!condition) throw new Error(message); }
const addDays = (date: string, days: number) => { const d = new Date(date + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };

const provider = await open('Penyedia Jasa / Ketua Tim', await login('JM_PROVIDER_EMAIL', 'JM_PROVIDER_PASSWORD'));
const pic = await open('PIC Balai / Pengguna Jasa', await login('JM_PIC_EMAIL', 'JM_PIC_PASSWORD'));
const stamp = Date.now().toString(36).toUpperCase();
const today = provider.state.simulationDate;
const existing = provider.state.serverVerval ? Object.keys(provider.state.serverVerval.versions).length : 0;
const period = existing + 1;
// The schedule starts so that the new period (period `existing + 1`) holds today and the Tahap 3A records of today.
const mulai = addDays(today, -14 * existing - 3), selesai = addDays(mulai, 14 * period + 30);
const BA = `UJIAN-BA-VERVAL-${stamp}`;
console.log(`paket ${PAKET}: ${existing} periode tersimpan, periode uji ${period}, jadwal ${mulai}..${selesai}, hari ini ${today}`);

const fillForms = (session: Session, phases: string[]) => {
  const range = periodRange(PAKET!, period, session.state.project.surveyStartDate, session.state.project.surveyEndDate);
  const scope = period === 1 ? PAKET! : `${PAKET}::period-${period}`;
  for (const type of periodicSurveyTypes(session.state)) for (const phase of phases) {
    const document = sourceDocument(type, phase, session.state.productionTests.PCI.pciManual !== false);
    if (!document) throw new Error(`Form ${type}/${phase} tidak ada`);
    writeLocal(sourceDocumentKey(scope, document.id), fillSourceForm(document, { ...session.state.project, periodStart: range.start, periodEnd: range.end }));
  }
};

await step('Penyedia "Lengkapi jadwal survei" dan pindah ke periode uji', async () => {
  if (provider.state.project.surveyStartDate !== mulai || provider.state.project.surveyEndDate !== selesai)
    await save(provider, 'Lengkapi jadwal survei', 'Jadwal paket', s => ({ ...s, project: { ...s.project, surveyStartDate: mulai, surveyEndDate: selesai } }));
  expect(provider.state.project.surveyStartDate === mulai && provider.state.project.surveyEndDate === selesai, JSON.stringify(provider.state.project));
  if ((provider.state.activeCyclePeriod ?? 1) !== period) {
    await update(provider, s => switchWorkflowCyclePeriod(s, period));
  }
  expect(provider.state.activeCyclePeriod === period, `periode aktif ${provider.state.activeCyclePeriod}`);
  expect(provider.state.cycle.certificateId === '' && !provider.state.cycle.periodCompleted, 'periode baru tidak kosong');
});
await step('Penyedia mengisi Konsistensi, V&V Internal, protokol dan hasil konsistensi -> tersimpan dengan versi', async () => {
  fillForms(provider, ['consistency', 'internal']);
  const types = periodicSurveyTypes(provider.state);
  const protocols = [...types.flatMap(type => CYCLE_PROTOCOLS[type].map(p => `${type} · ${p}`)), ...CYCLE_SHARED_PROTOCOLS];
  await save(provider, 'Checklist protokol verval', provider.state.project.packageName, s => applyCycleEdit(s, { checkedProtocols: Object.fromEntries(protocols.map(p => [p, true])) }));
  expect(provider.state.serverVerval?.versions[period] === 1, `versi ${provider.state.serverVerval?.versions[period]}`);
  await save(provider, 'Catat IRI CV verval', provider.state.project.packageName, s => applyCycleEdit(s, { iriCoefficientVariation: 3.2, reRatingStatus: 'Sesuai', consistency: 'Konsisten' }));
  expect(provider.state.cycle.iriCoefficientVariation === 3.2 && provider.state.cycle.reRatingStatus === 'Sesuai', JSON.stringify(provider.state.cycle));
  expect(provider.state.serverVerval?.versions[period] === 2, `versi ${provider.state.serverVerval?.versions[period]}`);
  expect(Object.keys(provider.state.serverVerval?.answers[period] ?? {}).length === types.length * 2, 'jawaban form tidak tersimpan');
});
await step('Penyedia tidak bisa mengisi keputusan Balai (BA palsu ditolak server)', async () => {
  await forged(provider, { certificateId: `PALSU-${stamp}` }, /403|tidak berwenang/);
});
await step('Penyedia "Serahkan hasil periode kepada Balai" -> DIAJUKAN', async () => {
  const blockers = periodicSubmissionBlockers(provider.state);
  expect(blockers.length === 0, `R28 belum mengizinkan penyerahan: ${blockers.join(' | ')}`);
  await save(provider, PERIOD_SUBMISSION_ACTION, provider.state.project.packageName, submitPeriodicResults);
  expect(provider.state.cycle.periodCompleted && provider.state.serverVerval?.statuses[period] === 'DIAJUKAN', provider.state.serverVerval?.statuses[period] ?? '');
  expect((provider.state.cycle.submittedRecordIds ?? []).length > 0, 'tidak ada rekaman yang diserahkan');
});
await step('Setelah diserahkan, Penyedia tidak bisa mengubah periode', async () => {
  await forged(provider, { iriCoefficientVariation: 1 }, /409|422|400|diserahkan/);
});
await step('PIC: Pemeriksaan Bersama dan review Sesuai; versi basi ditolak', async () => {
  await reload(pic);
  expect(pic.state.activeCyclePeriod === period && pic.state.cycle.periodCompleted, `PIC periode ${pic.state.activeCyclePeriod}, diserahkan ${pic.state.cycle.periodCompleted}`);
  fillForms(pic, ['periodic14']);
  const types = periodicSurveyTypes(pic.state);
  for (const type of types) {
    await save(pic, 'Catat pemeriksaan Pengguna Jasa dan bukti akhir periode', pic.state.project.packageName,
      s => applyCycleEdit(s, reviewSurvey(s.cycle, type, { userReview: 'Sesuai', userReviewNote: `UJIAN review ${stamp}` }, s.simulationDate, types)));
  }
  expect(types.every(type => pic.state.cycle.surveyReviews?.[type]?.decision === 'Sesuai'), JSON.stringify(pic.state.cycle.surveyReviews));
  const stale = { ...pic.state, serverVerval: { ...pic.state.serverVerval!, versions: { ...pic.state.serverVerval!.versions, [period]: 1 } } };
  const actions = serverActions(stale, { ...stale, cycle: { ...stale.cycle, userReviewNote: 'basi' } }, answers);
  try { await runServerActions(PAKET!, actions!, pic.request); } catch (error) { expect(/409/.test(String(error)), String(error)); return; }
  throw new Error('server menerima versi basi');
});
await step('PIC: bukti uji lokasi akhir, alat tidak berubah, validasi periode akhir', async () => {
  // R28 Tahap 5 starts only with this evidence (fieldReadiness); it is locked once the BA is recorded.
  await save(pic, 'Catat pemeriksaan Pengguna Jasa dan bukti akhir periode', pic.state.project.packageName,
    s => applyCycleEdit(s, { finalValidationLocation: `UJIAN-LOKASI-AKHIR-${stamp}`, finalToolUnchanged: true }));
  await save(pic, 'Validasi akhir periode', pic.state.project.packageName, s => applyCycleEdit(s, { finalPeriodValidation: true }));
  expect(pic.state.cycle.finalPeriodValidation && pic.state.cycle.finalToolUnchanged === true, 'bukti akhir periode tidak tersimpan');
});
await step('PIC "Catat BA verval Balai 14 hari" -> DITERIMA', async () => {
  const blockers = periodicBaBlockers(pic.state, BA);
  expect(blockers.length === 0, `R28 belum mengizinkan BA: ${blockers.join(' | ')}`);
  await save(pic, 'Catat BA verval Balai 14 hari', BA, s => recordPeriodicBa(s, BA));
  expect(pic.state.cycle.certificateId === BA && pic.state.serverVerval?.statuses[period] === 'DITERIMA', `${pic.state.cycle.certificateId} ${pic.state.serverVerval?.statuses[period]}`);
  await reload(provider);
  expect(provider.state.cycle.certificateId === BA, 'Penyedia tidak melihat BA');
});
await step('Dashboard membaca siklus verval yang diterima', async () => {
  const list = await provider.request<{ data: Array<{ paket_id: number; tahap: string }> }>('/paket-tahap');
  const row = list.data.find(item => String(item.paket_id) === PAKET);
  console.log(`     Dashboard: ${row?.tahap}`);
  expect(Boolean(row) && !['Tahap 0', 'Tahap 1', 'Tahap 2', 'Tahap 3A'].includes(row!.tahap), `Dashboard: ${row?.tahap}`);
});

console.log(failures ? `\n${failures} langkah gagal.` : '\nSemua langkah Tahap 3B lulus.');
process.exit(failures ? 1 : 0);
