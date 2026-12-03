import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toServerAgenda } from './serverAgenda';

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
