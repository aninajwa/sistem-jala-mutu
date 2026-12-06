/**
 * Demo Tahap 1 · Kalibrasi & personel (Jembatan) for Paket A (default) or B (JM_DEMO=B).
 * Penyedia: 2 equipment/personnel assignments with PDF evidence + the Jembatan calibration checklist.
 * PIC Balai: notification, then the 4 subjects "Sesuai". Values come from demo-skenario.ts.
 * Run: node --import tsx scripts/uji/demo-tahap1.ts
 */
import type { Page } from 'playwright';
import { alerts, bukaTahap, cek, closeAll, openAs, ringkasan, tugas } from './lib';
import { alat, demoKey, KALIBRASI_CHECKLIST, PAKET } from './demo-skenario';
import { berkas, isiSumber, shot } from './demo-lib';

const k = demoKey(), P = PAKET[k], TAHAP = 'Tahap 1 · Kalibrasi & personel';
const provider = await openAs('PROVIDER');
console.log(`\nDemo Tahap 1 · Paket ${k} (${P.kode})`);
await bukaTahap(provider, P.kode, TAHAP);
await shot(provider, '10', 'penyedia-tahap1-awal');

for (const a of alat(k)) {
  if (await provider.getByText(a.seri).count()) { console.log(`  (${a.seri} sudah ada)`); continue; }
  await cek(`Penyedia menambah penugasan ${a.alat} ${a.seri}`, async () => {
    await provider.getByRole('button', { name: 'Tambah penugasan' }).click();
    const form = provider.getByRole('region', { name: 'Form penugasan kalibrasi' });
    const tb = (name: string) => form.getByRole('textbox', { name, exact: true });
    await form.getByRole('combobox', { name: 'Alat' }).selectOption({ label: a.alat });
    await tb('Nomor seri').fill(a.seri); // R28 clears the fields below the serial number when it changes: fill it first.
    await form.getByRole('spinbutton', { name: 'Tahun alat' }).fill(a.tahun);
    await form.getByRole('combobox', { name: 'Kondisi' }).selectOption(a.kondisi);
    await form.getByRole('combobox', { name: 'Jenis kalibrasi' }).selectOption({ label: a.jenis });
    await tb('PIC / personel').fill(a.pic);
    await tb('Kalibrasi terakhir').fill(a.kalibrasi);
    await tb('Berlaku sampai').fill(a.berlaku);
    await tb('Metode / standar kalibrasi').fill(a.metode);
    await tb('Nomor / referensi sertifikat').fill(a.sertifikat);
    for (const name of ['Kualifikasi personel tercatat', 'Pelatihan / kompetensi tercatat']) await form.getByRole('checkbox', { name }).check();
    const files = form.locator('input[type=file]');
    await files.nth(0).setInputFiles(berkas('02-TAHAP-1-KALIBRASI', `${k}-T1-sertifikat-kalibrasi-${a.alat.replace(/\s+/g, '-')}.pdf`,
      `Sertifikat kalibrasi ${a.alat} ${a.seri}`, [`Paket: ${P.kode}`, `Nomor sertifikat: ${a.sertifikat}`, `Tanggal kalibrasi: ${a.kalibrasi}`, `Berlaku sampai: ${a.berlaku}`, `Metode: ${a.metode}`]));
    await provider.waitForTimeout(1200);
    await files.nth(1).setInputFiles(berkas('02-TAHAP-1-KALIBRASI', `${k}-T1-kualifikasi-personel-${a.alat.replace(/\s+/g, '-')}.pdf`,
      `Bukti kualifikasi & pelatihan personel`, [`Paket: ${P.kode}`, `Personel: ${a.pic}`, `Referensi: ${a.buktiKualifikasi}`, 'Pelatihan QA/QC Jembatan (SIMULASI)']));
    await provider.waitForTimeout(1200);
    await tb('Referensi Sertifikat / bukti kalibrasi').fill(a.buktiKalibrasi).catch(() => {});
    await tb('Referensi Bukti kualifikasi / pelatihan').fill(a.buktiKualifikasi).catch(() => {});
    await shot(provider, '11', `penyedia-tahap1-form-${a.alat.replace(/\s+/g, '-').toLowerCase()}`);
    await form.getByRole('button', { name: 'Simpan Penugasan' }).click();
    await provider.waitForTimeout(2500);
    if (await form.isVisible()) throw new Error(`form masih terbuka | ${await alerts(provider)}`);
    await provider.getByText(a.seri).first().waitFor({ timeout: 15000 });
    return 'tersimpan';
  });
}

await cek('Penyedia mengisi & menyimpan checklist kalibrasi Jembatan', async () => {
  await bukaTahap(provider, P.kode, TAHAP);
  if (!(await provider.locator('input[aria-label$=", Nomor Jembatan"]:visible').count())) await provider.getByText('Buka formulir').first().click();
  const save = provider.getByRole('button', { name: /Simpan hasil checklist/ }).first();
  const scope = provider.locator('details.stage1-inspection', { hasText: 'Isi checklist kalibrasi' }).first();
  const n = await isiSumber(provider, scope, KALIBRASI_CHECKLIST);
  await provider.waitForTimeout(1000);
  const sisa = (await provider.getByRole('status').filter({ hasText: /isian perlu/ }).allInnerTexts()).join(' ');
  await shot(provider, '12', 'penyedia-tahap1-checklist');
  if (!(await save.isEnabled())) throw new Error(`simpan nonaktif (${n} grup dijawab): ${sisa}`);
  await save.click();
  await provider.waitForTimeout(3000);
  const err = await alerts(provider);
  if (err) throw new Error(err);
  return `${n} grup pilihan dijawab`;
});
await bukaTahap(provider, P.kode, TAHAP);
await shot(provider, '13', 'penyedia-tahap1-lengkap');

const pic = await openAs('PIC');
await cek('PIC mendapat tugas pemeriksaan kalibrasi', () => tugas(pic, P.nama, /Pemeriksaan kalibrasi/, 30000));
await shot(pic, '14', 'balai-notifikasi-kalibrasi');
for (let i = 0; i < 4; i++) {
  await bukaTahap(pic, P.kode, TAHAP);
  if (await pic.getByText(alat(k)[0].seri).first().waitFor({ timeout: 10000 }).then(() => true, () => false)) break;
}
const bagian = (s: string) => pic.getByTestId(`calibration-section-${['Alat dan personel', 'Sertifikat kalibrasi', 'Hasil kalibrasi', 'Dokumen pendukung'].indexOf(s)}`);
const catatan: Record<string, string> = {
  'Alat dan personel': 'Total Station dan GPS Geodetik kondisi Baik; personel memiliki SKK dan pelatihan (SIMULASI).',
  'Sertifikat kalibrasi': 'Sertifikat kalibrasi berlaku s.d. Oktober 2027 dan sesuai nomor seri alat (SIMULASI).',
  'Hasil kalibrasi': 'Checklist kalibrasi Jembatan lengkap; butir opsional dinyatakan keberlakuannya (SIMULASI).',
  'Dokumen pendukung': 'Bukti kalibrasi dan kualifikasi personel terlampir dan dapat dibuka (SIMULASI).',
};
async function periksa(p: Page, subject: string) {
  await bagian(subject).getByRole('button', { name: /Catat hasil pemeriksaan|Perbarui pemeriksaan/ }).click();
  await p.getByRole('combobox', { name: 'Hasil pemeriksaan kalibrasi' }).selectOption('Sesuai');
  await p.getByRole('textbox', { name: 'Catatan pemeriksaan kalibrasi' }).fill(catatan[subject]);
  await p.getByTestId('button-save-calibration-review').click();
  await p.waitForTimeout(1500);
  await p.waitForLoadState('networkidle').catch(() => {});
}
for (const subject of Object.keys(catatan)) {
  await cek(`PIC: "${subject}" Sesuai`, async () => {
    if (subject === 'Alat dan personel') await shot(pic, '15', 'balai-tahap1-pemeriksaan');
    await periksa(pic, subject);
    const err = await alerts(pic);
    if (/Tidak ada perubahan/.test(err)) { await pic.getByRole('button', { name: 'Batal' }).click().catch(() => {}); return 'sudah Sesuai'; }
    if (err) { await pic.getByRole('button', { name: 'Batal' }).click().catch(() => {}); throw new Error(err); }
    await bagian(subject).getByText('Sesuai', { exact: true }).first().waitFor({ timeout: 15000 });
    return 'Sesuai';
  });
}
await cek('MUAT ULANG: Tahap 1 selesai di stepper', async () => {
  await pic.reload({ waitUntil: 'domcontentloaded' });
  await bukaTahap(pic, P.kode, TAHAP);
  await shot(pic, '16', 'balai-tahap1-selesai');
  return (await pic.getByTestId('stage-nav-1').getAttribute('aria-label')) ?? '';
});
ringkasan();
await closeAll();
