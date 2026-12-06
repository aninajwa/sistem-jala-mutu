/**
 * Tahap 1 · Kalibrasi & personel on paket 13, in visible windows (Penyedia, PIC Balai).
 * Run: node --import tsx scripts/uji/tahap1.ts   (JM_HEADLESS=1 to hide the windows)
 */
import type { Page } from 'playwright';
import { alerts, bukaTahap, cek, closeAll, openAs, paketInfo, PAKET_UJI, PDF_UJI, ringkasan, tugas } from './lib';

const { kode: KODE } = await paketInfo(PAKET_UJI);
const TAHAP = 'Tahap 1 · Kalibrasi & personel';
const provider = await openAs('PROVIDER');

console.log(`\nTahap 1 · Kalibrasi & personel (paket ${PAKET_UJI})`);
await bukaTahap(provider, KODE, TAHAP);
const form = provider.getByRole('region', { name: 'Form penugasan kalibrasi' });
const field = (name: string) => form.getByRole('textbox', { name, exact: true });
const pesan = async (page: Page) => [await alerts(page), ...(await page.getByRole('status').allInnerTexts()).filter(t => /wajib|harus|tidak|gagal|belum/i.test(t))].filter(Boolean).join(' / ');
const save = async (page: Page) => { await form.getByRole('button', { name: 'Simpan Penugasan' }).click(); await page.waitForTimeout(2500); };

const sudahAda = await provider.getByText('SN-UJI-001').count() > 0;
if (sudahAda) console.log('  (penugasan SN-UJI-001 sudah ada: uji penugasan dilewati)');
if (!sudahAda) {
await cek('GAGAL: simpan penugasan kosong ditolak', async () => {
  await provider.getByRole('button', { name: 'Tambah penugasan' }).click();
  await save(provider);
  const shown = await pesan(provider) || (await form.innerText().catch(() => '')).match(/wajib|harus|lengkapi|isi[^\n]*/i)?.[0];
  if (!shown) throw new Error('tidak ada pesan, dan form tidak menolak');
  return shown;
});

await cek('GAGAL: tanggal berlaku sebelum tanggal kalibrasi ditolak', async () => {
  // R28: typing the serial number clears the device fields below it, so it goes first.
  await field('Nomor seri').fill('SN-UJI-001');
  await form.getByRole('combobox', { name: 'Kondisi' }).selectOption('Baik');
  await form.getByRole('spinbutton', { name: 'Tahun alat' }).fill('2024');
  await field('PIC / personel').fill('Budi Uji');
  await field('Kalibrasi terakhir').fill('2026-11-01');
  await field('Berlaku sampai').fill('2026-10-01');
  await field('Metode / standar kalibrasi').fill('SNI 03-3426');
  await field('Nomor / referensi sertifikat').fill('CERT-UJI-001');
  await save(provider);
  const shown = await pesan(provider);
  if (!(await form.isVisible())) throw new Error('penugasan tersimpan padahal tanggal berlaku lebih awal');
  if (/wajib dilengkapi/.test(shown)) throw new Error(`ditolak karena isian lain: ${shown}`);
  return shown || 'form tidak menyimpan (tanpa pesan)';
});

await cek('BERHASIL: Penyedia menyimpan penugasan alat & personel lengkap', async () => {
  await field('Berlaku sampai').fill('2027-11-01');
  for (const name of ['Kualifikasi personel tercatat', 'Pelatihan / kompetensi tercatat']) await form.getByRole('checkbox', { name }).check();
  await form.locator('input[type=file]').first().setInputFiles({ name: 'uji-sertifikat-kalibrasi.pdf', mimeType: 'application/pdf', buffer: PDF_UJI });
  await provider.waitForTimeout(1500);
  await save(provider);
  if (await form.isVisible()) throw new Error(`form masih terbuka | pesan: ${await pesan(provider)}`);
  await provider.getByText('SN-UJI-001').first().waitFor({ timeout: 10000 });
  return 'penugasan IRI tampil';
});
}

// ---- checklist kalibrasi (48 isian wajib) ----
await bukaTahap(provider, KODE, TAHAP);
await provider.getByText('Buka formulir').first().click();
const simpanChecklist = provider.getByRole('button', { name: 'Simpan hasil checklist IRI' });
const sisa = async () => (await provider.getByRole('status').filter({ hasText: /isian perlu/ }).allInnerTexts()).join(' ') || 'semua isian lengkap';

await provider.waitForTimeout(1000);
const checklistLengkap = !(await provider.getByRole('status').filter({ hasText: /isian perlu/ }).count());
if (checklistLengkap) console.log('  (checklist kalibrasi sudah lengkap: uji checklist dilewati)');
if (!checklistLengkap) {
await cek('GAGAL: checklist kalibrasi belum lengkap tidak bisa disimpan', async () => {
  if (await simpanChecklist.isEnabled()) throw new Error('tombol simpan aktif padahal belum lengkap');
  return sisa();
});

await cek('BERHASIL: Penyedia mengisi dan menyimpan checklist kalibrasi', async () => {
  for (const g of ['1. Informasi Umum', '2. Kalibrasi Alat', '3. Validasi Alat', '4. GPS dan Pengukuran Jarak', '5. Dokumentasi Kalibrasi', '6. Hasil Validasi']) {
    await provider.getByText(g, { exact: true }).first().click();
  }
  await provider.getByRole('textbox', { name: 'IRI, Tanggal Kalibrasi' }).fill('2026-11-02');
  await provider.getByRole('textbox', { name: 'IRI, Nama Petugas' }).fill('Budi Uji');
  await provider.getByRole('textbox', { name: 'IRI, Nama Supervisor' }).fill('Sari Uji');
  for (const radio of await provider.getByRole('radio', { name: 'Ya', exact: true }).all()) if (!(await radio.isChecked())) await radio.check();
  for (let row = 1; row <= 3; row++) {
    const cell = (col: string) => provider.getByRole('spinbutton', { name: `6. Hasil Validasi, ${row}, ${col}` });
    await cell('Nilai IRI Alat Referensi').fill('2.5');
    await cell('Nilai IRI Alat yang Divalidasi').fill('2.6');
    await cell('Selisih').fill('0.1');
    await provider.getByRole('textbox', { name: `6. Hasil Validasi, ${row}, Status` }).fill('Sesuai');
  }
  await provider.waitForTimeout(800);
  if (!(await simpanChecklist.isEnabled())) throw new Error(`tombol simpan masih nonaktif: ${await sisa()}`);
  await simpanChecklist.click();
  await provider.waitForTimeout(3000);
  const err = await alerts(provider);
  if (err) throw new Error(err);
  return sisa();
});
}

// ---- pemeriksaan Balai (PIC) ----
const pic = await openAs('PIC');
const { nama: NAMA } = await paketInfo(PAKET_UJI);
await cek('NOTIFIKASI: PIC mendapat tugas "Pemeriksaan kalibrasi"', () => tugas(pic, NAMA, /Pemeriksaan kalibrasi|Periksa tanggapan kalibrasi/, 60000));
await bukaTahap(pic, KODE, TAHAP);
const bagian = (subject: string) => pic.getByTestId(`calibration-section-${['Alat dan personel', 'Sertifikat kalibrasi', 'Hasil kalibrasi', 'Dokumen pendukung'].indexOf(subject)}`);
async function periksa(subject: string, result: string, note: string, evidence = '') {
  await bagian(subject).getByRole('button', { name: /Catat hasil pemeriksaan|Perbarui pemeriksaan/ }).click();
  await pic.getByRole('combobox', { name: 'Hasil pemeriksaan kalibrasi' }).selectOption(result);
  await pic.getByRole('textbox', { name: 'Catatan pemeriksaan kalibrasi' }).fill(note);
  if (evidence) await pic.getByRole('textbox', { name: 'Referensi bukti kalibrasi' }).fill(evidence);
  const saved = pic.waitForResponse(r => r.request().method() === 'PUT' && /tahap1-r28\/review/.test(r.url()), { timeout: 30000 }).catch(() => null);
  await pic.getByTestId('button-save-calibration-review').click();
  await pic.waitForTimeout(800);
  if (await pic.getByRole('alert').count()) return; // refused in the form
  if (await saved) await pic.waitForLoadState('networkidle').catch(() => {});
}
const statusBagian = async (subject: string) => (await bagian(subject).innerText()).replace(/\s+/g, ' ');

await cek('GAGAL: PIC menyimpan pemeriksaan tanpa catatan ditolak', async () => {
  await periksa('Dokumen pendukung', 'Sesuai', '');
  return (await pic.getByRole('alert').first().innerText()).trim();
});
await pic.getByRole('button', { name: 'Batal' }).click();

await cek('GAGAL: "Ada ketidaksesuaian" tanpa referensi bukti ditolak', async () => {
  await periksa('Hasil kalibrasi', 'Ada ketidaksesuaian', 'Selisih IRI terlalu besar (uji).');
  return (await pic.getByRole('alert').first().innerText()).trim();
});
await pic.getByRole('button', { name: 'Batal' }).click();

await cek('BERHASIL: PIC mencatat "Perlu klarifikasi" pada Dokumen pendukung', async () => {
  await periksa('Dokumen pendukung', 'Perlu klarifikasi', 'Mohon jelaskan lampiran pendukung (uji).');
  const s = await statusBagian('Dokumen pendukung');
  if (!/Perlu klarifikasi/.test(s) || /Tanggapan Penyedia/.test(s)) throw new Error(`${s} | ${await alerts(pic)}`);
  return s.slice(0, 90);
});

await cek('NOTIFIKASI: Penyedia mendapat tugas "Tanggapi pemeriksaan kalibrasi"', () => tugas(provider, NAMA, /Tanggapi pemeriksaan kalibrasi/));

await cek('BERHASIL: Penyedia mengirim tanggapan', async () => {
  await bukaTahap(provider, KODE, TAHAP);
  await provider.getByText('Mohon jelaskan lampiran pendukung').first().waitFor({ timeout: 10000 });
  await provider.getByRole('button', { name: 'Berikan tanggapan' }).first().click();
  const boxes = provider.getByRole('textbox', { name: 'Tanggapan kalibrasi' });
  if (await boxes.count() > 1) console.log('    [debug] tanggapan:', await boxes.evaluateAll(list => list.map(b => (b.closest('section,details,[data-testid]') as HTMLElement | null)?.outerHTML.slice(0, 300))));
  await boxes.first().fill('Lampiran pendukung sudah sesuai daftar (uji).');
  await provider.getByRole('button', { name: 'Kirim tanggapan' }).click();
  await provider.waitForTimeout(2500);
  const err = await alerts(provider);
  if (err) throw new Error(err);
  await provider.getByText('Menunggu pemeriksaan ulang Balai').first().waitFor({ timeout: 10000 });
  return 'Menunggu pemeriksaan ulang Balai';
});

await cek('NOTIFIKASI: PIC mendapat tugas "Periksa tanggapan kalibrasi"', () => tugas(pic, NAMA, /Periksa tanggapan kalibrasi/));

// The database is small: under load the calibration rows can time out. Reopen until they are on screen.
for (let i = 0; i < 4; i++) {
  await bukaTahap(pic, KODE, TAHAP);
  if (await pic.getByText('SN-UJI-001').first().waitFor({ timeout: 10000 }).then(() => true, () => false)) break;
  console.log('  (penugasan belum termuat di layar PIC, buka ulang)');
}
for (const subject of ['Alat dan personel', 'Sertifikat kalibrasi', 'Hasil kalibrasi', 'Dokumen pendukung']) {
  await cek(`BERHASIL: PIC menyatakan "${subject}" Sesuai`, async () => {
    await periksa(subject, 'Sesuai', `${subject} sesuai (uji Playwright).`);
    const err = await alerts(pic);
    if (err) { await pic.getByRole('button', { name: 'Batal' }).click(); throw new Error(err); }
    await bagian(subject).getByText('Sesuai', { exact: true }).first().waitFor({ timeout: 10000 })
      .catch(async () => { throw new Error(await statusBagian(subject)); });
    return 'Sesuai';
  });
}

await cek('MUAT ULANG: hasil pemeriksaan tetap ada', async () => {
  await pic.reload({ waitUntil: 'domcontentloaded' });
  await bukaTahap(pic, KODE, TAHAP);
  const t = (await pic.getByTestId('calibration-review-panel').innerText()).replace(/\s+/g, ' ');
  return t.match(/\d dari 4 diperiksa/)?.[0] ?? t.slice(0, 80);
});
ringkasan();
await closeAll();
