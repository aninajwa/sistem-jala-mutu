import assert from 'node:assert/strict';
import test from 'node:test';
import { blankPackageState } from '../workflow/packageStore';
import { PCI_CALIBRATION_METHOD_KEY, submittedPciMethod, submittedCalibrationAnswers, pciProductionMethodMatches } from '../workflow/pciCalibrationMethod';
import { calibrationEntryIsCurrent } from '../workflow/calibrationReview';
import type { CalibrationReview } from '../workflow/model';
import { applyServerStage1Review, memoryAnswerStore, stage1ReviewActions, type ServerStage1Review } from './serverStage1Review';

const server = (): ServerStage1Review => ({
  paket_id: 7,
  survei: [{ kode: 'IRI', jawaban_form: { 'q:1': 'Ya' }, checklist_selesai: true, versi: 3 }],
  review: [{
    kode: 'IRI', subjek: 'Hasil kalibrasi', hasil: 'Perlu klarifikasi', catatan: 'Lengkapi tabel', referensi_bukti: '',
    tanda_sumber: 'abc', diperiksa_pada: '2026-12-03', tanggapan: null, versi: 2, terkini: true,
    riwayat: [{ result: 'Sesuai', note: 'awal', evidenceReference: '', reviewedAt: '2026-12-01', sourceSignature: 'old', response: null }],
  }],
  konfirmasi: { status: 'PERLU_REVISI', versi: 4, catatan: 'IRI · Hasil kalibrasi', snapshot_sesuai: true, stage2_allowed: false },
});
const base = () => { const s = blankPackageState(); s.project = { ...s.project, id: '7', surveyTypes: ['IRI', 'PCI'] }; return s; };

test('server data fills R28 checklist flags, review sections and the answer store', () => {
  const store = memoryAnswerStore();
  const state = applyServerStage1Review(base(), server(), store);
  assert.equal(state.calibrationChecklist.IRI, true);
  assert.equal(state.calibrationChecklist.PCI, false);
  assert.deepEqual(state.serverStage1Review?.submittedAnswers?.IRI, { 'q:1': 'Ya' });
  const entry = state.calibrationReviews?.IRI?.sections?.['Hasil kalibrasi'];
  assert.equal(entry?.result, 'Perlu klarifikasi');
  assert.equal(entry?.sourceSignature, 'abc');
  assert.deepEqual(entry?.history?.[0], { result: 'Sesuai', note: 'awal', evidenceReference: '', reviewedAt: '2026-12-01', reviewer: 'PIC Balai / Pengguna Jasa', sourceSignature: 'old' });
  assert.deepEqual(store.read(state, 'IRI'), { 'q:1': 'Ya' });
  assert.deepEqual(state.serverStage1Review?.surveyVersions, { IRI: 3 });
  assert.equal(state.serverStage1Review?.konfirmasi.status, 'PERLU_REVISI');
});

test('"Simpan hasil checklist" sends the form answers with the survey version', () => {
  const store = memoryAnswerStore();
  const prev = applyServerStage1Review(base(), { ...server(), survei: [{kode:'PCI',jawaban_form:{[PCI_CALIBRATION_METHOD_KEY]:'manual'},checklist_selesai:false,versi:2}] }, store);
  store.write(prev, 'PCI', { 'q:9': 'Tidak' }, 0);
  const next = { ...prev, calibrationChecklist: { ...prev.calibrationChecklist, PCI: true } };
  assert.deepEqual(stage1ReviewActions(prev, next, store), [{ kind: 'checklist', kode: 'PCI', expected_version: 2, jawaban: { 'q:9': 'Tidak', [PCI_CALIBRATION_METHOD_KEY]:'manual' }, selesai: true }]);
});

test('a PIC review of one subject and a provider response map to their calls', () => {
  const store = memoryAnswerStore();
  const prev = applyServerStage1Review(base(), server(), store);
  const sections = prev.calibrationReviews!.IRI!.sections!;
  const reviewed: CalibrationReview = { ...prev.calibrationReviews!.IRI!, sections: { ...sections,
    'Alat dan personel': { result: 'Sesuai', note: ' cocok ', evidenceReference: '', reviewedAt: '2026-12-03', reviewer: 'PIC Balai / Pengguna Jasa', sourceSignature: 'sig1', history: [] } } };
  assert.deepEqual(stage1ReviewActions(prev, { ...prev, calibrationReviews: { IRI: reviewed } }, store), [
    { kind: 'review', kode: 'IRI', subjek: 'Alat dan personel', expected_version: 0, hasil: 'Sesuai', catatan: 'cocok', referensi_bukti: '', tanda_sumber: 'sig1' },
  ]);
  const responded: CalibrationReview = { ...prev.calibrationReviews!.IRI!, sections: { ...sections,
    'Hasil kalibrasi': { ...sections['Hasil kalibrasi']!, response: { note: 'Sudah', reference: 'R-1', respondedAt: '2026-12-03' } } } };
  assert.deepEqual(stage1ReviewActions(prev, { ...prev, calibrationReviews: { IRI: responded } }, store), [
    { kind: 'response', kode: 'IRI', subjek: 'Hasil kalibrasi', expected_version: 2, catatan: 'Sudah', referensi: 'R-1' },
  ]);
});

test('unrelated commits and unloaded packages give null', () => {
  const store = memoryAnswerStore();
  const prev = applyServerStage1Review(base(), server(), store);
  assert.equal(stage1ReviewActions(prev, { ...prev, corrections: [] }, store), null);
  assert.equal(stage1ReviewActions(base(), { ...base(), calibrationChecklist: { ...base().calibrationChecklist, IRI: true } }, store), null);
});


test('P2 PCI legacy payload remains unidentified and cannot count as complete',()=>{
 const state=applyServerStage1Review(base(),{...server(),survei:[{kode:'PCI',jawaban_form:{'q:1':'Ya'},checklist_selesai:true,versi:3}],review:[{...server().review[0],kode:'PCI'}]},memoryAnswerStore());
 assert.equal(state.calibrationChecklist.PCI,false);
 assert.equal(submittedCalibrationAnswers(state,'PCI'),undefined);
 assert.equal(calibrationEntryIsCurrent(state,'PCI','Hasil kalibrasi'),false);
 assert.equal(pciProductionMethodMatches(state),false);
 assert.equal(state.serverStage1Review?.surveyVersions.PCI,3);
});
test('P2 PCI methods use separate answer stores and retain explicit server identity',()=>{
 const store=memoryAnswerStore();
 const make=(method:'manual'|'ai',version:number)=>applyServerStage1Review(base(),{...server(),survei:[{kode:'PCI',jawaban_form:{[PCI_CALIBRATION_METHOD_KEY]:method,'q:1':method},checklist_selesai:true,versi:version}]},store);
 const manual=make('manual',1),ai=make('ai',2);
 assert.equal(store.read(manual,'PCI')['q:1'],'manual');
 assert.equal(store.read(ai,'PCI')['q:1'],'ai');
 assert.equal(submittedPciMethod(submittedCalibrationAnswers(ai,'PCI')),'ai');
 assert.equal(ai.productionTests.PCI.pciManual,false);
 assert.equal(pciProductionMethodMatches(ai),true);
 assert.equal(pciProductionMethodMatches({...ai,productionTests:{...ai.productionTests,PCI:{...ai.productionTests.PCI,pciManual:true}}}),false);
});
