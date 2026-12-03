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
  assert.deepEqual(toCompliance(null), { perJenis: [], perBalai: [] });
});
