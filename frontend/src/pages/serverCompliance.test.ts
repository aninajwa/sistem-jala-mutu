import { test } from 'node:test';
import assert from 'node:assert/strict';
import { complianceText, toCompliance } from './serverCompliance';

test('percent text shows a dash when nothing is due yet', () => {
  assert.equal(complianceText(56), '56%');
  assert.equal(complianceText(null), '–');
});

test('server payload is normalised; bad input gives empty lists', () => {
  const c = toCompliance({ per_jenis: [{ kode: 'IRI', nama: 'IRI', paket: 4, sesi: 2, km: '1.5', uji: 9, konsisten: 5, kasus_terbuka: 0, kepatuhan_persen: 56 }],
    per_balai: [{ nama: 'Balai A', peringkat: 1, paket: 6, siklus_jatuh_tempo: 4, siklus_tepat_waktu: 4, siklus_diterima: 4, kasus_terbuka: 0, audit3_lulus: 2, kepatuhan_persen: 100 }] });
  assert.equal(c.perJenis[0].km, 1.5);
  assert.equal(c.perBalai[0].peringkat, 1);
  assert.deepEqual(toCompliance(null).perJenis, []);
  assert.deepEqual(toCompliance(null).perBalai, []);
});

test('KAK fields: validation pass rate, Balai score, summary and monthly trend', () => {
  const c = toCompliance({
    per_jenis: [{ kode: 'IRI', nama: 'IRI', uji_coba_diajukan: 3, uji_coba_disetujui: 3, lulus_validasi_persen: 100 }],
    per_balai: [{ nama: 'Balai A', peringkat: 1, skor_persen: 85, konsisten_persen: 56, tindak_lanjut_persen: 100, kasus_total: 6, kasus_ditutup: 6 }],
    ringkasan: { kasus_total: 6, kasus_ditutup: 6, kasus_terbuka: 0, tindak_lanjut_persen: 100, uji: 9, konsisten: 5, lulus_validasi_persen: null },
    tren_bulanan: [{ bulan: '2026-11', uji: 8, konsisten: 4, kepatuhan_persen: 50 }, { bulan: '2026-12', uji: 0, konsisten: 0, kepatuhan_persen: null }],
  });
  assert.equal(c.perJenis[0].lulus_validasi_persen, 100);
  assert.equal(c.perBalai[0].skor_persen, 85);
  assert.equal(c.perBalai[0].tindak_lanjut_persen, 100);
  assert.equal(c.ringkasan.tindak_lanjut_persen, 100);
  assert.equal(c.ringkasan.lulus_validasi_persen, null);
  assert.deepEqual(c.trenBulanan.map(t => t.kepatuhan_persen), [50, null]);
  assert.deepEqual(toCompliance(null).trenBulanan, []);
});
