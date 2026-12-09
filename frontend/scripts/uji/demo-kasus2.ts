/**
 * Demo Tindakan Perbaikan kasus 2 (Audit tingkat 2 rejection) for Paket A (default) or B (JM_DEMO=B):
 * proposal 1 → Balai returns it for revision → revised proposal → Balai approves → execution → re-check Lulus → closed.
 * Each step runs only when the case is in the status it needs, so the script can be re-run after a stop.
 * Run: node --import tsx scripts/uji/demo-kasus2.ts
 */
import type { Page } from 'playwright';
import { alerts, cek, closeAll, openAs, ringkasan } from './lib';
import { demoKey, KASUS2, PAKET } from './demo-skenario';
import { berkas, shot } from './demo-lib';

const k = demoKey(), P = PAKET[k];
console.log(`\nDemo Tindakan Perbaikan kasus 2 · Paket ${k} (${P.kode})`);
let sampel = 'jembatan sampel';

/** Open the package's Audit 2 case (KOR-AUD2-…) from the Tindakan Perbaikan menu; returns the status shown on the case page. */
async function bukaKasus(page: Page, submenu?: string): Promise<string> {
  await page.locator('nav').getByText('Tindakan Perbaikan', { exact: true }).first().click();
  await page.waitForTimeout(2500);
  if (submenu) { await page.locator('nav').getByText(submenu, { exact: true }).first().click(); await page.waitForTimeout(2000); }
  const button = page.getByRole('button', { name: new RegExp(`KOR-AUD2-\\S+ — ${P.nama.replace(/[()·]/g, '.')}$`) }).first();
  if (!(await button.waitFor({ timeout: 15000 }).then(() => true, () => false))) return 'tidak ada tugas';
  await button.click();
  await page.getByRole('button', { name: 'Kembali ke Tindakan Perbaikan' }).waitFor({ timeout: 15000 });
  await page.waitForTimeout(1500);
  const text = await page.locator('body').innerText();
  sampel = text.match(/JBT-SIM-\d+/)?.[0] ?? sampel;
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  const at = lines.findIndex(l => /^KOR-\S+$/.test(l));
  return at >= 0 ? lines[at + 2] ?? '' : '';
}
const pick = (page: Page, opt: string) => page.locator('select', { has: page.locator('option', { hasText: opt }) }).first();
const pdf = (name: string, title: string, lines: string[]) => berkas('08-TINDAKAN-PERBAIKAN-KASUS-2', name, title, [`Paket: ${P.kode}`, 'Kasus 2: penolakan Audit Tingkat 2', ...lines]);
const err = async (page: Page) => (await page.locator('[role=alert]').allInnerTexts()).join(' | ').replace(/\s+/g, ' ').trim();

/** Penyedia: fill the plan (round 1 or the revision), save the draft and submit it. */
async function ajukan(provider: Page, round: 1 | 2) {
  await provider.getByRole('button', { name: 'Rencana tindakan', exact: true }).click();
  await provider.getByLabel('Penanggung jawab pelaksanaan').fill(KASUS2.pj);
  await provider.getByLabel(/Tenggat rencana/).fill(KASUS2.target).catch(() => {});
  await pick(provider, 'Pilih akar masalah').selectOption({ label: KASUS2.akar }).catch(() => {});
  await pick(provider, 'Pilih validitas data').selectOption({ label: KASUS2.validitas }).catch(() => {});
  await pick(provider, 'Pilih tindakan').selectOption({ label: KASUS2.aksi }).catch(() => {});
  await provider.getByLabel(/Rencana tindakan dan cara pembuktian/).fill(round === 1 ? KASUS2.rencana1 : KASUS2.rencana2);
  await provider.getByLabel('Keterangan bukti dan referensi sumber').fill(round === 1 ? KASUS2.bukti1 : KASUS2.bukti2);
  if (round === 2) {
    const name = `${k}-TP2-rencana-pengukuran-ulang-${sampel}.pdf`;
    if (!(await provider.getByText(name).count())) {
      await provider.locator('input[type=file]').first().setInputFiles(pdf(name, `Rencana pengukuran ulang dimensi kerusakan · ${sampel}`,
        ['Alat: meteran dan kaliper', 'Foto berpenanda ukur', 'Tabel NK awal vs NK hasil penilaian ulang']));
      await provider.getByText(name).first().waitFor({ timeout: 30000 });
    }
  }
  await shot(provider, round === 1 ? '100' : '103', `penyedia-tp2-rencana-${round}`);
  await provider.getByRole('button', { name: 'Simpan draf & lanjut' }).click();
  await provider.waitForTimeout(3000);
  const e1 = await alerts(provider);
  if (e1) throw new Error(e1);
  await provider.getByRole('button', { name: 'Verifikasi internal & ajukan', exact: true }).click();
  await provider.waitForTimeout(800);
  await provider.getByRole('button', { name: 'Catat pengajuan' }).click();
  await provider.waitForTimeout(3000);
  const e2 = await alerts(provider);
  if (e2) throw new Error(e2);
  return (await provider.getByText(/Menunggu Persetujuan|Diajukan/).first().innerText()).trim();
}

let provider = await openAs('PROVIDER');
let status = '';
await cek('Penyedia membuka kasus 2 dari Tindakan Perbaikan', async () => {
  status = await bukaKasus(provider);
  return `${(await provider.getByText(/^KOR-/).first().innerText().catch(() => '-')).trim()} · ${sampel} · ${status}`;
});
if (status === 'Perlu Ditindaklanjuti') await cek('Penyedia mengajukan usulan pertama', () => ajukan(provider, 1));

let pic = await openAs('PIC');
await cek('PIC membuka usulan kasus 2', async () => (status = await bukaKasus(pic)));
if (status === 'Menunggu Balai' && (await pic.locator('main').innerText()).includes(KASUS2.rencana1)) {
  await cek('PIC mengembalikan usulan untuk revisi (dengan alasan)', async () => {
    await shot(pic, '101', 'balai-tp2-periksa-usulan-1');
    await pic.getByLabel(/Dasar keputusan atau alasan pengembalian/).fill(KASUS2.alasanKembali);
    await pic.getByTestId('button-case-request-revision').click();
    await pic.waitForTimeout(3000);
    const e = await err(pic);
    if (e && !/dikembalikan/i.test(e)) throw new Error(e);
    await shot(pic, '102', 'balai-tp2-usulan-dikembalikan');
    return e || 'dikembalikan';
  });
}

provider = await openAs('PROVIDER');
await cek('Penyedia melihat usulan dikembalikan', async () => (status = await bukaKasus(provider)));
if (status === 'Perlu Revisi') await cek('Penyedia merevisi dan mengajukan ulang usulan', () => ajukan(provider, 2));

pic = await openAs('PIC');
await cek('PIC membuka usulan revisi', async () => (status = await bukaKasus(pic)));
if (status === 'Menunggu Balai') {
  await cek('PIC menyetujui usulan revisi', async () => {
    await shot(pic, '104', 'balai-tp2-periksa-usulan-2');
    await pic.getByRole('checkbox', { name: 'Balai telah memeriksa bukti usulan' }).check();
    await pic.getByLabel(/Dasar keputusan atau alasan pengembalian/).fill(KASUS2.setuju);
    await pic.getByRole('button', { name: 'Setujui usulan' }).click();
    await pic.waitForTimeout(3000);
    const e = await alerts(pic);
    if (e) throw new Error(e);
    await shot(pic, '105', 'balai-tp2-usulan-disetujui');
    return 'disetujui';
  });
}

provider = await openAs('PROVIDER');
await cek('Penyedia membuka kasus 2 untuk pelaksanaan', async () => (status = await bukaKasus(provider)));
if (status === 'Disetujui') {
  await cek('Penyedia mencatat pelaksanaan penilaian ulang', async () => {
    await provider.getByRole('button', { name: 'Laksanakan tindakan', exact: true }).click().catch(() => {});
    await provider.getByLabel(/Nomor\/nama jembatan dan jenis pemeriksaan/).fill(`${sampel} · pemeriksaan Rutin`);
    await provider.getByLabel(/Referensi hasil awal dan hasil penilaian pembanding/).fill(`SIM-${k}-NK-AWAL-${sampel} vs SIM-${k}-NK-ULANG-${sampel}`);
    await provider.getByLabel(/Tanggal pelaksanaan/).fill('2026-11-28');
    await provider.getByLabel(/Uraian pekerjaan dan hasil/).fill(KASUS2.pelaksanaan);
    await provider.getByLabel('Keterangan bukti dan referensi sumber').fill('Formulir A3 revisi, foto berpenanda ukur, dan tabel pembanding NK terlampir (SIMULASI).');
    const name = `${k}-TP2-hasil-penilaian-ulang-${sampel}.pdf`;
    if (!(await provider.getByText(name).count())) {
      await provider.locator('input[type=file]').first().setInputFiles(pdf(name, `Hasil penilaian ulang · ${sampel}`,
        ['Tanggal: 28 November 2026', 'Dimensi kerusakan diukur ulang (meteran, kaliper)', 'Tabel NK awal vs NK ulang: tidak berubah']));
      await provider.getByText(name).first().waitFor({ timeout: 30000 });
    }
    await shot(provider, '106', 'penyedia-tp2-pelaksanaan');
    await provider.getByRole('button', { name: 'Kirim hasil pelaksanaan' }).click();
    await provider.waitForTimeout(3000);
    const e = await err(provider);
    if (e) throw new Error(e);
    return 'hasil pelaksanaan terkirim';
  });
}

pic = await openAs('PIC');
await cek('PIC membuka hasil pelaksanaan kasus 2', async () => (status = await bukaKasus(pic, 'Verifikasi Ulang')));
if (status === 'Menunggu Pemeriksaan Hasil') {
  await cek('PIC memeriksa hasil penilaian ulang: Lulus', async () => {
    await pic.getByRole('button', { name: 'Hasil pelaksanaan', exact: true }).click().catch(() => {});
    await pic.getByRole('button', { name: 'Periksa hasil', exact: true }).click().catch(() => {});
    await pic.getByLabel(/Referensi pemeriksaan ulang/).fill(`BA-SIM-${k}/TP2/001 · dimensi kerusakan ${sampel} diperiksa 29 November 2026: lengkap, NK sesuai (SIMULASI).`);
    await pick(pic, 'Belum Diuji').selectOption({ label: 'Lulus' });
    await pic.getByRole('button', { name: 'Simpan hasil pemeriksaan' }).click();
    await pic.waitForTimeout(3000);
    const e = await err(pic);
    if (e) throw new Error(e);
    await shot(pic, '107', 'balai-tp2-hasil-lulus');
    return 'Lulus tersimpan';
  });
}

pic = await openAs('PIC');
await cek('PIC membuka kasus 2 untuk penutupan', async () => (status = await bukaKasus(pic, 'Verifikasi Ulang')));
if (status === 'Menunggu Penutupan') {
  await cek('PIC menutup kasus 2', async () => {
    await pic.getByRole('button', { name: 'Penutupan kasus', exact: true }).click().catch(() => {});
    await pic.waitForTimeout(800);
    await pic.getByRole('button', { name: 'Tutup kasus', exact: true }).click();
    await pic.waitForTimeout(1500);
    const confirm = pic.getByRole('dialog').getByRole('button', { name: /Tutup|Ya|Konfirmasi/ });
    if (await confirm.count()) { await confirm.first().click(); await pic.waitForTimeout(1500); }
    await pic.waitForTimeout(1500);
    const e = await err(pic);
    if (e) throw new Error(e);
    await shot(pic, '108', 'balai-tp2-selesai');
    return 'kasus ditutup';
  });
}
ringkasan();
await closeAll();
