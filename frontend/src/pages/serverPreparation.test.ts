import assert from 'node:assert/strict';
import test from 'node:test';
import { PREPARATION_COORDINATION, PREPARATION_DOCUMENTS, PREPARATION_FIELD_PLAN, PREPARATION_SOURCE_REVIEWS } from '../workflow/model';
import { blankPackageState } from '../workflow/packageStore';
import { retainDecisionHistory } from '../workflow/workflowRevisions';
import { applyPreparationCheck } from '../workflow/access/providerChecklistCascade';
import { applyServerPreparation, preparationActions, savePreparationItemNote, serverDocumentTarget, type ServerChecklist, type ServerPreparationSubmission } from './serverPreparation';

const groups = [
  ['Telaah data awal', 'AWAL', PREPARATION_SOURCE_REVIEWS],
  ['Rencana lapangan', 'LAP', PREPARATION_FIELD_PLAN],
  ['Koordinasi', 'KOOR', PREPARATION_COORDINATION],
  ['Dokumen persiapan', 'DOK', PREPARATION_DOCUMENTS],
] as const;
let nextId = 100;
const items = groups.flatMap(([bagian, prefix, labels]) => labels.map((uraian, index) => ({
  item_id: nextId++, kode: `${prefix}-${String(index + 1).padStart(2, '0')}`, bagian, uraian, jawaban: null as 'Ya' | 'Tidak' | null,
})));
const checklist = (status = 'DRAFT', versi = 3, answered: Record<string, 'Ya' | 'Tidak'> = {}): ServerChecklist => ({
  paket_id: 7, pengisian: { status, versi },
  items: items.map(item => ({ ...item, jawaban: answered[item.kode] ?? null })),
});
const submission = (status = 'DRAFT', catatan: string | null = null): ServerPreparationSubmission => ({
  paket_id: 7, status, versi: 3, review: catatan === null ? null : { keputusan: status, catatan },
});
const base = () => { const s = blankPackageState(); s.project.id = '7'; return s; };

test('server checklist fills R28 preparation: Ya = checked, Tidak/null = not checked', () => {
  const state = applyServerPreparation(base(), checklist('PERLU_REVISI', 3, { 'AWAL-01': 'Ya', 'DOK-11': 'Ya', 'LAP-02': 'Tidak' }), submission('PERLU_REVISI', 'Lengkapi RKK'));
  const prep = state.project.preparation;
  assert.equal(prep.sourceReviews['Survei tahun sebelumnya'], true);
  assert.equal(prep.documents['RMLLP / pengaturan lalu lintas bila diperlukan'], true);
  assert.equal(prep.fieldPlan['Perubahan geometri/trase'], false);
  assert.equal(prep.coordination['Satker P2JN'], false);
  assert.equal(prep.reportApproval, 'Perlu Revisi');
  assert.equal(prep.reviewerNote, 'Lengkapi RKK');
  assert.equal(state.serverPreparation?.version, 3);
});

test('a server item whose code or text differs from R28 is reported, not mapped', () => {
  const changed = checklist();
  changed.items[0] = { ...changed.items[0], uraian: 'Teks lain' };
  const state = applyServerPreparation(base(), changed, submission());
  assert.equal(state.serverPreparation?.itemIds['sourceReviews:Survei tahun sebelumnya'], undefined);
  assert.match(state.serverPreparation?.gaps.join(' ') ?? '', /AWAL-01/);
});

test('ticking boxes becomes one checklist PATCH with Ya / null', () => {
  const prev = applyServerPreparation(base(), checklist('DRAFT', 3, { 'KOOR-01': 'Ya' }), submission());
  const next = structuredClone(prev);
  next.project.preparation.sourceReviews['Survei tahun sebelumnya'] = true;
  next.project.preparation.coordination['Satker P2JN'] = false;
  const actions = preparationActions(prev, next);
  assert.deepEqual(actions, [{ kind: 'checklist', expected_version: 3, jawaban: [
    { item_id: items.find(i => i.kode === 'AWAL-01')!.item_id, jawaban: 'Ya' },
    { item_id: items.find(i => i.kode === 'KOOR-01')!.item_id, jawaban: null },
  ] }]);
});

test('status changes become submit and review calls', () => {
  const draft = applyServerPreparation(base(), checklist(), submission());
  const submitted = structuredClone(draft);
  submitted.project.preparation.reportApproval = 'Diajukan';
  assert.deepEqual(preparationActions(draft, submitted), [{ kind: 'submit', expected_version: 3 }]);

  const pending = applyServerPreparation(base(), checklist('DIAJUKAN'), submission('DIAJUKAN'));
  const revise = structuredClone(pending);
  revise.project.preparation.reportApproval = 'Perlu Revisi';
  revise.project.preparation.reviewerNote = '  Lengkapi RKK ';
  assert.deepEqual(preparationActions(pending, revise), [{ kind: 'review', expected_version: 3, keputusan: 'PERLU_REVISI', catatan: 'Lengkapi RKK' }]);
  const approve = structuredClone(pending);
  approve.project.preparation.reportApproval = 'Disetujui';
  assert.deepEqual(preparationActions(pending, approve), [{ kind: 'review', expected_version: 3, keputusan: 'DISETUJUI', catatan: '' }]);
});

test('changes the server cannot store return null (save is refused)', () => {
  const prev = applyServerPreparation(base(), checklist(), submission());
  const noteOnly = structuredClone(prev);
  noteOnly.project.preparation.reviewerNote = 'draft note';
  assert.equal(preparationActions(prev, noteOnly), null);
  const other = structuredClone(prev);
  other.productionApproval = 'Diajukan';
  assert.equal(preparationActions(prev, other), null);
  assert.equal(preparationActions(base(), base()), null); // not loaded from server
});

test('evidence slots DOK-01 and DOK-09 carry item id and linked document', () => {
  const list = checklist();
  list.items = list.items.map(item => item.kode === 'DOK-01' ? { ...item, bukti_dokumen_id: 55 } : item);
  const state = applyServerPreparation(base(), list, submission());
  assert.deepEqual(state.serverPreparation?.evidence, {
    'DOK-01': { itemId: items.find(i => i.kode === 'DOK-01')!.item_id, documentId: 55 },
    'DOK-09': { itemId: items.find(i => i.kode === 'DOK-09')!.item_id, documentId: null },
  });
});

test('only Laporan Pendahuluan and Program Mutu have a server document type', () => {
  assert.deepEqual(serverDocumentTarget('Laporan Pendahuluan'), { jenis: 'LAPORAN_PENDAHULUAN', kode: 'DOK-01' });
  assert.deepEqual(serverDocumentTarget('Program Mutu / Quality Management Plan'), { jenis: 'PROGRAM_MUTU', kode: 'DOK-09' });
  assert.equal(serverDocumentTarget('RMPK'), null);
});

test('a real R28 tick (applyPreparationCheck) becomes a checklist PATCH', () => {
  const prev = { ...applyServerPreparation(base(), checklist(), submission()), role: 'Penyedia Jasa / Ketua Tim' as const };
  const next = applyPreparationCheck(prev, 'sourceReviews', 'Survei tahun sebelumnya', true);
  assert.notEqual(next, prev);
  assert.deepEqual(preparationActions(prev, next), [{ kind: 'checklist', expected_version: 3, jawaban: [
    { item_id: items.find(i => i.kode === 'AWAL-01')!.item_id, jawaban: 'Ya' },
  ] }]);
});

test('a label used in two groups maps to the item of its own group', () => {
  const label = 'Rencana validasi per 200 km';
  const prev = { ...applyServerPreparation(base(), checklist(), submission()), role: 'Penyedia Jasa / Ketua Tim' as const };
  const next = applyPreparationCheck(prev, 'fieldPlan', label, true);
  assert.deepEqual(preparationActions(prev, next), [{ kind: 'checklist', expected_version: 3, jawaban: [
    { item_id: items.find(i => i.kode === 'LAP-05')!.item_id, jawaban: 'Ya' },
  ] }]);
});

test('a real R28 submit (with its local history) becomes one submit call', () => {
  const prev = applyServerPreparation(base(), checklist(), submission());
  const proposed = { ...prev, project: { ...prev.project, preparation: { ...prev.project.preparation, reportApproval: 'Diajukan' as const } } };
  const next = retainDecisionHistory(prev, proposed);
  assert.deepEqual(preparationActions(prev, next), [{ kind: 'submit', expected_version: 3 }]);
});

 test('P2: unchecked item with note stays unchecked; document gate needs evidence', () => {
  const list = checklist();
  list.items = list.items.map(i => i.kode === 'AWAL-01' ? {...i, keterangan:'Data belum tersedia'} : i.kode === 'DOK-01' ? {...i, jawaban:'Ya' as const} : i);
  const state = applyServerPreparation(base(), list, submission());
  assert.equal(state.serverPreparation?.answers?.['sourceReviews:Survei tahun sebelumnya']?.note,'Data belum tersedia');
  assert.equal(state.project.preparation.sourceReviews['Survei tahun sebelumnya'],false);
  assert.equal(state.project.preparation.documents['Laporan Pendahuluan'],false);
  list.items = list.items.map(i => i.kode === 'DOK-01' ? {...i,bukti_dokumen_id:55} : i);
  assert.equal(applyServerPreparation(base(),list,submission()).project.preparation.documents['Laporan Pendahuluan'],true);
});
 test('P2: note uses existing PATCH with version and preserves unchecked answer', async () => {
  const list = checklist();
  const state = applyServerPreparation(base(),list,submission());
  const id = list.items[0].item_id;
  await savePreparationItemNote(state,'sourceReviews:Survei tahun sebelumnya','Data belum tersedia', async <T>(path:string,init?:RequestInit):Promise<T> => {
    assert.equal(path,'/paket/7/checklist-persiapan');
    assert.equal(init?.method,'PATCH');
    assert.deepEqual(JSON.parse(String(init?.body)),{expected_version:3,jawaban:[{item_id:id,jawaban:null,keterangan:'Data belum tersedia'}]});
    return {data:{...list,items:list.items.map(i=>i.item_id===id?{...i,keterangan:'Data belum tersedia'}:i)}} as T;
  });
});
