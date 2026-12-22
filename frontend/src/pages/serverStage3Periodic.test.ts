import assert from 'node:assert/strict';
import test from 'node:test';

const memory = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  get length() { return memory.size; }, key: (i: number) => [...memory.keys()][i] ?? null, clear: () => memory.clear(),
  getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => void memory.set(k, String(v)), removeItem: (k: string) => void memory.delete(k),
};
const { blankPackageState } = await import('../workflow/packageStore');
const { switchWorkflowCyclePeriod } = await import('../workflow/cyclePeriodTransition');
const { sourceDocument, sourceDocumentKey } = await import('../workflow/sourceDocumentModel');
const { readLocal, writeLocal } = await import('../workflow/repository/localPersistence');
const { applyServerVerval, blankCycle, vervalActions, vervalFormActions } = await import('./serverStage3Periodic');
type ServerVerval = import('./serverStage3Periodic').ServerVerval;

const base = (role: 'Penyedia Jasa / Ketua Tim' | 'PIC Balai / Pengguna Jasa' = 'Penyedia Jasa / Ketua Tim') => {
  const s = blankPackageState();
  return { ...s, role, project: { ...s.project, id: '14', surveyTypes: ['IRI' as const] } };
};
const docKey = (scope: string, phase: string) => sourceDocumentKey(scope, sourceDocument('IRI', phase)!.id);
const server = (patch: Partial<ServerVerval> = {}): ServerVerval => ({
  jadwal: { mulai: '2026-12-01', selesai: '2027-01-31', versi: 2 },
  periode: [
    { periode: 1, siklus: { periodCompleted: true, selectedTypes: ['IRI'], certificateId: 'BA-1' }, jawaban: { 'IRI:consistency': { q: 'Ya' } }, status: 'DITERIMA', versi: 4 },
    { periode: 2, siklus: { iriCoefficientVariation: 3.1 }, jawaban: { 'IRI:periodic14': { p: 'Sesuai' } }, status: 'BERJALAN', versi: 1 },
  ], ...patch,
});

test('server periods become the R28 cycle, history, schedule and form answers', () => {
  memory.clear();
  const state = applyServerVerval(base(), server());
  assert.equal(state.project.surveyStartDate, '2026-12-01');
  assert.equal(state.project.surveyEndDate, '2027-01-31');
  assert.equal(state.activeCyclePeriod, 2, 'latest period is active by default');
  assert.equal(state.cycle.iriCoefficientVariation, 3.1);
  assert.equal(state.cycle.certificateId, '', 'no demo values');
  assert.equal(state.cycleHistory?.['1'].certificateId, 'BA-1');
  assert.deepEqual(readLocal(docKey('14', 'consistency'), {}), { q: 'Ya' });
  assert.deepEqual(readLocal(docKey('14::period-2', 'periodic14'), {}), { p: 'Sesuai' });
  assert.deepEqual(state.serverVerval?.versions, { 1: 4, 2: 1 });
  // A period the user picked in this browser stays active after a reload.
  writeLocal('jala-stage3b-active-period:14', 1);
  assert.equal(applyServerVerval(base(), server()).activeCyclePeriod, 1);
});

test('a provider edit sends the period with its version and own-phase answers merged over the server answers', () => {
  memory.clear();
  const prev = applyServerVerval(base(), server());
  writeLocal(docKey('14::period-2', 'consistency'), { c: 'Ya' });
  writeLocal(docKey('14::period-2', 'periodic14'), { p: 'diubah lokal' });
  const next = { ...prev, cycle: { ...prev.cycle, reRatingStatus: 'Sesuai' as const } };
  const actions = vervalActions(prev, next)!;
  assert.equal(actions.length, 1);
  const [action] = actions;
  assert.ok(action.kind === 'period');
  assert.equal(action.periode, 2);
  assert.equal(action.expected_version, 1);
  assert.equal(action.siklus.reRatingStatus, 'Sesuai');
  assert.equal(action.siklus.iriCoefficientVariation, 3.1);
  assert.equal('certificateId' in action.siklus, false, 'blank Balai fields are not sent by the provider');
  assert.deepEqual(action.jawaban, { 'IRI:consistency': { c: 'Ya' }, 'IRI:periodic14': { p: 'Sesuai' } });
});

test('switching period is local; schedule change is a schedule call; hold is not wired', () => {
  memory.clear();
  const prev = applyServerVerval(base(), server());
  const switched = switchWorkflowCyclePeriod(prev, 3);
  assert.deepEqual(vervalActions(prev, switched), [{ kind: 'activePeriod', periode: 3 }]);
  const scheduled = { ...prev, project: { ...prev.project, surveyEndDate: '2027-02-28' } };
  assert.deepEqual(vervalActions(prev, scheduled), [{ kind: 'schedule', expected_version: 2, mulai: '2026-12-01', selesai: '2027-02-28' }]);
  assert.equal(vervalActions(prev, { ...prev }), null);
  assert.throws(() => vervalActions(prev, { ...prev, cycle: { ...prev.cycle, heldRecordIds: ['SESI-1'] }, dailyRecords: [{ id: 'SESI-1' } as never] }), /Tahan data/);
  // A BA rebuilds the record list without changing it: not a hold.
  assert.ok(vervalActions(prev, { ...prev, cycle: { ...prev.cycle, userReviewNote: 'x' }, dailyRecords: [...prev.dailyRecords] }));
  // The case a Temuan opens is saved by serverCorrections in the same commit.
  assert.ok(vervalActions(prev, { ...prev, cycle: { ...prev.cycle, userReview: 'Temuan' }, corrections: [{ id: 'KASUS-1' } as never] }));
});

test('a submission always sends the scope and the cleared Balai review', () => {
  memory.clear();
  const prev = applyServerVerval(base(), server({ periode: [] }));
  assert.equal(prev.activeCyclePeriod, 1);
  assert.deepEqual(prev.cycle, blankCycle(['IRI']));
  const next = { ...prev, cycle: { ...prev.cycle, periodCompleted: true, userReview: 'Belum Diperiksa' as const } };
  const [action] = vervalActions(prev, next)!;
  assert.ok(action.kind === 'period');
  assert.equal(action.expected_version, 0);
  assert.deepEqual(action.siklus.selectedTypes, ['IRI']);
  assert.equal(action.siklus.userReview, 'Belum Diperiksa');
});

test('a form-only edit (V&V Internal answers, cycle unchanged) is saved after typing', () => {
  memory.clear();
  const initial=base();
  const prev = applyServerVerval({...initial,serverStage2Production:{versions:{},submissionVersion:1,status:'DISETUJUI',efektif:true}}, server());
  assert.equal(vervalFormActions(prev), null, 'nothing typed: nothing to send');
  writeLocal(docKey('14::period-2', 'internal'), { i: 'Ya' });
  const actions = vervalFormActions(prev)!;
  assert.equal(actions?.length, 1);
  const [action] = actions;
  assert.ok(action.kind === 'period');
  assert.equal(action.periode, 2);
  assert.deepEqual(action.jawaban['IRI:internal'], { i: 'Ya' });
});

test('Tahan data saves the 3B period (held records) before the records it holds', async () => {
  memory.clear();
  const { serverActions, runServerActions, savedParts } = await import('./serverWorkflow');
  const record = { ...blankPackageState().dailyRecords[0], id: 'SESI-9', road: 'R1', surveyType: 'IRI' as const, date: '2026-12-16', state: 'Tercatat' as const };
  const prev = { ...applyServerVerval(base(), server()), dailyRecords: [record], serverRoutes: { R1: 7 }, serverWorkObjects: {enabled:false as const,data:null}, serverDaily: { versions: { 'SESI-9': 3 } } };
  const next = {
    ...prev,
    cycle: { ...prev.cycle, consistency: 'Tidak Konsisten' as const, heldRecordIds: ['SESI-9'] },
    dailyRecords: [{ ...record, state: 'Ditahan' as const }],
  };
  const actions = serverActions(prev, next);
  assert.equal(actions?.stage, 'daily');
  const calls: string[] = [];
  await runServerActions('14', actions!, (async (path: string, init?: RequestInit) => {
    calls.push(`${init?.method} ${path} ${init?.body}`); return { data: null };
  }) as never);
  assert.equal(calls.length, 2);
  assert.match(calls[0], /^PUT \/paket\/14\/tahap3b-r28\/periode\/2 .*"heldRecordIds":\["SESI-9"\]/);
  assert.match(calls[1], /^PUT \/paket\/14\/tahap3a-r28\/9 .*"state":"Ditahan"/);
  // The server trigger harian_r28_tandai_review marks 3B/4/5/6 after a daily save: read them again.
  assert.deepEqual(savedParts(actions!), ['serverDaily', 'serverWorkObjects', 'serverVerval', 'serverSubmission', 'serverAudit', 'serverAcceptance']);
});

test('rapid PIC note and decision on multiple surveys merge into the latest version without replacing a sibling review', async () => {
  const {reviewSurvey} = await import('../workflow/periodicReview');
  const {applyCycleEdit} = await import('../workflow/cycleEdit');
  memory.clear();
  let current = base('PIC Balai / Pengguna Jasa');
  current.project.surveyTypes = ['IRI', 'PCI'];
  let data = server({ periode: [{ periode: 1, siklus: { periodCompleted: true,
    selectedTypes: ['IRI', 'PCI'], surveyReviews: { PCI: {
      note: 'catatan awal', decision: 'Belum Diperiksa', reviewedAt: '', evidenceReferences: ['REF-PCI'],
    } } }, jawaban: {}, status: 'DIAJUKAN', versi: 5 }] });
  current = applyServerVerval(current, data);
  const edits = [
    ['IRI', {userReviewNote: 'catatan IRI'}],
    ['IRI', {userReview: 'Sesuai'}],
    ['PCI', {userReviewNote: 'catatan PCI'}],
  ] as const;
  for (const [index, [survey, patch]] of edits.entries()) {
    const next = applyCycleEdit(current, reviewSurvey(current.cycle, survey, patch, current.simulationDate));
    const [action] = vervalActions(current, next)!;
    assert.ok(action.kind === 'period');
    assert.equal(action.periode, 1);
    assert.equal(action.expected_version, 5 + index);
    data = { ...data, periode: [{ periode: 1, siklus: action.siklus, jawaban: action.jawaban, status: 'DIAJUKAN', versi: 6 + index }] };
    current = applyServerVerval(current, data);
  }
  assert.equal(current.cycle.surveyReviews?.IRI?.note, 'catatan IRI');
  assert.equal(current.cycle.surveyReviews?.IRI?.decision, 'Sesuai');
  assert.equal(current.cycle.surveyReviews?.PCI?.note, 'catatan PCI');
  assert.deepEqual(current.cycle.surveyReviews?.PCI?.evidenceReferences, ['REF-PCI']);
});
