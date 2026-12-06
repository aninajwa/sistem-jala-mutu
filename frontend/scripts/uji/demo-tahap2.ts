/**
 * Demo Tahap 2 · Validasi produksi (Jembatan): Penyedia fills the 3 trial samples, report and checks, uploads the
 * trial report, submits; PIC Balai reviews. Run: node --import tsx scripts/uji/demo-tahap2.ts  (JM_DEMO=B for Paket B)
 */
import { alerts, bukaTahap, cek, closeAll, openAs, ringkasan, tugas } from './lib';
import { demoKey, PAKET, PRODUKSI } from './demo-skenario';
import { berkas, shot } from './demo-lib';

const k = demoKey(), P = PAKET[k], D = PRODUKSI(k), TAHAP = 'Tahap 2 · Validasi produksi';
const provider = await openAs('PROVIDER');
console.log(`\nDemo Tahap 2 · Paket ${k} (${P.kode})`);
await bukaTahap(provider, P.kode, TAHAP);
await shot(provider, '20', 'penyedia-tahap2-awal');

await cek('Penyedia mengisi sampel, laporan dan centang uji coba', async () => {
  const main = provider.locator('main');
  await main.getByRole('combobox', { name: 'Sumber data hasil uji' }).selectOption({ label: D.sumber });
  await provider.waitForTimeout(800);
  for (const [label, value] of Object.entries(D.teks)) {
    const f = main.getByLabel(label, { exact: true }).first();
    if (!(await f.count())) { console.log(`    (field "${label}" tidak ada)`); continue; }
    if ((await f.inputValue()) !== value) { await f.fill(value); await f.blur(); await provider.waitForTimeout(400); }
  }
  for (const name of D.centang) { const c = main.getByRole('checkbox', { name }); if (!(await c.isChecked())) { await c.check(); await provider.waitForTimeout(400); } }
  await provider.waitForTimeout(1500);
  const err = await alerts(provider);
  if (err) throw new Error(err);
  return (await provider.locator('.stage2-selection-status').innerText()).replace(/\s+/g, ' ');
});

await cek('Penyedia mengunggah laporan uji coba (PDF)', async () => {
  const file = berkas('03-TAHAP-2-VALIDASI-PRODUKSI', `${k}-T2-laporan-uji-coba-jembatan.pdf`, 'Laporan uji coba pemeriksaan jembatan', [
    `Paket: ${P.kode}`, `Sampel 1: ${D.teks['Sampel 1 · ID / nama jembatan']} (inventarisasi, 2 bentang x 21 m)`,
    `Sampel 2: ${D.teks['Sampel 2 · Jembatan rangka baja']} (detail, bentang 45 m)`, `Sampel 3: ${D.teks['Sampel 3 · Jembatan beton bertulang']} (detail, bentang 18 m)`,
    'BAB I-IV: lihat isian aplikasi. Lampiran: formulir, foto, sketsa (SIMULASI).']);
  const [chooser] = await Promise.all([provider.waitForEvent('filechooser', { timeout: 15000 }), provider.getByRole('button', { name: 'Unggah berkas' }).first().click()]);
  await chooser.setFiles(file);
  await provider.getByText(`${k}-T2-laporan-uji-coba-jembatan.pdf`).first().waitFor({ timeout: 30000 });
  return 'terunggah';
});

await cek('Penyedia mengajukan hasil uji', async () => {
  const note = provider.getByLabel('Catatan / keterangan Penyedia');
  if (await note.count()) await note.fill(D.catatan);
  await shot(provider, '21', 'penyedia-tahap2-terisi');
  const btn = provider.getByRole('button', { name: 'Ajukan hasil uji' });
  if (!(await btn.isEnabled())) throw new Error(`tombol nonaktif: ${(await provider.locator('.stage2-blockers').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 400)}`);
  await btn.click();
  await provider.waitForTimeout(3000);
  const err = await alerts(provider);
  if (err) throw new Error(err);
  await bukaTahap(provider, P.kode, TAHAP);
  await shot(provider, '22', 'penyedia-tahap2-diajukan');
  return (await provider.locator('main').innerText()).match(/Diajukan[^\n]*/)?.[0] ?? 'diajukan';
});

const pic = await openAs('PIC');
await cek('PIC mendapat tugas validasi produksi', () => tugas(pic, P.nama, /produksi|Validasi/i, 60000));
await bukaTahap(pic, P.kode, TAHAP);
await shot(pic, '23', 'balai-tahap2-pemeriksaan');
ringkasan();
await closeAll();
