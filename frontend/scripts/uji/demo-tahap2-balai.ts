/** Demo Tahap 2 · Balai approves alat dan metode (after demo-tahap2.ts). JM_DEMO=B for Paket B. */
import { alerts, bukaTahap, cek, closeAll, openAs, ringkasan, tugas } from './lib';
import { demoKey, KEPUTUSAN_T2, PAKET } from './demo-skenario';
import { shot } from './demo-lib';

const k = demoKey(), P = PAKET[k], D = KEPUTUSAN_T2(k), TAHAP = 'Tahap 2 · Validasi produksi';
const pic = await openAs('PIC');
console.log(`\nDemo Tahap 2 Balai · Paket ${k}`);
await bukaTahap(pic, P.kode, TAHAP);
await cek('PIC menyetujui alat dan metode', async () => {
  await pic.getByTestId('input-production-approval-ba').fill(D.ba);
  await pic.getByTestId('input-production-review-note').fill(D.catatan);
  await shot(pic, '24', 'balai-tahap2-keputusan');
  const btn = pic.getByRole('button', { name: 'Setujui alat dan metode' });
  if (!(await btn.isEnabled())) throw new Error('tombol nonaktif');
  await btn.click();
  await pic.waitForTimeout(3000);
  const err = await alerts(pic);
  if (err) throw new Error(err);
  await bukaTahap(pic, P.kode, TAHAP);
  await shot(pic, '25', 'balai-tahap2-disetujui');
  return (await pic.getByTestId('stage-nav-2').getAttribute('aria-label')) ?? '';
});
const provider = await openAs('PROVIDER');
await cek('Penyedia melihat hasil (notifikasi / Tahap 3A terbuka)', async () => {
  await tugas(provider, P.nama, /./, 30000).catch(() => '');
  await bukaTahap(provider, P.kode, 'Tahap 3A · Survei harian');
  await shot(provider, '30', 'penyedia-tahap3a-awal');
  return (await provider.getByTestId('stage-nav-2').getAttribute('aria-label')) ?? '';
});
ringkasan();
await closeAll();
