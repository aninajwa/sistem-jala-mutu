/**
 * Tahap 0 · Persiapan & SPMK, in visible windows for Penyedia and PIC Balai.
 * Fail paths: submit blocked while items are missing; a non-PDF upload is refused; PIC returns it for revision.
 * Success paths: Penyedia ticks all items, uploads the Laporan Pendahuluan PDF and submits; PIC approves after the
 * resubmission. Also checks the PIC's notification and that the PDF is listed in Dokumen Mutu.
 * Run: $env:JM_UJI_PAKET_ID='15'; node --import tsx scripts/uji/tahap0.ts
 */
import type { Page } from 'playwright';
import { bukaPaket, cek, closeAll, openAs, paketInfo, ringkasan, tugas } from './lib';

const PAKET = process.env.JM_UJI_PAKET_ID;
if (!PAKET) throw new Error('Set JM_UJI_PAKET_ID.');
const { kode: KODE, nama: NAMA } = await paketInfo(PAKET);
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');

async function bukaTahap0(page: Page) {
  await bukaPaket(page, KODE);
  await page.getByRole('button', { name: 'Tahap 0 · Persiapan & SPMK' }).click();
  await page.getByRole('heading', { name: 'Survei pendahuluan & persiapan QA/QC' }).waitFor();
  await page.waitForLoadState('networkidle');
}
const statusTahap = async (page: Page) => (await page.getByRole('status').filter({ hasText: 'Persiapan' }).first().innerText()).replace(/\s+/g, ' ');

async function centangSemua(page: Page) {
  const form = page.getByRole('region', { name: 'Formulir persiapan bertahap' });
  for (let group = 0; group < 4; group++) {
    for (const box of await form.getByRole('checkbox').all()) {
      if (await box.isEnabled() && !(await box.isChecked())) await box.click();
    }
    const next = form.getByRole('button', { name: 'Berikutnya' });
    await page.waitForTimeout(400);
    if (await next.isEnabled()) await next.click(); else break;
  }
}

const provider = await openAs('PROVIDER');
const pic = await openAs('PIC');

console.log('\nTahap 0 · Persiapan & SPMK');
await bukaTahap0(provider);

await cek('GAGAL: Ajukan untuk Review terkunci saat butir belum lengkap', async () => {
  const button = provider.getByRole('button', { name: 'Ajukan untuk Review' });
  if (await button.isEnabled()) throw new Error('tombol aktif padahal 0/25');
  return (await provider.getByText(/butir belum lengkap/).first().innerText()).trim();
});

await cek('GAGAL: unggah berkas bukan PDF ditolak', async () => {
  await provider.locator('input[type=file]').first().setInputFiles({ name: 'bukan-pdf.txt', mimeType: 'text/plain', buffer: Buffer.from('teks') });
  const message = provider.getByText(/harus PDF|mesti PDF/).first();
  await message.waitFor({ timeout: 8000 });
  const text = (await message.innerText()).trim();
  if (/mesti/.test(text)) throw new Error(`pesan bukan bahasa Indonesia: "${text}"`);
  return text;
});

await cek('BERHASIL: unggah PDF Laporan Pendahuluan', async () => {
  await provider.locator('input[type=file]').first().setInputFiles({ name: 'uji-laporan-pendahuluan.pdf', mimeType: 'application/pdf', buffer: PDF });
  await provider.getByText('uji-laporan-pendahuluan.pdf').first().waitFor({ timeout: 30000 });
});

await cek('BERHASIL: Penyedia mencentang semua butir', async () => {
  await centangSemua(provider);
  // Each tick is saved in turn; wait for the last one.
  await provider.getByRole('status').filter({ hasText: /Persiapan\s*25\/25/ }).first().waitFor({ timeout: 30000 })
    .catch(async () => { throw new Error(`${await statusTahap(provider)} | pesan: ${(await provider.getByRole('alert').allInnerTexts()).join(' / ')}`); });
  if (await provider.getByRole('alert').filter({ hasText: /masih berjalan/ }).count()) throw new Error('masih muncul "Penyimpanan sebelumnya masih berjalan"');
  return statusTahap(provider);
});

await cek('BERHASIL: Penyedia mengajukan untuk review', async () => {
  await provider.getByRole('button', { name: 'Ajukan untuk Review' }).click();
  await provider.waitForTimeout(3000);
  await bukaTahap0(provider);
  const status = await statusTahap(provider);
  if (!/Diajukan/.test(status)) throw new Error(`${status} | pesan: ${(await provider.getByRole('alert').allInnerTexts()).join(' / ')}`);
  return status;
});

await cek('NOTIFIKASI: PIC mendapat tugas "Persiapan menunggu pemeriksaan"', () => tugas(pic, NAMA, /Persiapan/));

await bukaTahap0(pic);
await cek('DOKUMEN: PIC melihat dan bisa mengunduh PDF Penyedia', async () => {
  await pic.getByText('uji-laporan-pendahuluan.pdf').first().waitFor({ timeout: 15000 });
  const [download] = await Promise.all([pic.waitForEvent('download', { timeout: 15000 }), pic.getByRole('button', { name: 'Unduh' }).first().click()]);
  return `${(await pic.getByText(/\d+ berkas/).first().innerText()).trim()}, unduh: ${download.suggestedFilename()}`;
});

const note = pic.getByTestId('input-prep-review-note');
await cek('BERHASIL: PIC meminta perbaikan dengan catatan', async () => {
  await note.fill('Mohon lengkapi RMPK (uji Playwright).');
  await pic.getByRole('button', { name: 'Minta Perbaikan' }).click();
  await pic.waitForTimeout(2500);
  const status = await statusTahap(pic);
  if (!/Perlu Revisi/.test(status)) throw new Error(status);
  return status;
});

await cek('NOTIFIKASI: Penyedia mendapat tugas perbaikan persiapan', () => tugas(provider, NAMA, /Persiapan/));

await bukaTahap0(provider);
await cek('BERHASIL: Penyedia melihat catatan PIC lalu mengajukan ulang', async () => {
  await provider.getByText('Mohon lengkapi RMPK').first().waitFor({ timeout: 10000 });
  await provider.getByRole('button', { name: 'Ajukan untuk Review' }).click();
  await provider.waitForTimeout(2500);
  const status = await statusTahap(provider);
  if (!/Diajukan/.test(status)) throw new Error(status);
  return status;
});

await bukaTahap0(pic);
await cek('BERHASIL: PIC menyetujui persiapan', async () => {
  await note.fill('Persiapan lengkap (uji Playwright).');
  await pic.getByRole('button', { name: 'Setujui Persiapan' }).click();
  await pic.waitForTimeout(2500);
  const status = await statusTahap(pic);
  if (!/Disetujui/.test(status)) throw new Error(status);
  return status;
});

await cek('GAGAL: Penyedia tidak bisa mengubah checklist setelah disetujui', async () => {
  await bukaTahap0(provider);
  const boxes = provider.getByRole('region', { name: 'Formulir persiapan bertahap' }).getByRole('checkbox');
  const enabled = await boxes.evaluateAll(list => list.filter(b => !(b as HTMLInputElement).disabled).length);
  if (enabled) throw new Error(`${enabled} butir masih bisa diubah`);
  return 'checklist terkunci';
});

await cek('MUAT ULANG: status Disetujui tetap ada setelah halaman dimuat ulang', async () => {
  await provider.reload({ waitUntil: 'domcontentloaded' });
  await bukaTahap0(provider);
  const status = await statusTahap(provider);
  if (!/Disetujui/.test(status)) throw new Error(status);
  return status;
});

const direktorat = await openAs('DIREKTORAT');
await cek('PERAN: Direktorat hanya melihat hasil (tanpa tombol keputusan)', async () => {
  await bukaTahap0(direktorat);
  if (await direktorat.getByRole('button', { name: /Setujui Persiapan|Minta Perbaikan|Ajukan untuk Review/ }).count()) throw new Error('ada tombol keputusan');
  return (await direktorat.getByRole('region', { name: 'Pemantauan persiapan' }).innerText()).replace(/\s+/g, ' ');
});

ringkasan();
if (process.env.JM_HEADLESS !== '1') await provider.waitForTimeout(5000);
await closeAll();
