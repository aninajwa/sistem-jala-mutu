import assert from 'node:assert/strict';
import test from 'node:test';
import { blankPackageState } from '../workflow/packageStore';
import type { ApiRequest } from './serverPreparation';
import { memoryAnswerStore } from './serverStage1Review';
import { loadServerWorkflow, loadServerWorkflowParts, runServerActions, savedParts, serverActions } from './serverWorkflow';
import { applyServerCorrections } from './serverCorrections';
import { applyServerAcceptance } from './serverStage6Acceptance';
import type { CorrectionCase } from '../workflow/model';

const base = () => { const s = blankPackageState(); return { ...s, project: { ...s.project, id: '14' } }; };
const production = { paket_id: 14, produksi: [{ kode: 'IRI', hasil: { trialKm: 7 }, tanggal_uji: null, kegagalan: {}, versi: 2 }],
  pengajuan: { status: 'DRAFT', versi: 1, catatan_penyedia: '', catatan_pic: '', nomor_ba: '', diajukan_pada: null, direview_pada: null, efektif: false } };
/** Only the paths in `ok` answer; every other part fails like a gate that is off (503). */
const fakeRequest = (ok: Record<string, unknown>): ApiRequest => (async (path: string) => {
  const key = Object.keys(ok).find(prefix => path.startsWith(prefix));
  if (!key) throw new Error(`GET ${path} -> 503: belum diaktifkan`);
  return { data: ok[key] };
}) as ApiRequest;

test('one part that fails does not hide the parts that loaded', async () => {
  const { state, issues } = await loadServerWorkflowParts(base(), undefined,
    fakeRequest({ '/paket/14/declared-survey-scope': { surveys: [{ kode: 'IRI' }] }, '/paket/14/tahap2-r28': production }), memoryAnswerStore());
  assert.deepEqual(state.project.surveyTypes, ['IRI']);
  assert.equal(state.productionTests.IRI.trialKm, 7);
  assert.ok(state.serverStage2Production);
  assert.equal(state.serverPreparation, undefined);
  assert.equal(state.serverStage1Review, undefined);
  assert.equal(issues.length, 11);
  assert.ok(issues.some(issue => issue.startsWith('Pemeriksaan kalibrasi (Tahap 1)') && issue.includes('belum diaktifkan')));
});

test('a failed part drops its server marker, so its writes stay "belum tersambung"', async () => {
  const loaded = { ...base(), serverStage2Production: { versions: { IRI: 2 }, submissionVersion: 1, status: 'DRAFT', efektif: false } };
  const { state, issues } = await loadServerWorkflowParts(loaded, undefined, fakeRequest({}), memoryAnswerStore());
  assert.equal(issues.length, 13);
  assert.deepEqual(state.corrections, [], 'no server cases: none of the local samples');
  assert.equal(state.serverStage2Production, undefined);
  // No server production data: blank values, never the local sample numbers.
  assert.equal(state.productionTests.IRI.trialKm, 0);
});

test('a quick reload reads only the saved stage and keeps the other parts', async () => {
  const paths: string[] = [];
  const request = (async (path: string) => { paths.push(path); return { data: production }; }) as ApiRequest;
  const loaded = { ...base(), serverPreparation: { version: 1, itemIds: {}, gaps: [], evidence: {} } } as ReturnType<typeof base>;
  const { state, issues } = await loadServerWorkflowParts(loaded, undefined, request, memoryAnswerStore(), savedParts({ stage: 'production', actions: [] }));
  assert.deepEqual([...new Set(paths)], ['/paket/14/tahap2-r28']);
  assert.deepEqual(issues, []);
  assert.ok(state.serverPreparation, 'parts not read stay as they were');
  assert.equal(state.productionTests.IRI.trialKm, 7);
  assert.deepEqual(savedParts({ stage: 'corrections', actions: [], corrections: { creates: [], updates: [] } }), ['serverCorrections']);
  assert.deepEqual(savedParts({ stage: 'audit', actions: [], corrections: { creates: [], updates: [] } }), ['serverAudit', 'serverCorrections']);
  // Closing a case makes the server reopen Tahap 0, 2 and 3B–6 (trigger koreksi_r28_tutup_reset_tahap): those are read again too.
  const closed = { kasus_id: 'K1', expected_version: 3, data: { id: 'K1', status: 'Ditutup' } as never };
  assert.deepEqual(savedParts({ stage: 'corrections', actions: [], corrections: { creates: [], updates: [closed] } }),
    ['serverCorrections', 'serverPreparation', 'serverStage2Production', 'serverVerval', 'serverSubmission', 'serverAudit', 'serverAcceptance']);
});

test('a read that fails once (database busy) is tried again', async () => {
  let calls = 0;
  const request = (async () => { if (++calls === 1) throw new Error('Database sedang sibuk. Coba lagi sebentar.'); return { data: production }; }) as ApiRequest;
  const { state, issues } = await loadServerWorkflowParts(base(), undefined, request, memoryAnswerStore(), ['serverStage2Production']);
  assert.deepEqual(issues, []);
  assert.equal(state.productionTests.IRI.trialKm, 7);
});

test('loadServerWorkflow (scripts) still fails on any missing part', async () => {
  await assert.rejects(loadServerWorkflow(base(), undefined, fakeRequest({}), memoryAnswerStore()), /Lingkup survei/);
});

const kase = (id: string): CorrectionCase => ({
  id, source: 'Verval 14 hari', blockedStage: 'Verval 14 hari', road: 'R1', stationing: '', rejectionReason: 'Temuan', severity: 'Minor',
  owner: '', dueDate: '', rootCause: '', fieldDataValid: '', surveyType: 'IRI', actionType: '', evidence: '', originalValue: '',
  proposedValue: '', approval: 'Draft', retest: 'Belum Diuji', status: 'Terbuka', returnStage: 'Verval 14 hari',
});
const wired = () => applyServerAcceptance(applyServerCorrections(base(), []), { data: {}, versi: 1, termin: [] });

test('a stage commit carries the case it opens; a case-only commit has its own stage', () => {
  const prev = wired();
  const both = serverActions(prev, { ...prev, acceptance: { ...prev.acceptance, partialReceipts: ['BA penerimaan T1'] }, corrections: [kase('K1')] }, memoryAnswerStore())!;
  assert.equal(both.stage, 'acceptance');
  assert.deepEqual(both.corrections?.creates.map(a => a.kasus_id), ['K1']);
  const only = serverActions(prev, { ...prev, corrections: [kase('K2')] }, memoryAnswerStore())!;
  assert.equal(only.stage, 'corrections');
  assert.deepEqual(only.corrections?.creates.map(a => a.kasus_id), ['K2']);
});

test('new cases are saved before the stage, changed cases after; a failed case save stops the commit', async () => {
  const prev = applyServerCorrections(wired(), [{ kasus_id: 'K0', data: kase('K0'), versi: 1, ajuan: 0 }]);
  const next = { ...prev, acceptance: { ...prev.acceptance, partialReceipts: ['BA penerimaan T1'] },
    corrections: [{ ...prev.corrections[0], owner: 'Ketua Tim' }, kase('K1')] };
  const actions = serverActions(prev, next, memoryAnswerStore())!;
  const calls: string[] = [];
  await runServerActions('14', actions, (async (path: string, init?: RequestInit) => { calls.push(`${init?.method} ${path}`); return { data: [] }; }) as ApiRequest);
  assert.deepEqual(calls, ['PUT /paket/14/koreksi-r28/K1', 'PUT /paket/14/tahap6-r28', 'PUT /paket/14/koreksi-r28/K0']);
  const failing: string[] = [];
  await assert.rejects(runServerActions('14', actions, (async (path: string) => { failing.push(path); throw new Error('ditolak'); }) as ApiRequest), /ditolak/);
  assert.deepEqual(failing, ['/paket/14/koreksi-r28/K1'], 'the stage is not saved when its case is refused');
});

test('a new Tahap 3A daily record is saved as Tahap 3A, not as Tahap 3B or Tahap 4', async () => {
  const { recordDailyChange } = await import('../workflow/workflowRevisions');
  const s = base();
  const prev = {
    ...s, project: { ...s.project, routes: ['R-1'] }, serverRoutes: { 'R-1': 2 }, serverDaily: { versions: {} }, serverWorkObjects: {enabled:false as const,data:null},
    serverVerval: { scheduleVersion: 1, versions: {}, statuses: {}, answers: {}, fields: {} },
    serverSubmission: { version: 1, fields: [], answers: {} },
  };
  const record = { id: 'D-1', date: '2026-12-05', surveyType: 'IRI', road: 'R-1' } as unknown as typeof prev.dailyRecords[number];
  const result = serverActions(prev, recordDailyChange(prev, record), memoryAnswerStore());
  assert.equal(result?.stage, 'daily');
  assert.equal(result?.actions.length, 1);
});

test('pages that sum up every package read every package, a package page only its own', async () => {
  const { readsEveryPackage } = await import('./serverWorkflow');
  for (const path of ['/', '/notifications', '/reports', '/compliance', '/verification', '/actions', '/documents']) assert.equal(readsEveryPackage(path), true, path);
  for (const path of ['/packages', '/audit', '/data-master', '/entry']) assert.equal(readsEveryPackage(path), false, path);
});
