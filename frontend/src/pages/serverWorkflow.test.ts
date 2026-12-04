import assert from 'node:assert/strict';
import test from 'node:test';
import { blankPackageState } from '../workflow/packageStore';
import type { ApiRequest } from './serverPreparation';
import { memoryAnswerStore } from './serverStage1Review';
import { loadServerWorkflow, loadServerWorkflowParts } from './serverWorkflow';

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
  assert.equal(issues.length, 8);
  assert.ok(issues.some(issue => issue.startsWith('Pemeriksaan kalibrasi (Tahap 1)') && issue.includes('belum diaktifkan')));
});

test('a failed part drops its server marker, so its writes stay "belum tersambung"', async () => {
  const loaded = { ...base(), serverStage2Production: { versions: { IRI: 2 }, submissionVersion: 1, status: 'DRAFT', efektif: false } };
  const { state, issues } = await loadServerWorkflowParts(loaded, undefined, fakeRequest({}), memoryAnswerStore());
  assert.equal(issues.length, 10);
  assert.equal(state.serverStage2Production, undefined);
  // No server production data: blank values, never the local sample numbers.
  assert.equal(state.productionTests.IRI.trialKm, 0);
});

test('loadServerWorkflow (scripts) still fails on any missing part', async () => {
  await assert.rejects(loadServerWorkflow(base(), undefined, fakeRequest({}), memoryAnswerStore()), /Lingkup survei/);
});
