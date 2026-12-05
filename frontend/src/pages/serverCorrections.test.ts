import assert from 'node:assert/strict';
import test from 'node:test';

const memory = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  get length() { return memory.size; }, key: (i: number) => [...memory.keys()][i] ?? null, clear: () => memory.clear(),
  getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => void memory.set(k, String(v)), removeItem: (k: string) => void memory.delete(k),
};
const { blankPackageState } = await import('../workflow/packageStore');
const { applyServerCorrections, applyServerHistory, caseDraftActions, closeServerCase, correctionActions, isCaseDraftEdit, keepTypedCases, loadOpenCorrections, loadServerCorrections, runCorrectionActions } = await import('./serverCorrections');
const { correctionAttemptNumber } = await import('../workflow/correctionAttempt');
type CorrectionCase = import('../workflow/model').CorrectionCase;

const kase = (id: string, patch: Partial<CorrectionCase> = {}): CorrectionCase => ({
  id, source: 'Verval 14 hari', blockedStage: 'Verval 14 hari', road: 'R1', stationing: 'STA 0+000', rejectionReason: 'Temuan',
  severity: 'Minor', owner: '', dueDate: '', rootCause: '', fieldDataValid: '', surveyType: 'IRI', actionType: '', evidence: '',
  originalValue: '', proposedValue: '', approval: 'Draft', retest: 'Belum Diuji', status: 'Terbuka', returnStage: 'Verval 14 hari', ...patch,
});
const base = () => {
  const s = blankPackageState();
  return { ...s, project: { ...s.project, id: '14' }, corrections: [kase('DEMO')] };
};

test('server rows replace local cases and carry versions and attempts', () => {
  const state = applyServerCorrections(base(), [{ kasus_id: 'K1', data: kase('K1'), versi: 3, ajuan: 2 }]);
  assert.deepEqual(state.corrections.map(c => c.id), ['K1']);
  assert.deepEqual(state.serverCorrections, { versions: { K1: 3 }, attempts: { K1: 2 }, saved: { K1: kase("K1") } });
  assert.deepEqual(applyServerCorrections(base(), []).corrections, []);
  // The submission count comes from the server once cases are loaded, not from this browser's events.
  assert.equal(correctionAttemptNumber([], 'K1', state.serverCorrections?.attempts), 2);
  assert.equal(correctionAttemptNumber([{ object: 'K1', action: 'Ajukan tindakan koreksi untuk persetujuan' }], 'K1'), 1);
});

test('new and changed cases become creates and updates', () => {
  const prev = applyServerCorrections(base(), [{ kasus_id: 'K1', data: kase('K1'), versi: 3, ajuan: 0 }]);
  assert.equal(correctionActions(prev, { ...prev }), null);
  const next = { ...prev, corrections: [{ ...prev.corrections[0], owner: 'Ketua Tim' }, kase('K2')] };
  const actions = correctionActions(prev, next)!;
  assert.deepEqual(actions.creates.map(a => [a.kasus_id, a.expected_version]), [['K2', 0]]);
  assert.deepEqual(actions.updates.map(a => [a.kasus_id, a.expected_version, a.data.owner]), [['K1', 3, 'Ketua Tim']]);
});

test('no server marker refuses case changes', () => {
  const prev = base();
  assert.throws(() => correctionActions(prev, { ...prev, corrections: [...prev.corrections, kase('K9')] }), /belum tersambung/);
});

test('reads the package cases and their history, and saves each case with an encoded id', async () => {
  const calls: Array<[string, RequestInit | undefined]> = [];
  const request = async <T,>(path: string, init?: RequestInit) => {
    calls.push([path, init]);
    return (path.endsWith('/riwayat') ? { data: [{ kasus_id: 'K1', waktu: '2026-12-05T10:00:00', peran: 'pic', ajuan: 0, sebelum: null, sesudah: kase('K1') }] }
      : { data: [{ kasus_id: 'K1', data: kase('K1'), versi: 1, ajuan: 0 }] }) as T;
  };
  const loaded = await loadServerCorrections(base(), undefined, request);
  assert.deepEqual(calls.map(c => c[0]).sort(), ['/paket/14/koreksi-r28', '/paket/14/koreksi-r28/riwayat']);
  assert.deepEqual(loaded.corrections.map(c => c.id), ['K1']);
  assert.equal(loaded.correctionRevisionHistory?.length, 1);
  await runCorrectionActions('14', [{ kasus_id: 'K:1', expected_version: 1, data: kase('K:1') }], request);
  assert.equal(calls[2][0], '/paket/14/koreksi-r28/K%3A1');
  assert.equal(calls[2][1]?.method, 'PUT');
  assert.deepEqual(JSON.parse(String(calls[2][1]?.body)), { expected_version: 1, data: kase('K:1') });
});

test('server history becomes R28 cycle records; a missing role is the actor of the step it left', () => {
  const opened = kase('K1'), submitted = kase('K1', { status: 'Menunggu Persetujuan', approval: 'Diajukan' });
  const approved = kase('K1', { status: 'Disetujui', approval: 'Disetujui', reviewNote: 'ok' });
  const state = applyServerHistory(base(), [
    { kasus_id: 'K1', waktu: '2026-12-05T09:00:00', peran: null, ajuan: 0, sebelum: null, sesudah: opened },
    { kasus_id: 'K1', waktu: '2026-12-05T10:00:00', peran: null, ajuan: 1, sebelum: opened, sesudah: submitted },
    { kasus_id: 'K1', waktu: '2026-12-06T08:00:00', peran: 'pic', ajuan: 1, sebelum: submitted, sesudah: approved },
  ]);
  const h = state.correctionRevisionHistory!;
  assert.deepEqual(h.map(e => [e.caseId, e.sequence, e.attempt, e.recordedOn, e.actor]), [
    ['K1', 1, 0, '2026-12-05', 'PIC Balai / Pengguna Jasa'],
    ['K1', 2, 1, '2026-12-05', 'Penyedia Jasa / Ketua Tim'],
    ['K1', 3, 1, '2026-12-06', 'PIC Balai / Pengguna Jasa'],
  ]);
  assert.equal(h[0].before, undefined);
  assert.equal(h[2].after.status, 'Disetujui');
  // A failed history read keeps the cases usable: no history rather than an error.
  assert.deepEqual(applyServerHistory(base(), []).correctionRevisionHistory, []);
});

test('stale case save rejects so the store reloads', async () => {
  const request = async () => { throw new Error('Kasus telah berubah. Muat ulang sebelum menyimpan'); };
  await assert.rejects(runCorrectionActions('14', [{ kasus_id: 'K1', expected_version: 1, data: kase('K1') }], request), /Muat ulang/);
});

test('package list loads cases only for packages with open cases; a failed package keeps its list entry', async () => {
  const withStage = (id: string, open: number) => ({ ...base(), corrections: [], project: { ...base().project, id }, serverStage: { tahap: 'Tahap 3', keterangan: '', openCorrections: open } });
  const paths: string[] = [];
  const request = async <T,>(path: string) => {
    paths.push(path);
    if (path.startsWith('/paket/15/')) throw new Error('down');
    return { data: [{ kasus_id: 'K1', data: kase('K1'), versi: 2, ajuan: 1 }] } as T;
  };
  const result = await loadOpenCorrections({ 14: withStage('14', 1), 15: withStage('15', 2), 16: withStage('16', 0) }, undefined, request);
  assert.deepEqual(paths.sort(), ['/paket/14/koreksi-r28', '/paket/15/koreksi-r28']);
  assert.deepEqual(result['14'].corrections.map(c => c.id), ['K1']);
  assert.equal(result['14'].serverCorrections?.versions.K1, 2);
  assert.deepEqual(result['15'].corrections, []);
  assert.equal(result['15'].serverCorrections, undefined);
  assert.equal(result['16'].serverCorrections, undefined);
});

test('a field edit that keeps the status is a draft edit; a status change is not', () => {
  const open = kase('K1');
  assert.equal(isCaseDraftEdit(open, { ...open, rootCause: 'Alat' }), true);
  assert.equal(isCaseDraftEdit({ ...open, approval: 'Perlu Revisi' }, { ...open, approval: 'Draft', proposedPlan: 'x' }), true);
  assert.equal(isCaseDraftEdit(open, { ...open, status: 'Menunggu Persetujuan', approval: 'Diajukan' }), false);
  const waiting = kase('K1', { status: 'Menunggu Persetujuan', approval: 'Diajukan' });
  assert.equal(isCaseDraftEdit(waiting, { ...waiting, reviewNote: 'cek' }), true);
  assert.equal(isCaseDraftEdit(waiting, { ...waiting, approval: 'Disetujui', status: 'Disetujui' }), false);
  // The server accepts no same-status save for approved or executed cases.
  const approved = kase('K1', { status: 'Disetujui', approval: 'Disetujui' });
  assert.equal(isCaseDraftEdit(approved, { ...approved, executionReference: 'x' }), false);
});

test('typed drafts become updates against the saved server copy', () => {
  const state = applyServerCorrections(base(), [{ kasus_id: 'K1', data: kase('K1'), versi: 4, ajuan: 0 }, { kasus_id: 'K2', data: kase('K2'), versi: 1, ajuan: 0 }]);
  assert.equal(caseDraftActions(state), null);
  const typed = { ...state, corrections: [{ ...state.corrections[0], rootCause: 'Alat' }, state.corrections[1]] };
  assert.deepEqual(caseDraftActions(typed)?.map(a => [a.kasus_id, a.expected_version, a.data.rootCause]), [['K1', 4, 'Alat']]);
});

test('text typed while a draft saved survives the reload', () => {
  const sentCase = { ...kase('K1'), rootCause: 'Alat' };
  const current = applyServerCorrections(base(), [{ kasus_id: 'K1', data: kase('K1'), versi: 4, ajuan: 0 }]);
  const local = { ...current, corrections: [{ ...sentCase, proposedPlan: 'ketik lagi' }] };
  const fresh = keepTypedCases(local, [{ kasus_id: 'K1', expected_version: 4, data: sentCase }], [{ kasus_id: 'K1', data: sentCase, versi: 5, ajuan: 0 }]);
  assert.equal(fresh.state.corrections[0].proposedPlan, 'ketik lagi');
  assert.equal(fresh.state.serverCorrections?.versions.K1, 5);
  assert.equal(fresh.pending, true);
  const settled = keepTypedCases({ ...current, corrections: [sentCase] }, [{ kasus_id: 'K1', expected_version: 4, data: sentCase }], [{ kasus_id: 'K1', data: sentCase, versi: 5, ajuan: 0 }]);
  assert.equal(settled.pending, false);
});

test('closing a server case changes only that case (no stage resets)', () => {
  const state = applyServerCorrections(base(), [{ kasus_id: 'K1', data: kase('K1', { status: 'Verifikasi Ulang', approval: 'Disetujui', retest: 'Lulus' }), versi: 7, ajuan: 1 }]);
  const closed = closeServerCase(state, 'K1');
  assert.equal(closed.corrections[0].status, 'Ditutup');
  assert.deepEqual({ ...closed, corrections: state.corrections }, state);
  assert.deepEqual(correctionActions(state, closed)?.updates.map(a => [a.kasus_id, a.expected_version, a.data.status]), [['K1', 7, 'Ditutup']]);
});
