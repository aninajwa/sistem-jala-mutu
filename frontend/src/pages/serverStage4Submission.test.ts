import assert from 'node:assert/strict';
import test from 'node:test';

const memory = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  get length() { return memory.size; }, key: (i: number) => [...memory.keys()][i] ?? null, clear: () => memory.clear(),
  getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => void memory.set(k, String(v)), removeItem: (k: string) => void memory.delete(k),
};
const { blankPackageState } = await import('../workflow/packageStore');
const { applySubmissionEdit } = await import('../workflow/submissionEdit');
const { sourceDocument, sourceDocumentKey } = await import('../workflow/sourceDocumentModel');
const { readLocal, writeLocal } = await import('../workflow/repository/localPersistence');
const { applyServerSubmission, blankSubmission, stagedFormActions, submissionActions } = await import('./serverStage4Submission');

const base = (role: 'Penyedia Jasa / Ketua Tim' | 'PIC Balai / Pengguna Jasa' = 'Penyedia Jasa / Ketua Tim') => {
  const s = blankPackageState();
  return { ...s, role, project: { ...s.project, id: '14', surveyTypes: ['IRI' as const] } };
};
const stagedKey = sourceDocumentKey('14', sourceDocument('IRI', 'staged')!.id);
const server = { data: { rawFileName: 'raw.zip', stagedReviews: { IRI: { decision: 'Sesuai' as const, note: 'ok', reviewedAt: '2026-12-04' } } },
  jawaban: { 'IRI:staged': { q: 'Ya' } }, versi: 3 };

test('the server submission replaces the demo values and fills the staged form', () => {
  memory.clear();
  const state = applyServerSubmission(base(), server);
  assert.equal(state.submission.rawFileName, 'raw.zip');
  assert.equal(state.submission.geometryFormat, '', 'no demo GeoJSON');
  assert.equal(state.submission.rniValidatedDate, '');
  assert.equal(state.submission.stagedReviews?.IRI?.decision, 'Sesuai');
  assert.deepEqual(readLocal(stagedKey, {}), { q: 'Ya' });
  assert.deepEqual(applyServerSubmission(base(), { data: {}, jawaban: {}, versi: 0 }).submission, blankSubmission());
});

test('a provider edit sends its fields, the stored ones and the server answers; never the audit fields', () => {
  memory.clear();
  const prev = applyServerSubmission(base(), server);
  writeLocal(stagedKey, { q: 'diubah lokal' });
  const next = applySubmissionEdit(prev, { geometryFormat: 'SHP', topologyErrors: 0 });
  const [action] = submissionActions(prev, next)!;
  assert.equal(action.expected_version, 3);
  assert.equal(action.data.geometryFormat, 'SHP');
  assert.equal(action.data.rawFileName, 'raw.zip');
  assert.equal('internalAudit' in action.data, false);
  assert.equal('coordinatesBoundToLrs' in action.data, false, 'blank fields are not sent');
  assert.deepEqual(action.jawaban, { 'IRI:staged': { q: 'Ya' } }, 'the provider never sends the staged form');
  assert.equal(submissionActions(prev, { ...prev }), null);
});

test('a PIC staged review sends the staged form; VALID, readiness and LRS cases go to the server', () => {
  memory.clear();
  const prev = applyServerSubmission(base('PIC Balai / Pengguna Jasa'), server);
  writeLocal(stagedKey, { q: 'Tidak' });
  const reviewed = applySubmissionEdit(prev, { stagedReviews: { IRI: { decision: 'Temuan', note: 'cek', reviewedAt: '2026-12-04' } } });
  const [action] = submissionActions(prev, reviewed)!;
  assert.equal(action.data.stagedReviews?.IRI?.decision, 'Temuan');
  assert.deepEqual(action.jawaban, { 'IRI:staged': { q: 'Tidak' } });
  const provider = applyServerSubmission(base(), server);
  const ready = submissionActions(provider, { ...provider, submission: { ...provider.submission, localReadinessConfirmed: true } })!;
  assert.equal(ready[0].data.localReadinessConfirmed, true, 'the server checks Audit Tingkat 1');
  const valid = submissionActions(provider, { ...provider, submission: { ...provider.submission, validationStatus: 'VALID', validationMessage: 'SMD-123 2026-12-05' } })!;
  assert.equal(valid[0].data.validationStatus, 'VALID', 'the server checks the staged review');
  // The RNI/LRS case is saved by serverCorrections in the same commit.
  assert.ok(submissionActions(provider, { ...provider, submission: { ...provider.submission, topologyErrors: 2 }, corrections: [{ id: 'K' } as never] }));
});

test('a PIC staged form change is saved; the decision of that survey reopens (option A); the provider never sends it', () => {
  memory.clear();
  const pic = applyServerSubmission(base('PIC Balai / Pengguna Jasa'), server);
  assert.equal(stagedFormActions(pic), null, 'nothing changed');
  writeLocal(stagedKey, { q: 'Ya', r: 'Sesuai' });
  const [action] = stagedFormActions(pic)!;
  assert.equal(action.expected_version, 3);
  assert.deepEqual(action.data, { ...server.data, stagedReviews: { IRI: { decision: 'Belum Diperiksa', note: 'ok', reviewedAt: '' } },
    localReadinessConfirmed: false, reviewHandoverReference: '' }, 'a decision rests on the form it was made on');
  assert.deepEqual(action.jawaban, { 'IRI:staged': { q: 'Ya', r: 'Sesuai' } });
  assert.equal(stagedFormActions(applyServerSubmission(base(), server)), null);
});

test('source-system result: Penyedia records it with evidence, VALID only after every staged review is Sesuai', async () => {
  const { sourceResultError } = await import('../workflow/submissionEdit');
  const { INITIAL_WORKFLOW } = await import('../workflow/model');
  const before = structuredClone(INITIAL_WORKFLOW);
  before.project.surveyTypes = ['IRI'];
  before.role = 'Penyedia Jasa / Ketua Tim';
  const set = (s: typeof before, patch: Partial<typeof before.submission>) => ({ ...s, submission: { ...s.submission, ...patch } });
  assert.match(sourceResultError(before, set(before, { validationStatus: 'VALID', validationMessage: '' })) ?? '', /bukti/);
  assert.match(sourceResultError(before, set(before, { validationStatus: 'VALID', validationMessage: 'SMD-123' })) ?? '', /Sesuai/);
  assert.equal(sourceResultError(before, set(before, { validationStatus: 'Error', validationMessage: 'SMD-123 ditolak' })), undefined);
  // Option A: the review counts only while its source form is complete (scripts/fillSourceForm fills it).
  const { fillSourceForm } = await import('../../scripts/fillSourceForm');
  const irDoc = sourceDocument('IRI', 'staged')!;
  writeLocal(sourceDocumentKey(before.project.id, irDoc.id), fillSourceForm(irDoc, before.project));
  const reviewed = set(before, { stagedReviews: { IRI: { decision: 'Sesuai', note: '', reviewedAt: '2026-12-05' } } });
  const approved = { ...reviewed, audits: reviewed.audits.map(audit=>audit.level===1?{...audit,status:'Lulus' as const,requiresReview:false}:audit) as typeof reviewed.audits };
  assert.equal(sourceResultError(approved, set(approved, { validationStatus: 'VALID', validationMessage: 'SMD-123' })), undefined);
  const pic = { ...reviewed, role: 'PIC Balai / Pengguna Jasa' as const };
  assert.match(sourceResultError(pic, set(pic, { validationStatus: 'VALID', validationMessage: 'SMD-123' })) ?? '', /Penyedia/);
});

 test('newer staged version clears removed answers; equal version preserves draft', () => {
  memory.clear(); applyServerSubmission(base(), server);
  writeLocal(stagedKey, { q: 'draft' });
  applyServerSubmission(base(), server);
  assert.deepEqual(readLocal(stagedKey, {}), { q: 'draft' });
  const next = applyServerSubmission(base('PIC Balai / Pengguna Jasa'), { ...server, versi: 4, jawaban: {} });
  assert.deepEqual(readLocal(stagedKey, {}), {});
  assert.equal(stagedFormActions(next), null);
 });

test('missing measurements stay absent; explicit zero survives save and reload', async () => {
  const { evaluateLrsGate } = await import('../workflow/model');
  const prev = applyServerSubmission(base(), { data: {}, jawaban: {}, versi: 0 });
  assert.equal(prev.submission.routeLengthDeviation, undefined);
  assert.equal(prev.submission.topologyErrors, undefined);
  for (const index of [2,4]) {
    assert.equal(evaluateLrsGate(prev.submission, prev.simulationDate).checks[index].pass, false);
    assert.equal(evaluateLrsGate(prev.submission, prev.simulationDate).checks[index].actual, 'Belum diperiksa');
  }
  const next = applySubmissionEdit(prev, { routeLengthDeviation: 0, topologyErrors: 0 });
  const [action] = submissionActions(prev, next)!;
  assert.equal(action.data.routeLengthDeviation, 0);
  assert.equal(action.data.topologyErrors, 0);
  const saved = applyServerSubmission(base(), { data: action.data, jawaban: {}, versi: 1 });
  for (const index of [2,4]) assert.equal(evaluateLrsGate(saved.submission, saved.simulationDate).checks[index].pass, true);
  const cleared = applySubmissionEdit(saved, { topologyErrors: undefined });
  assert.equal('topologyErrors' in submissionActions(saved, cleared)![0].data, false);
});
