import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toScheduleAgenda, toServerAgenda } from './serverAgenda';

const row = (over: Record<string, unknown>) => ({ paket_id: 9, nama_paket: 'PW-TEST', judul: 'Verval 14 hari terlambat', pesan: 'Siklus ke-1',
  nada: 'danger', tautan: '/verification:Verval 14 hari', tenggat: '2026-11-18', urutan: 1, ...over });

test('server notifications with a due date become calendar agenda items', () => {
  const agenda = toServerAgenda([
    row({}),
    row({ judul: 'Kalibrasi alat segera berakhir', tautan: '/documents:Kalibrasi & personel', tenggat: '2026-12-20T00:00:00' }),
    row({ judul: 'Persiapan perlu revisi', tenggat: null }),
    row({ judul: 'Paket selesai', nada: 'success', tenggat: null }),
  ] as never);
  assert.equal(agenda.length, 2);
  assert.equal(agenda[0].dueDate, '2026-11-18');
  assert.equal(agenda[0].kind, 'cycle14');
  assert.equal(agenda[0].title, 'Verval 14 hari terlambat');
  assert.deepEqual(agenda[0].target, { module: 'workflow', packageId: '9', selection: '/verification:Verval 14 hari' });
  assert.equal(agenda[1].kind, 'calibration');
  assert.equal(agenda[1].dueDate, '2026-12-20');
  assert.equal(agenda[0].completed, false);
  assert.notEqual(agenda[0].id, agenda[1].id);
});

test('GET /jadwal items keep finished dates as completed history', () => {
  const agenda = toScheduleAgenda([
    { paket_id: 3, nama_paket: 'Paket 3', jenis: 'verval', judul: 'Jatuh tempo Verval siklus ke-1', tanggal: '2026-12-02', selesai: true, tautan: '/verification:Verval 14 hari' },
    { paket_id: 9, nama_paket: 'PW-TEST', jenis: 'termin', judul: 'Batas termin T1 (30%)', tanggal: '2026-02-28', selesai: false, tautan: '/reports:Penerimaan & termin' },
    { paket_id: 9, nama_paket: 'PW-TEST', jenis: 'kalibrasi', judul: 'tanpa tanggal', tanggal: null, selesai: false, tautan: '/documents:Kalibrasi & personel' },
  ]);
  assert.equal(agenda.length, 2);
  assert.equal(agenda[0].completed, true);
  assert.equal(agenda[0].kind, 'cycle14');
  assert.equal(agenda[1].completed, false);
  assert.equal(agenda[1].kind, 'long-term');
  assert.deepEqual(agenda[1].target, { module: 'workflow', packageId: '9', selection: '/reports:Penerimaan & termin' });
  assert.deepEqual(toScheduleAgenda(null), []);
});
