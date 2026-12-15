/**
 * Tahap 4 option A (user decision 2026-12-06): the Balai records the staged V&V result ("Hasil review") also for surveys
 * that have a source form. A complete form is the prerequisite for a decision, never a pass by itself.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

const memory = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  get length() { return memory.size; }, key: (i: number) => [...memory.keys()][i] ?? null, clear: () => memory.clear(),
  getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => void memory.set(k, String(v)), removeItem: (k: string) => void memory.delete(k),
};
const { INITIAL_WORKFLOW } = await import('./model');
type State = typeof INITIAL_WORKFLOW;
const { stagedReviewDecisionError, stagedReviewReady } = await import('./stagedReviewPolicy');
const { applySubmissionEdit, sourceResultError } = await import('./submissionEdit');
const { workflowMutationError } = await import('./access/workflowMutationGuard');
const { retainDecisionHistory } = await import('./workflowRevisions');
const { evaluateSubmissionReadiness } = await import('./submissionReadiness');
const { documentQuestions, sourceDocument, sourceDocumentKey } = await import('./sourceDocumentModel');
const { writeLocal } = await import('./repository/localPersistence');
const { fillSourceForm } = await import('../../scripts/fillSourceForm');
const { applyServerSubmission, stagedFormActions } = await import('../pages/serverStage4Submission');

const P = 'Penyedia Jasa / Ketua Tim' as const, B = 'PIC Balai / Pengguna Jasa' as const;
const pkg = (types: State['project']['surveyTypes'], role: State['role'] = B): State => {
  const s = structuredClone(INITIAL_WORKFLOW);
  s.role = role; s.project.id = 'uji-a'; s.project.surveyTypes = types; s.submission.stagedReviews = {};
  s.submission.validationStatus = 'Draft'; s.submission.validationMessage = '';
  return s;
};
const formKey = (s: State, type: State['project']['surveyTypes'][number]) => sourceDocumentKey(s.project.id, sourceDocument(type, 'staged', true)!.id);
/** A complete staged form for one survey (answers stored like the browser does). */
const completeForm = (s: State, type: State['project']['surveyTypes'][number], patch: Record<string, string> = {}) => {
  const doc = sourceDocument(type, 'staged', true)!;
  const answers = { ...fillSourceForm(doc, s.project), ...patch };
  writeLocal(formKey(s, type), answers);
  return answers;
};
const review = (decision: 'Belum Diperiksa' | 'Sesuai' | 'Temuan', note = '', date = INITIAL_WORKFLOW.simulationDate) =>
  ({ decision, note, reviewedAt: decision === 'Belum Diperiksa' ? '' : date });
/** The R28 screen commit: applySubmissionEdit plus the journal entry the guard expects. */
const decide = (before: State, type: State['project']['surveyTypes'][number], r: ReturnType<typeof review>) => {
  const after = retainDecisionHistory(before, applySubmissionEdit(before, { stagedReviews: { ...(before.submission.stagedReviews ?? {}), [type]: r } }));
  after.events = [{ id: `uji-${type}`, date: before.simulationDate, actor: before.role, action: `Review V&V bertahap ${type}`, object: before.project.packageName, oldValue: '', newValue: '' }, ...before.events];
  return after;
};

test('form sumber belum lengkap: keputusan Sesuai atau Temuan belum dapat ditetapkan', () => {
  memory.clear();
  const s = pkg(['Jembatan']);
  writeLocal(formKey(s, 'Jembatan'), {});
  assert.match(stagedReviewDecisionError(s, 'Jembatan', 'Sesuai', '') ?? '', /belum lengkap/);
  assert.match(stagedReviewDecisionError(s, 'Jembatan', 'Temuan', 'foto kurang') ?? '', /belum lengkap/);
  assert.equal(stagedReviewDecisionError(s, 'Jembatan', 'Belum Diperiksa', ''), undefined);
  assert.ok(workflowMutationError(s, decide(s, 'Jembatan', review('Sesuai')), B), 'the guard refuses it too');
  assert.equal(stagedReviewReady(s, 'Jembatan'), false);
});

test('form lengkap tidak otomatis lulus: tanpa keputusan eksplisit gate tetap tertahan', () => {
  memory.clear();
  const s = pkg(['Jembatan']);
  completeForm(s, 'Jembatan');
  assert.equal(s.submission.stagedReviews?.Jembatan, undefined, 'no decision is filled in');
  assert.equal(stagedReviewReady(s, 'Jembatan'), false);
  assert.match(sourceResultError({ ...s, role: P }, { ...s, role: P, submission: { ...s.submission, validationStatus: 'VALID', validationMessage: 'SMD-1 2026-12-04' } }) ?? '', /Sesuai/);
});

test('form lengkap dan Sesuai: keputusan Balai diterima, VALID boleh dicatat Penyedia', () => {
  memory.clear();
  const s = pkg(['Jembatan']);
  completeForm(s, 'Jembatan');
  assert.equal(stagedReviewDecisionError(s, 'Jembatan', 'Sesuai', ''), undefined);
  const after = decide(s, 'Jembatan', review('Sesuai'));
  assert.equal(workflowMutationError(s, after, B), undefined);
  assert.equal(stagedReviewReady(after, 'Jembatan'), true);
  const unapproved = { ...after, role: P };
  const published = (state: typeof unapproved) => ({...state,submission:{...state.submission,validationStatus:'VALID' as const,validationMessage:'SMD-1 2026-12-04'}});
  assert.match(sourceResultError(unapproved,published(unapproved)) ?? '', /Audit Tingkat 1/);
  const provider = {...unapproved,audits: unapproved.audits.map(item=>item.level===1?{...item,status:'Lulus' as const,requiresReview:false}:item) as typeof unapproved.audits};
  assert.equal(sourceResultError(provider, { ...provider, submission: { ...provider.submission, validationStatus: 'VALID', validationMessage: 'SMD-1 2026-12-04' } }), undefined);
});

test('form lengkap tetapi Temuan: gate tertahan, catatan wajib, VALID yang ada kembali Draft', () => {
  memory.clear();
  const s = pkg(['Jembatan']);
  completeForm(s, 'Jembatan');
  assert.match(stagedReviewDecisionError(s, 'Jembatan', 'Temuan', ' ') ?? '', /[Cc]atatan/);
  s.submission.stagedReviews = { Jembatan: review('Sesuai') };
  s.submission.validationStatus = 'VALID'; s.submission.validationMessage = 'SMD-1 2026-12-04';
  const after = decide(s, 'Jembatan', review('Temuan', 'Foto pangkal A2 belum lengkap'));
  assert.equal(workflowMutationError(s, after, B), undefined);
  assert.equal(stagedReviewReady(after, 'Jembatan'), false);
  assert.equal(after.submission.validationStatus, 'Draft', 'a finding takes back the VALID record');
  assert.equal(after.submission.localReadinessConfirmed, false);
});

test('butir checklist bermasalah: Sesuai ditolak, Temuan tetap bisa dicatat', () => {
  memory.clear();
  const s = pkg(['Jembatan']);
  const doc = sourceDocument('Jembatan', 'staged', true)!;
  const q = documentQuestions(doc).find(item => item.options.includes('Perlu Perbaikan'))!;
  completeForm(s, 'Jembatan', { [q.id]: 'Perlu Perbaikan' });
  assert.match(stagedReviewDecisionError(s, 'Jembatan', 'Sesuai', '') ?? '', /perlu diperiksa|bermasalah|perbaik/i);
  assert.equal(stagedReviewDecisionError(s, 'Jembatan', 'Temuan', 'Perlu perbaikan foto'), undefined);
});

test('Penyedia tidak dapat menetapkan keputusan Balai', () => {
  memory.clear();
  const s = pkg(['Jembatan'], P);
  completeForm(s, 'Jembatan');
  assert.ok(workflowMutationError(s, decide(s, 'Jembatan', review('Sesuai')), P));
});

test('paket beberapa survei (form sumber + tanpa form sumber): siap hanya bila semua Sesuai', () => {
  memory.clear();
  const s = pkg(['IRI', 'Lendutan']);
  completeForm(s, 'IRI');
  assert.equal(stagedReviewDecisionError(s, 'Lendutan', 'Sesuai', ''), undefined, 'no source form: the review alone decides');
  const one = decide(s, 'Lendutan', review('Sesuai'));
  assert.equal(workflowMutationError(s, one, B), undefined);
  assert.equal(stagedReviewReady(one, 'Lendutan'), true);
  assert.equal(stagedReviewReady(one, 'IRI'), false);
  const two = decide(one, 'IRI', review('Sesuai'));
  assert.equal(workflowMutationError(one, two, B), undefined);
  assert.equal(['IRI', 'Lendutan'].every(t => stagedReviewReady(two, t as 'IRI')), true);
  // Submission readiness counts the decisions, not the completed form alone.
  const formOnly = pkg(['IRI']);
  completeForm(formOnly, 'IRI');
  formOnly.submission.stagedReviews = {};
  assert.equal(evaluateSubmissionReadiness(formOnly).ready, false);
});

test('perubahan form sumber setelah keputusan: keputusan survei itu kembali Belum Diperiksa saat disimpan', () => {
  memory.clear();
  const base = pkg(['Jembatan', 'Lendutan']);
  base.project.id = '33';
  const answers = completeForm(base, 'Jembatan');
  const stored = { stagedReviews: { Jembatan: review('Sesuai'), Lendutan: review('Sesuai') }, validationStatus: 'VALID' as const,
    validationMessage: 'SMD-1 2026-12-04', localReadinessConfirmed: true, reviewHandoverReference: 'REF-1' };
  const pic = applyServerSubmission(base, { data: stored, jawaban: { 'Jembatan:staged': answers }, versi: 5 });
  assert.equal(pic.submission.stagedReviews?.Jembatan?.decision, 'Sesuai', 'the decision survives a reload from the server');
  assert.equal(stagedFormActions(pic), null, 'nothing changed');
  writeLocal(formKey(pic, 'Jembatan'), { ...answers, 'catatan-baru': 'x' });
  const [action] = stagedFormActions(pic)!;
  assert.equal(action.data.stagedReviews?.Jembatan?.decision, 'Belum Diperiksa');
  assert.equal(action.data.stagedReviews?.Lendutan?.decision, 'Sesuai', 'other surveys keep their decision');
  assert.equal(action.data.validationStatus, 'Draft');
  assert.equal(action.data.localReadinessConfirmed, false);
  assert.equal(action.data.reviewHandoverReference, '');
});
