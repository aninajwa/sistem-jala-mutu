/**
 * Tahap 4 "Penyiapan data & gerbang RNI/LRS" journey against the real backend, driven by the commits the R28 screen
 * makes (Stage4DataPreparationWorkspace updateSubmission -> applySubmissionEdit) and the wiring usePackageStore uses
 * (serverActions + re-read): Penyedia prepares the data package, LRS gate and quality documents; PIC fills the V&V
 * bertahap form and review. Cross-role writes, VALID, readiness confirmation without a passed Audit Tingkat 1
 * (checked by the server) and stale versions must be refused.
 *
 * Run: JM_PROVIDER_EMAIL/PASSWORD, JM_PIC_EMAIL/PASSWORD and JM_JOURNEY_PAKET_ID (a test package whose R28 Tahap 2
 * approval is effective) in env, backend on :5000 with STAGE4_R28_PENYERAHAN_RPC=true, then npm run verify:server-stage4
 * It overwrites the Tahap 4 data of that package ("UJIAN-..." references). Never point it at a package someone is testing by hand.
 */
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { commitState } from '../src/workflow/stages/commitState';
import { workflowMutationError } from '../src/workflow/access/workflowMutationGuard';
import { blankPackageState } from '../src/workflow/packageStore';
import { applySubmissionEdit } from '../src/workflow/submissionEdit';
import { evaluateSubmissionReadiness } from '../src/workflow/submissionReadiness';
import { evaluateLrsGate, SUBMISSION_DOCUMENTS, type OperationalWorkflowState, type SubmissionState, type WorkflowRole } from '../src/workflow/model';
import { sourceDocument, sourceDocumentKey } from '../src/workflow/sourceDocumentModel';
import { localPersistence, writeLocal } from '../src/workflow/repository/localPersistence';
import { stagedSurveyReviewMode } from '../src/workflow/stagedReviewPolicy';
import { sourceInspectionStatus } from '../src/workflow/repository/sourceChecklistRepository';
import type { ApiRequest } from '../src/pages/serverPreparation';
import { serverPackagesToWorkflows } from '../src/pages/serverPackages';
import { loadServerWorkflow, runServerActions, serverActions } from '../src/pages/serverWorkflow';
import { runSubmissionActions, stagedFormActions } from '../src/pages/serverStage4Submission';
import { browserAnswerStore } from '../src/pages/serverStage1Review';
import { fillSourceForm } from './fillSourceForm';

// One in-memory localStorage, like one browser: the staged form answers live there.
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

const SELECTION = '/entry:Gerbang RNI/LRS';
let eventNo = 0;
async function save(session: Session, activity: string, patch: Partial<SubmissionState>) {
  const previous = { ...session.state, role: session.role };
  const committed = commitState(previous, s => applySubmissionEdit(s, patch), activity, previous.project.packageName, `EVT-JOURNEY4-${++eventNo}`, SELECTION);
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
/** Sends a forged submission straight to the server (what a modified browser could do). */
async function forged(session: Session, patch: Partial<SubmissionState>, pattern: RegExp, version = session.state.serverSubmission!.version) {
  const meta = session.state.serverSubmission!;
  const data = { ...Object.fromEntries(meta.fields.map(key => [key, session.state.submission[key as keyof SubmissionState]])), ...patch };
  try { await runSubmissionActions(PAKET!, [{ expected_version: version, data, jawaban: meta.answers }], session.request); }
  catch (error) { expect(pattern.test(String(error)), String(error)); return; }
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
console.log(`paket ${PAKET}: data Tahap 4 versi ${provider.state.serverSubmission?.version}, survei ${provider.state.project.surveyTypes.join(', ')}`);

await step('Penyedia menyiapkan paket data dan gerbang RNI/LRS -> tersimpan dan gerbang lulus', async () => {
  const before = provider.state.serverSubmission!.version;
  await save(provider, 'Catat referensi data sumber', {
    rawFileName: `UJIAN-RAW-${stamp}.zip`, cleanedFileName: `UJIAN-CLEAN-${stamp}.zip`, videoLink: `UJIAN-VIDEO-${stamp}`,
    routeLengthDeviation: 12, geometryFormat: 'GeoJSON', topologyErrors: 0, rniValidatedDate: addDays(today, -10),
    stationingConsistent: true, coordinatesBoundToLrs: true, formatGlossaryCompliant: true, rawSeparated: true, cleanedSeparated: true,
  });
  await save(provider, 'Periksa dokumen mutu', { requiredDocuments: Object.fromEntries(SUBMISSION_DOCUMENTS.map(item => [item, true])) });
  const s = provider.state.submission;
  expect(s.rawFileName === `UJIAN-RAW-${stamp}.zip` && s.geometryFormat === 'GeoJSON' && s.validationStatus === 'Draft', JSON.stringify(s));
  expect(provider.state.serverSubmission!.version === before + 2, `versi ${before} -> ${provider.state.serverSubmission!.version}`);
  const gate = evaluateLrsGate(s, today);
  expect(gate.passed, gate.checks.filter(c => !c.pass).map(c => `${c.label}: ${c.actual}`).join(' | '));
});
await step('Penyedia tidak bisa mengisi review V&V bertahap, VALID atau konfirmasi kesiapan', async () => {
  await forged(provider, { stagedReviews: { IRI: { decision: 'Sesuai', note: 'palsu', reviewedAt: today } } }, /403|tidak berwenang/);
  await forged(provider, { validationStatus: 'VALID' }, /403|sistem sumber/);
  // Tahap 4 data just changed, so Audit Tingkat 1 is not passed (or is under review): the server refuses readiness.
  await forged(provider, { localReadinessConfirmed: true }, /4\d\d|Audit Tingkat 1/);
});
const pciManual = (state: OperationalWorkflowState) => state.productionTests.PCI.pciManual !== false;
const stagedDone = (state: OperationalWorkflowState) => state.project.surveyTypes.every(type =>
  stagedSurveyReviewMode(type, pciManual(state)) === 'source-form'
    ? sourceInspectionStatus(PAKET!, type, 'staged', pciManual(state), state.project).complete
    : state.submission.stagedReviews?.[type]?.decision === 'Sesuai');
await step('PIC mengisi form V&V bertahap (tersimpan otomatis) atau review Sesuai; tidak bisa mengubah data Penyedia', async () => {
  await reload(pic);
  expect(pic.state.submission.rawFileName === `UJIAN-RAW-${stamp}.zip`, 'PIC tidak melihat data Penyedia');
  for (const type of pic.state.project.surveyTypes) {
    const document = sourceDocument(type, 'staged', pciManual(pic.state));
    if (document) {
      // R28 keeps this form in the browser; usePackageStore saves it on SOURCE_FORM_CHANGED via stagedFormActions.
      writeLocal(sourceDocumentKey(PAKET!, document.id), fillSourceForm(document, pic.state.project));
      const actions = stagedFormActions({ ...pic.state, role: pic.role });
      // null: the server already holds these answers (a rerun fills the same form).
      if (actions) { await runSubmissionActions(PAKET!, actions, pic.request); await reload(pic); }
      expect(Boolean(pic.state.serverSubmission!.answers[`${type}:staged`]), `form ${type} tidak tersimpan di server`);
      continue;
    }
    const review = pic.state.submission.stagedReviews?.[type] ?? { decision: 'Belum Diperiksa' as const, note: '', reviewedAt: '' };
    await save(pic, `Review V&V bertahap ${type}`, { stagedReviews: { ...(pic.state.submission.stagedReviews ?? {}), [type]: { ...review, decision: 'Sesuai', note: `UJIAN ${stamp}`, reviewedAt: today } } });
  }
  expect(stagedDone(pic.state), 'V&V bertahap PIC belum lengkap');
  expect(stagedFormActions({ ...pic.state, role: pic.role }) === null, 'form masih berbeda dari server setelah disimpan');
  await forged(pic, { rawFileName: 'PALSU.zip' }, /403|tidak berwenang/);
});
await step('Versi basi ditolak (PT409)', async () => {
  await reload(provider);
  await forged(provider, { videoLink: 'basi' }, /409/, provider.state.serverSubmission!.version - 1);
});
await step('Kesiapan penyerahan belum siap tanpa Audit Tingkat 1 yang lulus', async () => {
  // Another browser: drop the local staged forms so only the server copy can fill them.
  for (const type of provider.state.project.surveyTypes) {
    const document = sourceDocument(type, 'staged', pciManual(provider.state));
    if (document) { localPersistence.removeItem(sourceDocumentKey(PAKET!, document.id)); localPersistence.removeItem(`${sourceDocumentKey(PAKET!, document.id)}:server-versi`); }
  }
  await reload(provider);
  const readiness = evaluateSubmissionReadiness(provider.state);
  expect(!readiness.ready, 'penyerahan siap tanpa audit');
  expect(evaluateLrsGate(provider.state.submission, today).passed, 'gerbang RNI/LRS tidak lulus setelah dibaca ulang');
  expect(stagedDone(provider.state), 'V&V bertahap PIC tidak terbaca Penyedia');
  console.log(`     Audit Tingkat 1: ${provider.state.audits[0]?.status} ${provider.state.audits[0]?.requiresReview ? '(perlu diperiksa ulang)' : ''}`);
});

console.log(failures ? `\n${failures} langkah gagal.` : '\nSemua langkah Tahap 4 lulus.');
process.exit(failures ? 1 : 0);
