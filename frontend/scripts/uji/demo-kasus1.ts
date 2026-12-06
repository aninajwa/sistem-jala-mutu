/**
 * Demo Tindakan Perbaikan kasus 1 (from Balai's Tahap 3B finding on JBT-SIM-04) for Paket A (default) or B (JM_DEMO=B).
 * Each step runs only when the case is in the status it needs, so the script can be re-run after a stop.
 * Run: node --import tsx scripts/uji/demo-kasus1.ts   (JM_PROBE=1 prints the Penyedia screen at the end)
 */
import { readFileSync } from 'node:fs';
import type { Page } from 'playwright';
import { alerts, cek, closeAll, openAs, ringkasan } from './lib';
import { demoKey, KASUS1, PAKET } from './demo-skenario';
import { berkas, shot } from './demo-lib';

const k = demoKey(), P = PAKET[k];
console.log(`\nDemo Tindakan Perbaikan kasus 1 · Paket ${k} (${P.kode})`);

/** Open the package's verval case from the Tindakan Perbaikan menu; returns the status shown on the case page. */
async function bukaKasus(page: Page, submenu?: string): Promise<string> {
  await page.locator('nav').getByText('Tindakan Perbaikan', { exact: true }).first().click(); // not the breadcrumb
  await page.waitForTimeout(2500);
  if (submenu) { await page.locator('nav').getByText(submenu, { exact: true }).first().click(); await page.waitForTimeout(2000); }
  // Each case card/row has one action button named "<action> KOR-… — <package name>".
  const button = page.getByRole('button', { name: new RegExp(`KOR-\\S+ — ${P.nama.replace(/[()·]/g, '.')}$`) }).first();
  if (!(await button.waitFor({ timeout: 15000 }).then(() => true, () => false))) return 'tidak ada tugas';
  await button.click();
  await page.getByRole('button', { name: 'Kembali ke Tindakan Perbaikan' }).waitFor({ timeout: 15000 });
  await page.waitForTimeout(1500);
  // Case header: "KOR-…", "<source> · <survey>", then the display status (src/workflow/correctionPresentation.ts).
  // The sidebar has a "Verifikasi Ulang" submenu, so the status is read relative to the case id.
  const lines = (await page.locator('body').innerText()).split('\n').map(l => l.trim()).filter(Boolean);
  const at = lines.findIndex(l => /^KOR-\S+$/.test(l));
  return at >= 0 ? lines[at + 2] ?? '' : '';
}
const pick = (page: Page, opt: string) => page.locator('select', { has: page.locator('option', { hasText: opt }) }).first();
const pdf = (name: string, title: string, lines: string[]) => berkas('06-TINDAKAN-PERBAIKAN-KASUS-1', name, title, [`Paket: ${P.kode}`, `Kasus: ${KASUS1.temuan}`, ...lines]);

let provider = await openAs('PROVIDER');
let status = '';
await cek('Penyedia membuka kasus dari Tindakan Perbaikan', async () => {
  await shot(provider, '55', 'penyedia-tindakan-perbaikan-tugas');
  status = await bukaKasus(provider);
  return `${(await provider.getByText(/^KOR-/).first().innerText().catch(() => '-')).trim()} · ${status}`;
});

if (status === 'Perlu Ditindaklanjuti') {
  await cek('Penyedia menyusun rencana tindakan & menyimpan draf', async () => {
    await provider.getByRole('button', { name: 'Rencana tindakan', exact: true }).click();
    await provider.getByLabel('Penanggung jawab pelaksanaan').fill(KASUS1.pj);
    await provider.getByLabel(/Tenggat rencana/).fill(KASUS1.target).catch(() => {});
    await pick(provider, 'Pilih akar masalah').selectOption({ label: KASUS1.akar });
    await pick(provider, 'Pilih validitas data').selectOption({ label: KASUS1.validitas });
    await pick(provider, 'Pilih tindakan').selectOption({ label: KASUS1.aksi });
    await provider.getByLabel(/Rencana tindakan dan cara pembuktian/).fill(KASUS1.rencana);
    await provider.getByLabel('Keterangan bukti dan referensi sumber').fill(KASUS1.bukti);
    const name = `${k}-TP1-rencana-ambil-ulang-foto-${KASUS1.sampel}.pdf`;
    if (!(await provider.getByText(name).count())) {
      await provider.locator('input[type=file]').first().setInputFiles(pdf(name, `Rencana tindakan perbaikan · ${KASUS1.sampel}`,
        [`Akar masalah: ${KASUS1.akar}`, `Tindakan: ${KASUS1.aksi}`, `Rencana: ${KASUS1.rencana}`]));
      await provider.getByText(name).first().waitFor({ timeout: 30000 });
    }
    await shot(provider, '56', 'penyedia-tp1-rencana');
    await provider.getByRole('button', { name: 'Simpan draf & lanjut' }).click();
    await provider.waitForTimeout(3000);
    const err = await alerts(provider);
    if (err) throw new Error(err);
    return 'draf tersimpan';
  });
  await cek('Penyedia mengajukan usulan ke Balai', async () => {
    await provider.getByRole('button', { name: 'Verifikasi internal & ajukan', exact: true }).click();
    await provider.waitForTimeout(800);
    await provider.getByRole('button', { name: 'Catat pengajuan' }).click();
    await provider.waitForTimeout(3000);
    const err = await alerts(provider);
    if (err) throw new Error(err);
    await shot(provider, '57', 'penyedia-tp1-diajukan');
    return (await provider.getByText(/Menunggu Persetujuan|Diajukan/).first().innerText()).trim();
  });
}

let pic = await openAs('PIC');
await cek('PIC membuka usulan kasus 1', async () => (status = await bukaKasus(pic)));
if (status === 'Menunggu Balai') {
  await cek('PIC menyetujui usulan', async () => {
    await shot(pic, '58', 'balai-tp1-periksa-usulan');
    await pic.getByRole('checkbox', { name: 'Balai telah memeriksa bukti usulan' }).check();
    await pic.getByLabel(/Dasar keputusan atau alasan pengembalian/).fill(
      'Rencana ambil ulang foto sandaran kanan dan pangkal A2 JBT-SIM-04 sesuai temuan; bukti yang dihasilkan jelas (foto + formulir A3 revisi). Disetujui (SIMULASI).');
    await pic.getByRole('button', { name: 'Setujui usulan' }).click();
    await pic.waitForTimeout(3000);
    const err = await alerts(pic);
    if (err) throw new Error(err);
    await shot(pic, '59', 'balai-tp1-usulan-disetujui');
    return (await pic.locator('main').innerText()).match(/Disetujui[^\n]*|Siap dilaksanakan[^\n]*/)?.[0] ?? 'disetujui';
  });
}

provider = await openAs('PROVIDER'); // a fresh session: the open page still holds the cases read before Balai's decision
await cek('Penyedia membuka kasus untuk pelaksanaan', async () => (status = await bukaKasus(provider)));
if (status === 'Disetujui') {
  await cek('Penyedia mencatat pelaksanaan (foto pengganti diunggah)', async () => {
    await shot(provider, '60', 'penyedia-tp1-siap-dilaksanakan');
    await provider.getByRole('button', { name: 'Laksanakan tindakan', exact: true }).click().catch(() => {});
    await provider.getByLabel(/Segmen\/objek pengambilan ulang/).fill(`${KASUS1.sampel} · sandaran kanan dan pangkal A2`);
    await provider.getByLabel(/Referensi foto\/video pengganti/).fill(`SIM-${k}-FOTO-ULANG-${KASUS1.sampel}`);
    await provider.getByLabel(/Tanggal pelaksanaan/).fill('2026-11-19');
    // correctionFormEngine: the period must equal the finding's period number.
    await provider.getByLabel(/Periode pemeriksaan berkala/).fill('1');
    await provider.getByLabel(/Uraian pekerjaan dan hasil/).fill(
      'Tim kembali ke JBT-SIM-04 pada 19 November 2026. Sandaran kanan (karat ringan) dan pangkal A2 (retak rambut) difoto tampak dekat dan tampak jauh dengan penanda lokasi. Formulir A3 JBT-SIM-04 diperbarui; NK tidak berubah (SIMULASI).');
    await provider.getByLabel('Keterangan bukti dan referensi sumber').fill('Foto pengganti dan formulir A3 revisi terlampir (SIMULASI).');
    const name = `${k}-TP1-foto-pengganti-${KASUS1.sampel}.pdf`;
    if (!(await provider.getByText(name).count())) {
      await provider.locator('input[type=file]').first().setInputFiles(pdf(name, `Foto pengganti & formulir A3 revisi · ${KASUS1.sampel}`,
        ['Tanggal: 19 November 2026', 'Foto 1-4: sandaran kanan (dekat/jauh)', 'Foto 5-8: pangkal A2 (dekat/jauh)', 'Formulir A3 revisi: NK sandaran 2, pangkal A2 2']));
      await provider.getByText(name).first().waitFor({ timeout: 30000 });
    }
    await shot(provider, '61', 'penyedia-tp1-pelaksanaan');
    await provider.getByRole('button', { name: 'Kirim hasil pelaksanaan' }).click();
    await provider.waitForTimeout(3000);
    const err = (await provider.locator("[role=alert]").allInnerTexts()).join(" | ").replace(/\s+/g, " ").trim();
    if (err) throw new Error(err);
    return 'hasil pelaksanaan terkirim';
  });
}

pic = await openAs('PIC');
await cek('PIC membuka hasil pelaksanaan (Verifikasi Ulang)', async () => (status = await bukaKasus(pic, 'Verifikasi Ulang')));
if (status === 'Menunggu Pemeriksaan Hasil') {
  await cek('PIC memeriksa foto pengganti: Lulus', async () => {
    await pic.getByRole('button', { name: 'Hasil pelaksanaan', exact: true }).click().catch(() => {});
    await pic.waitForTimeout(800);
    await shot(pic, '62', 'balai-tp1-hasil-pelaksanaan');
    await pic.getByRole('button', { name: 'Periksa hasil', exact: true }).click().catch(() => {});
    await pic.getByLabel(/Referensi pemeriksaan ulang/).fill(`BA-SIM-${k}/TP1/001 · foto pengganti ${KASUS1.sampel} diperiksa 20 November 2026: sandaran kanan dan pangkal A2 terdokumentasi lengkap (SIMULASI).`);
    await pick(pic, 'Belum Diuji').selectOption({ label: 'Lulus' });
    await pic.getByRole('button', { name: 'Simpan hasil pemeriksaan' }).click();
    await pic.waitForTimeout(3000);
    const err = (await pic.locator('[role=alert]').allInnerTexts()).join(' | ').replace(/\s+/g, ' ').trim();
    if (err) throw new Error(err);
    await shot(pic, '63', 'balai-tp1-hasil-lulus');
    return 'Lulus tersimpan';
  });
}

pic = await openAs('PIC');
await cek('PIC membuka kasus untuk penutupan', async () => (status = await bukaKasus(pic, 'Verifikasi Ulang')));
if (status === 'Menunggu Penutupan') {
  await cek('PIC menutup kasus 1', async () => {
    await pic.getByRole('button', { name: 'Penutupan kasus', exact: true }).click().catch(() => {});
    await pic.waitForTimeout(800);
    await shot(pic, '64', 'balai-tp1-penutupan');
    await pic.getByRole('button', { name: 'Tutup kasus', exact: true }).click();
    await pic.waitForTimeout(1500);
    const confirm = pic.getByRole('dialog').getByRole('button', { name: /Tutup|Ya|Konfirmasi/ });
    if (await confirm.count()) { await confirm.first().click(); await pic.waitForTimeout(1500); }
    await pic.waitForTimeout(1500);
    const err = (await pic.locator('[role=alert]').allInnerTexts()).join(' | ').replace(/\s+/g, ' ').trim();
    if (err) throw new Error(err);
    await shot(pic, '65', 'balai-tp1-selesai');
    return 'kasus ditutup';
  });
}

if (process.env.JM_PROBE) {
  pic = await openAs('PIC');
  status = await bukaKasus(pic, 'Verifikasi Ulang');
  console.log(`--- layar Balai (${status}) ---`);
  const rows: string[] = await pic.evaluate(readFileSync(new URL('./_probe-dom.js', import.meta.url), 'utf8'));
  console.log([...new Set(rows)].filter(r => !/Notifikasi|^button  ""$/.test(r)).join('\n'));
}
if (process.env.JM_PROBE === 'penyedia') {
  status = await bukaKasus(provider);
  console.log(`--- layar Penyedia (${status}) ---`);
  const rows: string[] = await provider.evaluate(readFileSync(new URL('./_probe-dom.js', import.meta.url), 'utf8'));
  console.log([...new Set(rows)].filter(r => !/Notifikasi|^button  ""$/.test(r)).join('\n'));
  console.log((await provider.locator('main').innerText()).split('\n').filter(l => l.trim()).slice(0, 60).join('\n'));
}
ringkasan();
await closeAll();
