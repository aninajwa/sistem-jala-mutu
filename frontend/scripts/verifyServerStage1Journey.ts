/**
 * Tahap 1 "penugasan alat & personel" journey against the real backend, driven by the same commit the
 * R28 form makes (addCalibration) and the same wiring usePackageStore uses (serverActions + re-read).
 * Penyedia adds a row, edits it; PIC reads it and cannot change it.
 *
 * Run: JM_PROVIDER_EMAIL/PASSWORD, JM_PIC_EMAIL/PASSWORD and JM_JOURNEY_PAKET_ID (a DRAFT test package whose
 * Tahap 0 is approved) in env, backend on :5000 with STAGE1_R28_ASSIGNMENT_RPC=true, then
 * node --import tsx scripts/verifyServerStage1Journey.ts
 * It adds rows to that package on the server. Never point it at a package someone is testing by hand.
 */
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { commitState } from '../src/workflow/stages/commitState';
import { workflowMutationError } from '../src/workflow/access/workflowMutationGuard';
import { invalidateDependentStages } from '../src/workflow/dependentStageInvalidation';
import { blankPackageState } from '../src/workflow/packageStore';
import type { CalibrationRecord, OperationalWorkflowState, WorkflowRole } from '../src/workflow/model';
import type { ApiRequest } from '../src/pages/serverPreparation';
import { loadServerWorkflow, runServerActions, serverActions } from '../src/pages/serverWorkflow';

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
  return { role, request, state: await loadServerWorkflow(base, undefined, request) };
}

const SELECTION = '/documents:Kalibrasi & personel';
let eventNo = 0;
/** Screen commit() then usePackageStore.saveToServer minus React. */
async function save(session: Session, activity: string, object: string, update: (s: OperationalWorkflowState) => OperationalWorkflowState) {
  const previous = { ...session.state, role: session.role };
  const committed = commitState(previous, update, activity, object, `EVT-JOURNEY1-${++eventNo}`, SELECTION);
  if (committed.error !== undefined) throw new Error(`Layar R28 menolak: ${committed.error}`);
  const proposed = committed.state;
  if (proposed === previous) throw new Error('R28 updater tidak mengubah apa pun.');
  const violation = workflowMutationError(previous, proposed, session.role);
  if (violation) throw new Error(`Guard R28 menolak: ${violation}`);
  const actions = serverActions(previous, proposed);
  if (!actions) throw new Error('Aksi belum tersambung ke server (serverActions = null).');
  await runServerActions(PAKET!, actions, session.request);
  session.state = await loadServerWorkflow(previous, undefined, session.request);
}

/** The updater addCalibration() commits (Stage1CalibrationWorkspace). */
const putCalibration = (rec: CalibrationRecord, editId = '') => (s: OperationalWorkflowState) => ({
  ...invalidateDependentStages(s, 'Data alat/personel berubah; kesiapan dan validasi produksi perlu diperiksa kembali.'),
  calibrations: editId ? s.calibrations.map(item => (item.id === editId ? rec : item)) : [...s.calibrations, rec],
});

let failures = 0;
async function step(name: string, run: () => Promise<void>) {
  try { await run(); console.log(`ok   ${name}`); }
  catch (error) { failures++; console.log(`FAIL ${name}\n     ${error instanceof Error ? error.message : error}`); }
}
function expect(condition: boolean, message: string) { if (!condition) throw new Error(message); }

const provider = await open('Penyedia Jasa / Ketua Tim', await login('JM_PROVIDER_EMAIL', 'JM_PROVIDER_PASSWORD'));
const pic = await open('PIC Balai / Pengguna Jasa', await login('JM_PIC_EMAIL', 'JM_PIC_PASSWORD'));
const survey = provider.state.project.surveyTypes[0];
const stamp = Date.now().toString(36).toUpperCase();
const serial = `UJI-${stamp}`;
console.log(`paket ${PAKET}: Tahap 0 ${provider.state.project.preparation.reportApproval}, ${provider.state.calibrations.length} penugasan di server, survei ${survey}`);

const draft: CalibrationRecord = {
  id: `CAL-${stamp}`, equipment: 'UJIAN - Alat otomatis', serialNumber: serial, year: 2024, condition: 'Baik',
  calibrationKind: 'Referensi tahunan', lastCalibrated: '2026-11-01', dueDate: '2027-11-01', personInCharge: 'UJIAN - Personel otomatis',
  qualificationValid: true, trainingVerified: false, standardReference: 'UJIAN - prosedur kalibrasi', certificateReference: '', surveyType: survey,
};
const mine = (s: OperationalWorkflowState) => s.calibrations.find(r => r.serialNumber === serial);

await step('Penyedia menambah penugasan alat & personel', async () => {
  await save(provider, 'Tambah penugasan alat & personel', `${survey} · ${draft.equipment}`, putCalibration(draft));
  const row = mine(provider.state);
  expect(Boolean(row), 'baris baru tidak terbaca ulang dari server');
  expect(/^KAL-\d+$/.test(row!.id), `id ${row!.id}`);
  for (const key of ['equipment', 'year', 'condition', 'calibrationKind', 'lastCalibrated', 'dueDate', 'personInCharge', 'qualificationValid', 'trainingVerified', 'standardReference', 'surveyType'] as const) {
    expect(row![key] === draft[key], `${key}: ${row![key]} != ${draft[key]}`);
  }
});
await step('Penyedia mengubah penugasan (pelatihan terverifikasi, sertifikat, PIC alat)', async () => {
  const row = mine(provider.state)!;
  const version = provider.state.serverCalibration!.versions[row.id];
  const edited = { ...row, trainingVerified: true, certificateReference: 'UJIAN-CERT-01', personInCharge: 'UJIAN - Personel kedua', calibrationKind: 'Relatif berkala' as const };
  await save(provider, 'Perbarui penugasan alat & personel', `${survey} · ${row.equipment}`, putCalibration(edited, row.id));
  const after = mine(provider.state)!;
  expect(after.trainingVerified && after.certificateReference === 'UJIAN-CERT-01', 'perubahan tidak tersimpan');
  expect(after.personInCharge === 'UJIAN - Personel kedua' && after.calibrationKind === 'Relatif berkala', `${after.personInCharge} / ${after.calibrationKind}`);
  expect(provider.state.serverCalibration!.versions[row.id] === version + 1, 'versi tidak naik');
});
await step('Versi basi ditolak (PT409)', async () => {
  const row = mine(provider.state)!;
  const stale = { ...provider.state, serverCalibration: { ...provider.state.serverCalibration!, versions: { ...provider.state.serverCalibration!.versions, [row.id]: 1 } } };
  const actions = serverActions(stale, { ...stale, calibrations: stale.calibrations.map(r => r.id === row.id ? { ...r, condition: 'Rusak ringan' } : r) });
  try { await runServerActions(PAKET!, actions!, provider.request); } catch (error) {
    expect(/409/.test(String(error)), String(error)); return;
  }
  throw new Error('server menerima versi basi');
});
await step('PIC membaca penugasan yang sama', async () => {
  pic.state = await loadServerWorkflow(pic.state, undefined, pic.request);
  const row = mine(pic.state);
  expect(Boolean(row) && row!.trainingVerified && row!.personInCharge === 'UJIAN - Personel kedua', 'PIC tidak melihat data terbaru');
});
await step('PIC tidak bisa menambah penugasan', async () => {
  try { await save(pic, 'Tambah penugasan alat & personel', 'uji', putCalibration({ ...draft, id: 'CAL-PIC', serialNumber: `${serial}-PIC` })); }
  catch (error) { expect(/menolak|403/.test(String(error)), String(error)); return; }
  throw new Error('PIC berhasil menambah penugasan');
});

console.log(failures ? `\n${failures} langkah gagal.` : '\nSemua langkah Tahap 1 (penugasan) lulus.');
process.exit(failures ? 1 : 0);
