import assert from 'node:assert/strict';
import test from 'node:test';
import { blankPackageState } from '../workflow/packageStore';
import type { DailySurveyRecord } from '../workflow/model';
import { applyServerDaily, applyServerRoutes, dailyActions, type ServerDailyRow } from './serverStage3Daily';

const row = (patch: Partial<ServerDailyRow> = {}): ServerDailyRow => ({
  sesi_id: 31, jenis_kode: 'IRI', ruas_id: 7, tanggal: '2026-12-03', jam_mulai: '08:30:00', lajur: 'L1', arah: 'Normal', cuaca: 'Cerah',
  kondisi_permukaan: 'Kering', panjang_km: 2.5, status: 'Tercatat', versi: 2,
  data: { date: '2026-12-03', time: '08:30', lengthKm: 2.5, lane: 'L1', operator: 'Budi', rawValue: 'IRI-RAW-01', poi: 'Jembatan A',
    dailyToolCheck: { GPS: true }, technicalData: { iriClass: 'Kelas 1' }, state: 'Tercatat' }, ...patch,
});
const routed = () => applyServerRoutes({ ...blankPackageState(), serverWorkObjects: {enabled:false,data:null}, project: { ...blankPackageState().project, id: '14', surveyTypes: ['IRI'] } },
  [{ ruas_id: 7, nomor_ruas: '001', nama_ruas: 'Jalan Uji' }]);

test('package roads come from the server and keep their ids', () => {
  const state = routed();
  assert.deepEqual(state.project.routes, ['001 Jalan Uji']);
  assert.deepEqual(state.serverRoutes, { '001 Jalan Uji': 7 });
});

test('server sessions become R28 daily records with their R28 fields', () => {
  const state = applyServerDaily(routed(), [row(), row({ sesi_id: 2, data: null, status: null, versi: 0, jam_mulai: null })]);
  const [record, legacy] = state.dailyRecords;
  assert.equal(record.id, 'SESI-31');
  assert.equal(record.road, '001 Jalan Uji');
  assert.equal(record.surveyType, 'IRI');
  assert.equal(record.time, '08:30');
  assert.equal(record.rawValue, 'IRI-RAW-01');
  assert.equal(record.poi, 'Jembatan A');
  assert.equal(record.dailyToolCheck.GPS, true);
  assert.equal(legacy.id, 'SESI-2');
  assert.equal(legacy.operator, '');
  assert.deepEqual(state.serverDaily, { versions: { 'SESI-31': 2, 'SESI-2': 0 } });
});

test('a new record is one create call; an edit sends the record version', () => {
  const prev = applyServerDaily(routed(), [row()]);
  const fresh: DailySurveyRecord = { ...prev.dailyRecords[0], id: 'HARIAN-1', rawValue: 'BARU' };
  const created = dailyActions(prev, { ...prev, dailyRecords: [...prev.dailyRecords, fresh] });
  assert.equal(created?.length, 1);
  assert.equal(created![0].sesiId, null);
  assert.equal(created![0].expected_version, 0);
  assert.equal(created![0].ruas_id, 7);
  assert.equal(created![0].jenis_survei_kode, 'IRI');
  assert.equal(created![0].data.rawValue, 'BARU');
  assert.equal('id' in created![0].data, false);
  const edited = dailyActions(prev, { ...prev, dailyRecords: [{ ...prev.dailyRecords[0], lengthKm: 3 }] });
  assert.deepEqual(edited?.map(a => [a.sesiId, a.expected_version, a.data.lengthKm]), [[31, 2, 3]]);
  assert.equal(dailyActions(prev, { ...prev }), null);
});

test('removing a record, editing a legacy session or an unknown road is refused', () => {
  const prev = applyServerDaily(routed(), [row(), row({ sesi_id: 2, data: null, status: null, versi: 0 })]);
  assert.throws(() => dailyActions(prev, { ...prev, dailyRecords: prev.dailyRecords.slice(1) }), /Hapus kegiatan/);
  assert.throws(() => dailyActions(prev, { ...prev, dailyRecords: prev.dailyRecords.map(r => r.id === 'SESI-2' ? { ...r, lengthKm: 9 } : r) }), /Sesi lama/);
  const fresh: DailySurveyRecord = { ...prev.dailyRecords[0], id: 'HARIAN-2', road: 'Ruas lain' };
  assert.throws(() => dailyActions(prev, { ...prev, dailyRecords: [...prev.dailyRecords, fresh] }), /Ruas/);
});

test('daily adapter rejects write if the object capability failed to load',()=>{const prev=applyServerDaily(routed(),[row()]);const next={...prev,serverWorkObjects:undefined,dailyRecords:[{...prev.dailyRecords[0],lengthKm:3}]};assert.throws(()=>dailyActions(prev,next),/belum termuat/);});

test('P3 legacy missing observations are not marked compliant',()=>{const state=applyServerDaily(routed(),[row({data:null,kondisi_permukaan:null})]);const record=state.dailyRecords[0];assert.equal(record.surfaceDry,false);assert.equal(record.glareFree,false);assert.equal(record.speedAndLaneCompliant,false);});
test('P3 notes and element details survive adapter roundtrip without changing checklist flags',()=>{const prev=applyServerDaily(routed(),[row()]);const technicalData={...prev.dailyRecords[0].technicalData,'p3-note:GPS':'Pemeriksaan dilakukan',p3BridgeElements:'[]'};const next={...prev,dailyRecords:[{...prev.dailyRecords[0],technicalData}]};const action=dailyActions(prev,next)![0];assert.deepEqual(action.data.technicalData,technicalData);assert.deepEqual(action.data.dailyToolCheck,{GPS:true});});
