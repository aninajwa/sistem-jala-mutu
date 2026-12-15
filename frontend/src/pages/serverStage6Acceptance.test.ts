import assert from 'node:assert/strict';
import test from 'node:test';

const memory = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  get length() { return memory.size; }, key: (i: number) => [...memory.keys()][i] ?? null, clear: () => memory.clear(),
  getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => void memory.set(k, String(v)), removeItem: (k: string) => void memory.delete(k),
};
const { blankPackageState } = await import('../workflow/packageStore');
const { acceptanceActions, applyServerAcceptance, blankAcceptance } = await import('./serverStage6Acceptance');
type ServerAcceptance = import('./serverStage6Acceptance').ServerAcceptance;

const PROVIDER = 'Penyedia Jasa / Ketua Tim' as const, PIC = 'PIC Balai / Pengguna Jasa' as const;
const base = (role: typeof PROVIDER | typeof PIC = PIC) => ({ ...blankPackageState(), role });
const empty: ServerAcceptance = { data: {}, versi: 0, termin: [] };

test('no server row shows the KAK terms without dates and no demo receipts', () => {
  const state = applyServerAcceptance(base(), empty);
  assert.deepEqual(state.acceptance.partialReceipts, []);
  assert.deepEqual(state.acceptance.terms.map(t => [t.id, t.percentage, t.dueDate, t.complete]),
    [['T1', 30, '', false], ['T2', 30, '', false], ['T3', 20, '', false], ['T4', 20, '', false]]);
  assert.equal(state.acceptance.finalAcceptance, false);
  assert.deepEqual(state.serverAcceptance, { version: 0, fields: [] });
  assert.deepEqual(state, applyServerAcceptance(state, empty));
  assert.deepEqual(blankAcceptance().partialReceipts, []);
});

test('package terms come from the termin table; stored progress is merged in', () => {
  const state = applyServerAcceptance(base(), {
    versi: 3,
    data: { partialReceipts: ['BA penerimaan T1'], terms: [{ id: 'T1', complete: true, note: 'ok', progress: 100 }], semesterTwoRevalidation: false, finalReport: false, finalAcceptance: false, acceptanceDecision: 'Belum Diperiksa' },
    termin: [{ nomor: 1, persen_bobot: 40, batas_waktu: '2027-03-01', output_wajib: 'Laporan awal' }, { nomor: 2, persen_bobot: 60, batas_waktu: null, output_wajib: null }],
  });
  assert.deepEqual(state.acceptance.terms.map(t => [t.id, t.percentage, t.dueDate, t.milestone, t.complete]),
    [['T1', 40, '2027-03-01', 'Laporan awal', true], ['T2', 60, '', '', false]]);
  assert.equal(state.acceptance.terms[0].progress, 100);
  assert.deepEqual(state.acceptance.partialReceipts, ['BA penerimaan T1']);
  assert.deepEqual(state.serverAcceptance, { version: 3, fields: ['partialReceipts', 'terms', 'semesterTwoRevalidation', 'finalReport', 'finalAcceptance', 'acceptanceDecision'] });
});

test('the PIC records a partial BA: stored and changed fields, terms without their definitions', () => {
  const prev = applyServerAcceptance(base(), empty);
  const next = { ...prev, acceptance: { ...prev.acceptance, partialReceipts: ['BA penerimaan T1'] } };
  const actions = acceptanceActions(prev, next)!;
  assert.equal(actions.length, 1);
  assert.equal(actions[0].expected_version, 0);
  assert.deepEqual(actions[0].data, {
    partialReceipts: ['BA penerimaan T1'],
    terms: ['T1', 'T2', 'T3', 'T4'].map(id => ({ id, complete: false, note: '' })),
    semesterTwoRevalidation: false, finalReport: false, finalAcceptance: false,
  });
  assert.equal(acceptanceActions(prev, { ...prev }), null);
});

test('the provider fills a term and Semester II evidence; blank optional fields stay out', () => {
  const prev = applyServerAcceptance(base(PROVIDER), empty);
  const terms = prev.acceptance.terms.map(t => t.id === 'T1' ? { ...t, progress: 50, note: 'jalan' } : t);
  const evidence = { calibrationDate: '2027-07-01', calibrationReference: 'K-1', validationDate: '', validationReference: '', uploadDate: '', uploadValid: false, objectionsClosed: false, finalReportReference: '' };
  const data = acceptanceActions(prev, { ...prev, acceptance: { ...prev.acceptance, terms, semesterTwoEvidence: evidence } })![0].data;
  assert.deepEqual(data.terms[0], { id: 'T1', complete: false, note: 'jalan', progress: 50 });
  assert.deepEqual(data.semesterTwoEvidence, evidence);
  assert.equal('acceptanceDecision' in data, false);
  assert.equal('acceptanceCriteria' in data, false);
});

test('the PIC rejects with a reason; final acceptance, T3/T4 and VALID upload are refused', () => {
  const prev = applyServerAcceptance(base(), empty);
  const rejected = { ...prev, acceptance: { ...prev.acceptance, acceptanceDecision: 'Ditolak' as const, acceptanceRejectionReason: 'kurang' } };
  const data = acceptanceActions(prev, rejected)![0].data;
  assert.equal(data.acceptanceDecision, 'Ditolak');
  assert.equal(data.acceptanceRejectionReason, 'kurang');
  // The server refuses these until VALID (Tahap 4) and Audit Tingkat 3 Lulus; the client sends them.
  const gated = [
    { finalAcceptance: true }, { finalReport: true }, { semesterTwoRevalidation: true },
    { acceptanceDecision: 'Diterima' as const }, { partialReceipts: ['BA penerimaan T3'] },
    { terms: prev.acceptance.terms.map(t => t.id === 'T4' ? { ...t, complete: true } : t) },
    { semesterTwoEvidence: { calibrationDate: '', calibrationReference: '', validationDate: '', validationReference: '', uploadDate: '', uploadValid: true, objectionsClosed: false, finalReportReference: '' } },
  ];
  for (const patch of gated) {
    assert.equal(acceptanceActions(prev, { ...prev, acceptance: { ...prev.acceptance, ...patch } })?.length, 1, JSON.stringify(patch));
  }
});

 test('server acceptance rejects silent contract definition edits', () => {
  const prev = applyServerAcceptance(base(PROVIDER), empty);
  const terms = prev.acceptance.terms.map(t => ({...t,dueDate:'2027-03-01'}));
  assert.throws(() => acceptanceActions(prev,{...prev,acceptance:{...prev.acceptance,terms}}), /kontrak resmi/);
 });


test('invalid or duplicate official term numbers never become a template or duplicate rows', () => {
  const row = { nomor: 1, persen_bobot: 30, batas_waktu: null, output_wajib: null };
  for (const termin of [[row, row], [{ ...row, nomor: 5 }]]) {
    assert.throws(() => applyServerAcceptance(base(), { ...empty, termin }), /Nomor termin/);
  }
});
test('orphan or duplicate stored progress cannot be silently lost on next save', () => {
  const row = { nomor: 1, persen_bobot: 100, batas_waktu: null, output_wajib: null };
  const saved = { id: 'T1' as const, complete: true, note: 'historis' };
  for (const terms of [[saved, saved], [{ ...saved, id: 'T2' as const }]]) {
    assert.throws(() => applyServerAcceptance(base(), { ...empty, termin: [row], data: { terms } }), /Riwayat termin/);
  }
});
