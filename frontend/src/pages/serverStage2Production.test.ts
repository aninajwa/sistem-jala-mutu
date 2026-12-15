import assert from 'node:assert/strict';
import test from 'node:test';
import { blankPackageState } from '../workflow/packageStore';
import type { OperationalWorkflowState } from '../workflow/model';
import { applyServerStage2Production, stage2ProductionActions, type ServerStage2Production } from './serverStage2Production';

const data = (patch: Partial<ServerStage2Production['pengajuan']> = {}, produksi: ServerStage2Production['produksi'] = []): ServerStage2Production => ({
  paket_id: 14, produksi,
  pengajuan: { status: 'DRAFT', versi: 0, catatan_penyedia: '', catatan_pic: '', nomor_ba: '', diajukan_pada: null, direview_pada: null, efektif: false, ...patch },
});
const scoped = (): OperationalWorkflowState => {
  const state = blankPackageState();
  return { ...state, project: { ...state.project, id: '14', surveyTypes: ['IRI', 'PCI', 'Jembatan'] } };
};

test('a survey without a server test shows blank values, not the local baseline', () => {
  const state = applyServerStage2Production(scoped(), data());
  assert.equal(state.productionTests.IRI.trialKm, 0);
  assert.equal(state.productionTests.IRI.ratersAgree, false);
  assert.equal(state.productionTests.PCI.pciManual, scoped().productionTests.PCI.pciManual);
  assert.equal(state.productionApproval, 'Draft');
  assert.deepEqual(state.serverStage2Production, { versions: {}, submissionVersion: 0, status: 'DRAFT', efektif: false });
});

test('server tests, dates, failures and decision are mapped into R28 state', () => {
  const state = applyServerStage2Production(scoped(), data(
    { status: 'DISETUJUI', versi: 4, catatan_penyedia: 'Siap', catatan_pic: 'OK', nomor_ba: 'BA-7', efektif: true },
    [{ kode: 'PCI', hasil: { trialKm: 5, pciManual: true }, tanggal_uji: '2026-12-01', kegagalan: { 'PCI Manual': [{ reference: 'R1', methodReview: 'M', date: '2026-11-30' }] }, versi: 3 }],
  ));
  assert.equal(state.productionTests.PCI.trialKm, 5);
  assert.equal(state.productionTests.PCI.pciManual, true);
  assert.equal(state.productionTestDates?.PCI, '2026-12-01');
  assert.equal(state.productionFailures?.['PCI Manual']?.length, 1);
  assert.equal(state.productionApproval, 'Disetujui');
  assert.equal(state.productionApprovalBa, 'BA-7');
  assert.equal(state.productionApprovalNote, 'OK');
  assert.equal(state.productionSubmissionNote, 'Siap');
  assert.equal(state.bridgeInspectionPermit, true);
  assert.deepEqual(state.serverStage2Production?.versions, { PCI: 3 });
});

test('a test edit becomes one save call with its version, date and failures', () => {
  const prev = applyServerStage2Production(scoped(), data({}, [{ kode: 'IRI', hasil: { trialKm: 1 }, tanggal_uji: null, kegagalan: {}, versi: 2 }]));
  const next = { ...prev, productionTests: { ...prev.productionTests, IRI: { ...prev.productionTests.IRI, trialKm: 8 } }, productionTestDates: { IRI: '2026-12-04' } };
  const actions = stage2ProductionActions(prev, next);
  assert.equal(actions?.length, 1);
  const [save] = actions!;
  assert.equal(save.kind, 'save');
  if (save.kind !== 'save') return;
  assert.equal(save.kode, 'IRI');
  assert.equal(save.expected_version, 2);
  assert.equal(save.hasil.trialKm, 8);
  assert.equal(save.tanggal_uji, '2026-12-04');
  assert.deepEqual(save.kegagalan, {});
});

test('submit, decision and PIC note map to their calls; untouched state gives null', () => {
  const prev = applyServerStage2Production(scoped(), data({ status: 'DRAFT', versi: 1 }));
  assert.equal(stage2ProductionActions(prev, prev), null);
  assert.deepEqual(stage2ProductionActions(prev, { ...prev, productionApproval: 'Diajukan', productionSubmissionNote: ' Lengkap ' }),
    [{ kind: 'submit', expected_version: 1, catatan: 'Lengkap' }]);
  const submitted = applyServerStage2Production(scoped(), data({ status: 'DIAJUKAN', versi: 2 }));
  assert.deepEqual(stage2ProductionActions(submitted, { ...submitted, productionApproval: 'Disetujui', productionApprovalBa: 'BA-1', productionApprovalNote: '' }),
    [{ kind: 'review', expected_version: 2, keputusan: 'DISETUJUI', catatan: '', nomor_ba: 'BA-1' }]);
  assert.deepEqual(stage2ProductionActions(submitted, { ...submitted, productionApproval: 'Perlu Revisi', productionApprovalNote: 'Ulang' }),
    [{ kind: 'review', expected_version: 2, keputusan: 'PERLU_REVISI', catatan: 'Ulang', nomor_ba: '' }]);
  assert.deepEqual(stage2ProductionActions(submitted, { ...submitted, productionApprovalNote: 'Cek data' }),
    [{ kind: 'note', expected_version: 2, catatan: 'Cek data' }]);
});

test('a survey outside the package scope cannot be saved', () => {
  const prev = applyServerStage2Production(scoped(), data());
  const next = { ...prev, productionTests: { ...prev.productionTests, Lendutan: { ...prev.productionTests.Lendutan, trialKm: 3 } } };
  assert.throws(() => stage2ProductionActions(prev, next), /di luar lingkup/);
});

import {PCI_CALIBRATION_METHOD_KEY} from '../workflow/pciCalibrationMethod';
test('P2 production refuses PCI save and approval for an unconfirmed or mismatched calibration method',()=>{
 const prev=applyServerStage2Production(scoped(),data({},[{kode:'PCI',hasil:{pciManual:true},tanggal_uji:null,kegagalan:{},versi:1}]));
 prev.serverStage1Review={surveyVersions:{PCI:1},reviewVersions:{},submittedAnswers:{PCI:{[PCI_CALIBRATION_METHOD_KEY]:'ai'}},konfirmasi:{status:'DRAFT',versi:1,catatan:null,snapshot_sesuai:false,stage2_allowed:false}};
 const mismatch={...prev,productionTests:{...prev.productionTests,PCI:{...prev.productionTests.PCI,trialKm:6}}};
 assert.throws(()=>stage2ProductionActions(prev,mismatch),/Metode PCI/);
 assert.throws(()=>stage2ProductionActions(prev,{...prev,productionApproval:'Diajukan'}),/Metode PCI/);
 const aligned={...prev,productionTests:{...prev.productionTests,PCI:{...prev.productionTests.PCI,pciManual:false}}};
 assert.equal(stage2ProductionActions(prev,aligned)?.[0].kind,'save');
});
