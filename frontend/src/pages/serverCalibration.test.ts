import assert from 'node:assert/strict';
import test from 'node:test';
import type { CalibrationRecord } from '../workflow/model';
import { blankPackageState } from '../workflow/packageStore';
import { applyServerCalibration, applyServerScope, calibrationActions, surveyKode, type ServerCalibrationRow } from './serverCalibration';

const row = (patch: Partial<ServerCalibrationRow> = {}): ServerCalibrationRow => ({
  kalibrasi_id: 41, jenis: 'RELATIF', standar: 'Prosedur Bina Marga', tgl_kalibrasi: '2026-10-01', berlaku_sd: '2027-10-01',
  status: 'DRAFT', versi: 2, dokumen_id: null, kualifikasi_valid: true, pelatihan_terverifikasi: false, referensi_sertifikat: 'CERT-1',
  alat_survei: { nama_alat: 'Odometer', nomor_seri: 'SN-1', tahun_perolehan: 2024, kondisi: 'Baik', jenis_survei: { kode: 'LALU_LINTAS' } },
  anggota_tim: { personel: { nama: 'Budi' } }, ...patch,
});
const loaded = () => applyServerCalibration(blankPackageState(), [row()]);

test('survey type codes match jenis_survei.kode', () => {
  assert.equal(surveyKode('IRI'), 'IRI');
  assert.equal(surveyKode('Lalu Lintas'), 'LALU_LINTAS');
  assert.equal(surveyKode('Lendutan'), 'LENDUTAN');
});

test('server rows replace local calibrations and keep versions', () => {
  const state = loaded();
  assert.deepEqual(state.calibrations, [{
    id: 'KAL-41', equipment: 'Odometer', serialNumber: 'SN-1', year: 2024, condition: 'Baik', calibrationKind: 'Relatif berkala',
    lastCalibrated: '2026-10-01', dueDate: '2027-10-01', personInCharge: 'Budi', qualificationValid: true, trainingVerified: false,
    standardReference: 'Prosedur Bina Marga', certificateReference: 'CERT-1', surveyType: 'Lalu Lintas',
  } satisfies CalibrationRecord]);
  assert.deepEqual(state.serverCalibration, { versions: { 'KAL-41': 2 }, statuses: { 'KAL-41': 'DRAFT' } });
});

test('a new R28 row becomes one create call', () => {
  const prev = loaded();
  const rec: CalibrationRecord = { ...prev.calibrations[0], id: 'CAL-123', equipment: ' GPS ', serialNumber: 'G-9', surveyType: 'IRI', calibrationKind: 'Referensi tahunan', certificateReference: '' };
  const actions = calibrationActions(prev, { ...prev, calibrations: [...prev.calibrations, rec] });
  assert.deepEqual(actions, [{ kind: 'create', data: {
    jenis_survei_kode: 'IRI', nama_alat: 'GPS', nomor_seri: 'G-9', tahun_perolehan: 2024, kondisi: 'Baik', jenis: 'REFERENSI',
    standar: 'Prosedur Bina Marga', tgl_kalibrasi: '2026-10-01', berlaku_sd: '2027-10-01', referensi_sertifikat: null,
    penanggung_jawab: 'Budi', kualifikasi_valid: true, pelatihan_terverifikasi: false,
  } }]);
});

test('an edited row becomes one update call with its version', () => {
  const prev = loaded();
  const next = { ...prev, calibrations: prev.calibrations.map(r => ({ ...r, trainingVerified: true })) };
  const actions = calibrationActions(prev, next);
  assert.equal(actions?.length, 1);
  assert.deepEqual({ ...actions![0], data: undefined }, { kind: 'update', kalibrasiId: 41, expected_version: 2, data: undefined });
  assert.equal(actions![0].data.pelatihan_terverifikasi, true);
});

test('no calibration change gives null; removal is refused', () => {
  const prev = loaded();
  assert.equal(calibrationActions(prev, { ...prev, calibrations: prev.calibrations.map(r => ({ ...r })) }), null);
  assert.throws(() => calibrationActions(prev, { ...prev, calibrations: [] }), /Hapus/);
  assert.equal(calibrationActions(blankPackageState(), loaded()), null);
});

test('declared scope sets the package survey types in R28 order', () => {
  const state = applyServerScope(blankPackageState(), [{ kode: 'LALU_LINTAS' }, { kode: 'IRI' }, { kode: 'UNKNOWN' }]);
  assert.deepEqual(state.project.surveyTypes, ['IRI', 'Lalu Lintas']);
});

test('master ids hydrated separately and equal-name change sends actual ID',()=>{
 const prev=applyServerCalibration(blankPackageState(),[row({alat_id:8,anggota_tim:{personel:{personel_id:11,nama:'Budi'}}})]);
 assert.deepEqual(prev.serverCalibration?.identities,{'KAL-41':{alatId:8,personelId:11}});
 const rec={...prev.calibrations[0],serverEquipmentId:8,serverPersonId:12};
 const actions=calibrationActions(prev,{...prev,calibrations:[rec]});
 assert.equal(actions?.[0].data.personel_id,12);assert.equal(actions?.[0].data.alat_id,8);
 assert.equal(calibrationActions(prev,{...prev,calibrations:[{...rec,serverPersonId:11}]}),null);
 assert.throws(()=>calibrationActions(prev,{...prev,calibrations:[{...rec,serverEquipmentId:9}]}),/tidak boleh diganti/);
});
test('unknown survey does not silently become IRI',()=>{const prev=applyServerCalibration(blankPackageState(),[row({alat_survei:{...row().alat_survei!,jenis_survei:{kode:'UNKNOWN'}}})]);assert.equal(prev.calibrations[0].surveyType,undefined);assert.equal(calibrationActions(prev,{...prev,calibrations:[{...prev.calibrations[0]}]}),null);});
