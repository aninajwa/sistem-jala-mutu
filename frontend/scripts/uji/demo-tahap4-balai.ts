/**
 * Demo Tahap 4 · Balai side, Paket A (default) or B (JM_DEMO=B): PIC fills the V&V Bertahap form for Jembatan,
 * uploads its evidence and drafts the BA V&V Bertahap.
 * Run: node --import tsx scripts/uji/demo-tahap4-balai.ts
 */
import { alerts, bukaTahap, cek, closeAll, openAs, ringkasan } from './lib';
import { demoKey, PAKET, VV_BERTAHAP } from './demo-skenario';
import { berkas, formSumber, isiSumber, shot } from './demo-lib';

const k = demoKey(), P = PAKET[k], TAHAP = 'Tahap 4 · Gerbang RNI/LRS';
const pic = await openAs('PIC');
console.log(`\nDemo Tahap 4 Balai · Paket ${k} (${P.kode})`);
await bukaTahap(pic, P.kode, TAHAP);
const tab = async (name: string) => { await pic.getByRole('button', { name, exact: true }).click(); await pic.waitForTimeout(1000); };
const sisa = async () => (await pic.getByText(/isian perlu dilengkapi/).allInnerTexts()).join(' ').trim();

await cek('PIC mengisi form V&V Bertahap Jembatan', async () => {
  await tab('V&V Bertahap');
  const n = await isiSumber(pic, formSumber(pic), VV_BERTAHAP);
  await pic.waitForTimeout(1500);
  await shot(pic, '84', 'balai-tahap4-vv-bertahap');
  const left = await sisa();
  if (left) {
    await pic.locator('select[aria-label="Filter checklist sumber"]').selectOption({ label: 'Belum dijawab' }).catch(() => {});
    await pic.waitForTimeout(800);
    const open = await pic.evaluate(() => [...document.querySelectorAll('input:not([type=radio]):not([type=checkbox]),textarea')]
      .filter(e => (e as HTMLElement).offsetParent && !(e as HTMLInputElement).value).map(e => e.getAttribute('aria-label')).slice(0, 25));
    throw new Error(`${n} grup dijawab; ${left}\n     kosong: ${open.join(' | ')}`);
  }
  return `${n} grup pilihan dijawab, isian wajib lengkap`;
});
await cek('MUAT ULANG: V&V Bertahap tersimpan di server', async () => {
  await pic.waitForTimeout(3000);
  await pic.reload({ waitUntil: 'domcontentloaded' });
  await bukaTahap(pic, P.kode, TAHAP);
  await tab('V&V Bertahap');
  await pic.waitForTimeout(1500);
  const left = await sisa();
  if (left) throw new Error(left);
  return 'lengkap setelah muat ulang';
});
for (const [jenis, name, title] of [
  ['Daftar jembatan yang diperiksa hingga tahap ini', `${k}-T4-daftar-jembatan-diperiksa.pdf`, 'Daftar jembatan yang diperiksa (6 jembatan Rutin)'],
  ['Berita acara verifikasi lapangan', `${k}-T4-ba-verifikasi-lapangan.pdf`, 'Berita acara verifikasi lapangan JBT-SIM-04'],
] as const) {
  await cek(`PIC mengunggah "${jenis}"`, async () => {
    await tab('V&V Bertahap');
    await pic.getByRole('combobox', { name: 'Jenis dokumen' }).selectOption({ label: jenis });
    await pic.waitForTimeout(800);
    if (await pic.getByText(name).count()) return 'sudah ada';
    const file = berkas('07-TAHAP-4-GERBANG-RNI-LRS', name, title, [`Paket: ${P.kode}`, 'JBT-SIM-01 s.d. JBT-SIM-06 · Pemeriksaan Rutin · 4-11 November 2026',
      'Sampel verifikasi lapangan: JBT-SIM-04 (sandaran kanan, pangkal A2) - Sesuai setelah Tindakan Perbaikan kasus 1']);
    const [chooser] = await Promise.all([pic.waitForEvent('filechooser', { timeout: 15000 }), pic.getByRole('button', { name: 'Unggah berkas' }).first().click()]);
    await chooser.setFiles(file);
    await pic.getByText(name).first().waitFor({ timeout: 30000 });
    return 'terunggah';
  });
}
// shortcut: per-activity evidence ("Simpan bukti", baScopedEvidence) has no server table yet and is refused as unwired;
// the demo shows the BA V&V Bertahap template instead.
await cek('PIC membuka BA V&V Bertahap (Dokumen Mutu)', async () => {
  await tab('BA');
  await pic.getByRole('button', { name: 'Susun BA V&V Bertahap' }).click();
  await pic.waitForTimeout(2500);
  await shot(pic, '85', 'balai-tahap4-ba-vv-bertahap');
  return (await pic.locator('main').innerText()).match(/\d+ dari \d+ isian wajib lengkap/)?.[0] ?? 'tampil';
});
ringkasan();
await closeAll();
