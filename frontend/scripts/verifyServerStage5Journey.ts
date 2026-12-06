/**
 * Tahap 5 "Audit tingkat 1-2" journey against the real backend, driven by the commits the R28 screen makes
 * (Stage5AuditWorkspace makeSamples / patchAudit / clarification response) and the wiring usePackageStore uses
 * (serverActions + re-read, audit form sync): Penyedia runs Audit Tingkat 1, confirms Tahap 4 readiness and records the
 * handover reference; PIC runs Audit Tingkat 2 with a clarification the Penyedia answers. Cross-role writes, Tingkat 3,
 * Ditolak and stale versions must be refused; a Tahap 4 data change puts the audits under review.
 *
 * Run: JM_PROVIDER_EMAIL/PASSWORD, JM_PIC_EMAIL/PASSWORD and JM_JOURNEY_PAKET_ID (a test package that passed the Tahap 4
 * journey: data prepared, LRS gate passed, staged review done) in env, backend on :5000 with STAGE5_R28_AUDIT_RPC=true,
 * then npm run verify:server-stage5. It overwrites the Tahap 5 data of that package ("UJIAN-..." references).
 */
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { commitState } from '../src/workflow/stages/commitState';
import { workflowMutationError } from '../src/workflow/access/workflowMutationGuard';
import { blankPackageState } from '../src/workflow/packageStore';
import { applySubmissionEdit } from '../src/workflow/submissionEdit';
import { buildAuditSamplePlan } from '../src/workflow/auditSamplePlan';
import { auditChecksForScope } from '../src/workflow/auditChecklistPolicy';
import { requestAuditClarification, respondAuditClarification, CLARIFICATION_RESPONSE_ACTION } from '../src/workflow/auditClarification';
import { evaluateSubmissionReadiness } from '../src/workflow/submissionReadiness';
import { auditPackagePrepared, auditReviewEligibility } from '../src/workflow/auditReviewEligibility';
import { fieldReadiness } from '../src/workflow/flowRules';
import type { AuditLevel, OperationalWorkflowState, WorkflowRole } from '../src/workflow/model';
import { sourceDocument, sourceDocumentKey } from '../src/workflow/sourceDocumentModel';
import { writeLocal } from '../src/workflow/repository/localPersistence';
import type { ApiRequest } from '../src/pages/serverPreparation';
import { serverPackagesToWorkflows } from '../src/pages/serverPackages';
import { loadServerWorkflow, runServerActions, serverActions } from '../src/pages/serverWorkflow';
import { runSubmissionActions } from '../src/pages/serverStage4Submission';
import { auditFormActions, runAuditActions } from '../src/pages/serverStage5Audit';
import { dailyActions, runDailyActions } from '../src/pages/serverStage3Daily';
import { browserAnswerStore } from '../src/pages/serverStage1Review';
import { fillSourceForm } from './fillSourceForm';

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

let eventNo = 0;
/** One R28 commit through the guard and the server wiring, then a re-read. */
async function save(session: Session, activity: string, object: string, selection: string, update: (s: OperationalWorkflowState) => OperationalWorkflowState) {
  await reload(session);
  const previous = { ...session.state, role: session.role };
  const committed = commitState(previous, update, activity, object, `EVT-JOURNEY5-${++eventNo}`, selection);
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
const AUDIT = '/verification:Audit tingkat 1–3', TAHAP4 = '/entry:Gerbang RNI/LRS';
const setLevel = (level: 1 | 2, patch: Partial<AuditLevel>) => (s: OperationalWorkflowState) =>
  ({ ...s, audits: s.audits.map(a => a.level === level ? { ...a, ...patch } : a) as OperationalWorkflowState['audits'] });

/** makeSamples of Stage5AuditWorkspace for Tingkat 1/2. */
function samples(s: OperationalWorkflowState, level: 1 | 2) {
  const plan = buildAuditSamplePlan({ packageId: s.project.id, auditLevel: level, surveyTypes: s.project.surveyTypes, routes: s.project.routes, records: s.dailyRecords });
  if (plan.issues.length || !plan.sampleUnits.length) throw new Error(`Sampel audit tidak dapat dibuat: ${plan.issues.join(' ') || 'tidak ada unit'}`);
  return setLevel(level, {
    requiresReview: false, reviewReason: '', status: 'Dalam Review', sampleIds: [...new Set(plan.sampleIds)], sampleUnits: plan.sampleUnits,
    samplingCoverage: Object.fromEntries(Object.entries(plan.coverage).map(([type, item]) => [type, item ? {
      sourceRecords: item.sourceCount, sampledSourceRecords: item.sampleCount, populationUnits: item.sourceUnits, sampledUnits: item.sampleUnits,
      populationKm: item.sourceKm || undefined, sampledKm: item.sampleKm || undefined, bridgeGroups: item.bridgeGroups } : undefined])) as AuditLevel['samplingCoverage'],
    reviewChecks: {}, baNumber: '', decisionNote: '',
  });
}
/** Fills the audit source form of a level, then the save usePackageStore makes on SOURCE_FORM_CHANGED. */
async function fillAuditForm(session: Session, level: 1 | 2) {
  for (const type of session.state.project.surveyTypes) {
    const document = sourceDocument(type, 'audit', session.state.productionTests.PCI.pciManual !== false);
    if (document) writeLocal(sourceDocumentKey(`${PAKET}::audit-${level}`, document.id), fillSourceForm(document, session.state.project));
  }
  const actions = auditFormActions({ ...session.state, role: session.role });
  // null: the server already holds these answers (a rerun fills the same form).
  if (actions) { await runAuditActions(PAKET!, actions, session.request); await reload(session); }
  expect(Object.keys(session.state.serverAudit!.answers[level] ?? {}).length > 0, 'form audit tidak tersimpan di server');
  expect(auditFormActions({ ...session.state, role: session.role }) === null, 'form audit masih berbeda dari server setelah disimpan');
}
/** Sends a forged audit level straight to the server (what a modified browser could do). */
async function forged(session: Session, level: 1 | 2 | 3, data: AuditLevel, pattern: RegExp, version?: number) {
  try { await runAuditActions(PAKET!, [{ tingkat: level as 1, expected_version: version ?? session.state.serverAudit!.versions[level] ?? 0, data, jawaban: session.state.serverAudit!.answers[level] ?? {} }], session.request); }
  catch (error) { expect(pattern.test(String(error)), String(error)); return; }
  throw new Error('server menerima perubahan yang seharusnya ditolak');
}
async function forgedSubmission(session: Session, patch: Record<string, unknown>, pattern: RegExp) {
  const meta = session.state.serverSubmission!;
  const data = { ...Object.fromEntries(meta.fields.map(key => [key, session.state.submission[key as keyof typeof session.state.submission]])), ...patch };
  try { await runSubmissionActions(PAKET!, [{ expected_version: meta.version, data, jawaban: meta.answers }], session.request); }
  catch (error) { expect(pattern.test(String(error)), String(error)); return; }
  throw new Error('server menerima perubahan Tahap 4 yang seharusnya ditolak');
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
console.log(`paket ${PAKET}: audit versi ${JSON.stringify(provider.state.serverAudit?.versions)}, rekaman harian ${provider.state.dailyRecords.length}`);

// Setup: Audit Tingkat 2 samples 5% of the length, so the source must list short segments (technicalData.auditUnits).
// R28 has no field for it (it comes from the source system); save it on one record per survey type through Tahap 3A.
await step('Setup: rekaman harian punya unit sampel per segmen (data sumber)', async () => {
  const prev = provider.state;
  const next = { ...prev, dailyRecords: prev.dailyRecords.map(record => {
    if (record.technicalData?.auditUnits || !(record.lengthKm > 0) || prev.dailyRecords.find(r => r.surveyType === record.surveyType) !== record) return record;
    const count = Math.max(2, Math.ceil(record.lengthKm / 0.1));
    const units = Array.from({ length: count }, (_, i) => ({ key: `UJIAN-SEG-${i + 1}`, unitType: 'segment', lengthKm: Number((record.lengthKm / count).toFixed(4)) }));
    return { ...record, technicalData: { ...(record.technicalData ?? {}), auditUnits: JSON.stringify(units) } };
  }) };
  const actions = dailyActions(prev, next);
  if (actions?.length) { await runDailyActions(PAKET!, actions, provider.request); await reload(provider); }
  expect(provider.state.project.surveyTypes.every(type => provider.state.dailyRecords.some(r => r.surveyType === type && r.technicalData?.auditUnits)), 'unit sampel tidak tersimpan');
});
// Setup for a rerun: a started audit blocks the Tahap 3B and Tahap 4 edits below in R28 (they would flag a level of
// another role), so each auditor puts its level back to "Belum Dimulai" first (Tingkat 2 history of clarifications stays).
async function resetLevel(session: Session, level: 1 | 2) {
  await reload(session);
  const current = session.state.audits[level - 1];
  if (current.status === 'Belum Dimulai') return;
  await runAuditActions(PAKET!, [{ tingkat: level, expected_version: session.state.serverAudit!.versions[level] ?? 0,
    data: { level, status: 'Belum Dimulai', sampleIds: [], decisionNote: '', baNumber: '', bridgeTrustScore: 0, ...(current.clarifications?.length ? { clarifications: current.clarifications } : {}) },
    jawaban: session.state.serverAudit!.answers[level] ?? {} }], session.request);
}
await step('Setup: Audit Tingkat 2 dan 1 kembali Belum Dimulai (ulang journey)', async () => {
  await resetLevel(pic, 2);
  await resetLevel(provider, 1);
  await reload(pic); await reload(provider);
});
// R28 starts an audit only when Tahap 3 is complete (fieldReadiness), including the Balai final-period evidence that is
// locked once the period has its BA. Without it, run npm run verify:server-stage3b first (after the reset above).
await reload(pic);
if (fieldReadiness(pic.state).length) {
  console.log(`FAIL Tahap 3 paket belum lengkap untuk audit: ${fieldReadiness(pic.state).join(' | ')}
     Jalankan npm run verify:server-stage3b lalu ulangi.`);
  process.exit(1);
}
await step('Penyedia: kesiapan Tahap 4 ditolak sebelum Audit Tingkat 1 lulus', async () => {
  // Start from a level 1 that has not passed (a rerun resets it with new samples below).
  await save(provider, 'Siapkan sampel audit tingkat 1', 'Tingkat 1', AUDIT, samples(provider.state, 1));
  expect(provider.state.audits[0].status === 'Dalam Review', provider.state.audits[0].status);
  await forgedSubmission(provider, { localReadinessConfirmed: true }, /55000|Audit Tingkat 1|4\d\d/);
  await forgedSubmission(provider, { reviewHandoverReference: 'UJIAN-SERAH' }, /55000|Audit Tingkat 1|4\d\d/);
});
await step('Penyedia: Audit Tingkat 1 (sampel, form, checklist, BA) -> Lulus', async () => {
  await fillAuditForm(provider, 1);
  const checks = Object.fromEntries(auditChecksForScope(1, provider.state.project.surveyTypes).map(key => [key, true]));
  await save(provider, 'Catat checklist pemeriksaan audit', 'Audit tingkat 1', AUDIT, setLevel(1, { reviewChecks: checks }));
  // patchAudit refuses Lulus when the start gate is not met.
  expect(auditReviewEligibility(provider.state, 1, auditPackagePrepared(provider.state)).canStart, `gerbang audit ${JSON.stringify(auditReviewEligibility(provider.state, 1, auditPackagePrepared(provider.state)))} ${fieldReadiness(provider.state).join(' | ')}`);
  await save(provider, 'Simpan keputusan audit tingkat 1', 'Audit tingkat 1', AUDIT,
    setLevel(1, { status: 'Lulus', requiresReview: false, reviewReason: '', baNumber: `UJIAN-BA-AUDIT1-${stamp}`, decisionNote: `UJIAN ${stamp}` }));
  const a = provider.state.audits[0];
  expect(a.status === 'Lulus' && a.baNumber === `UJIAN-BA-AUDIT1-${stamp}` && (a.sampleUnits?.length ?? 0) > 0, JSON.stringify({ status: a.status, ba: a.baNumber }));
});
await step('PIC tidak bisa mengubah Audit Tingkat 1; Audit Tingkat 2 menunggu referensi penyerahan', async () => {
  await reload(pic);
  await forged(pic, 1, { ...pic.state.audits[0], decisionNote: 'palsu' }, /403|kewenangan/);
  await forged(pic, 2, { ...pic.state.audits[1], status: 'Dalam Review' }, /55000|referensi penyerahan|4\d\d/);
});
await step('Penyedia: kesiapan lokal dan referensi penyerahan Tahap 4 tersimpan', async () => {
  await reload(provider);
  const readiness = evaluateSubmissionReadiness(provider.state);
  await save(provider, 'Konfirmasi kesiapan lokal Tahap 4', provider.state.project.packageName, TAHAP4, s => applySubmissionEdit(s, {
    targetSystems: readiness.requiredTargets?.length ? readiness.requiredTargets : ['SMD Jalan'], localReadinessConfirmed: true,
    validationMessage: 'Kesiapan lokal telah dicatat; menunggu validasi sistem sumber.' }));
  expect(provider.state.submission.localReadinessConfirmed === true, 'kesiapan tidak tersimpan');
  await save(provider, 'Catat referensi penyerahan pemeriksaan', provider.state.project.packageName, TAHAP4,
    s => applySubmissionEdit(s, { reviewHandoverReference: `UJIAN-SERAH-${stamp}` }));
  expect(provider.state.submission.reviewHandoverReference === `UJIAN-SERAH-${stamp}`, 'referensi tidak tersimpan');
});
await step('PIC: Audit Tingkat 2 sampel lalu klarifikasi; Penyedia menanggapi; Penyedia tidak bisa memutus', async () => {
  await save(pic, 'Siapkan sampel audit tingkat 2', 'Tingkat 2', AUDIT, samples(pic.state, 2));
  const note = `UJIAN klarifikasi ${stamp}`;
  await save(pic, 'Simpan keputusan audit tingkat 2', 'Audit tingkat 2', AUDIT, s => {
    const requests = requestAuditClarification(s, 2, note, `KLR-${stamp}`, new Date().toISOString());
    if (!requests) throw new Error(`R28 menolak permintaan klarifikasi: ${JSON.stringify(auditReviewEligibility(s, 2, auditPackagePrepared(s)))} ${JSON.stringify(fieldReadiness(s))}`);
    return setLevel(2, { status: 'Klarifikasi', decisionNote: note, clarifications: requests })(s);
  });
  expect(pic.state.audits[1].status === 'Klarifikasi', pic.state.audits[1].status);
  await reload(provider);
  await forged(provider, 2, { ...provider.state.audits[1], status: 'Lulus' }, /403|klarifikasi/);
  const at = new Date().toISOString();
  await save(provider, CLARIFICATION_RESPONSE_ACTION, 'Audit tingkat 2', AUDIT, s => {
    const answered = respondAuditClarification(s, 2, `KLR-${stamp}`, 'UJIAN tanggapan', `UJIAN-REF-${stamp}`, at);
    if (!answered) throw new Error('R28 menolak tanggapan klarifikasi');
    return answered;
  });
  expect(provider.state.audits[1].clarifications?.at(-1)?.response?.reference === `UJIAN-REF-${stamp}`, 'tanggapan tidak tersimpan');
});
await step('PIC: Audit Tingkat 2 (form, checklist, BA) -> Lulus', async () => {
  await reload(pic);
  await fillAuditForm(pic, 2);
  const checks = Object.fromEntries(auditChecksForScope(2, pic.state.project.surveyTypes).map(key => [key, true]));
  await save(pic, 'Catat checklist pemeriksaan audit', 'Audit tingkat 2', AUDIT, setLevel(2, { reviewChecks: checks }));
  // patchAudit refuses Lulus when the start gate is not met.
  expect(auditReviewEligibility(pic.state, 2, auditPackagePrepared(pic.state)).canStart, `gerbang audit ${JSON.stringify(auditReviewEligibility(pic.state, 2, auditPackagePrepared(pic.state)))} ${fieldReadiness(pic.state).join(' | ')}`);
  await save(pic, 'Simpan keputusan audit tingkat 2', 'Audit tingkat 2', AUDIT,
    setLevel(2, { status: 'Lulus', requiresReview: false, reviewReason: '', baNumber: `UJIAN-BA-AUDIT2-${stamp}`, decisionNote: `UJIAN ${stamp}` }));
  expect(pic.state.audits[1].status === 'Lulus', pic.state.audits[1].status);
});
await step('Ditolak, Tingkat 3 dan versi basi ditolak', async () => {
  await reload(provider);
  const previous = { ...provider.state };
  try { serverActions(previous, setLevel(1, { status: 'Ditolak' })(previous), answers); throw new Error('layar mengirim Ditolak'); }
  catch (error) { expect(/koreksi/.test(String(error)), String(error)); }
  await forged(provider, 1, { ...provider.state.audits[0], status: 'Ditolak' }, /55000|koreksi|4\d\d/);
  await forged(pic, 3, { ...pic.state.audits[2], level: 3, status: 'Dalam Review' }, /403|Tingkat 3/);
  await forged(provider, 1, { ...provider.state.audits[0], decisionNote: 'basi' }, /409/, provider.state.serverAudit!.versions[1] - 1);
});
await step('Perubahan data teknis Tahap 4 menandai audit perlu diperiksa ulang (server)', async () => {
  await save(provider, 'Catat referensi data sumber', provider.state.project.packageName, TAHAP4,
    s => applySubmissionEdit(s, { cleanedFileName: `UJIAN-CLEAN-${stamp}-v2.zip` }));
  await reload(pic);
  expect(pic.state.audits[0].requiresReview === true && pic.state.audits[1].requiresReview === true,
    JSON.stringify(pic.state.audits.map(a => [a.status, a.requiresReview])));
  expect(!pic.state.submission.localReadinessConfirmed, 'kesiapan tidak direset');
});

console.log(failures ? `\n${failures} langkah gagal.` : '\nSemua langkah Tahap 5 lulus.');
process.exit(failures ? 1 : 0);
