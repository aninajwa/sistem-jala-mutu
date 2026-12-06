/**
 * One run over paket 13 (UJI ALUR R28): Tindakan Perbaikan from Tahap 1, the PIC's Tahap 1 review, then every stage,
 * Dokumen and Notifikasi per role. Collects ✔/✘ and fixes nothing. Run once:
 *   $env:JM_HEADLESS='1'; node --import tsx scripts/uji/semua.ts
 */
import type { Page } from 'playwright';
import { APP, alerts, apiAs, bukaPaket, bukaTahap, cek, closeAll, openAs, paketInfo, PAKET_UJI, ringkasan, tugas, type RoleKey } from './lib';

const { kode: KODE, nama: NAMA } = await paketInfo(PAKET_UJI);
const T1 = 'Tahap 1 · Kalibrasi & personel';
const NOTIF_WAIT = 60000;
const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
const role: Record<string, Page> = {};
for (const r of ['PROVIDER', 'PIC', 'DIREKTORAT', 'ADMIN'] as RoleKey[]) role[r] = await openAs(r);
const { PROVIDER: provider, PIC: pic, DIREKTORAT: direktorat, ADMIN: admin } = role;

/** Open Tahap 1 until the calibration rows are on screen (the small database sometimes times out). */
async function bukaT1(page: Page) {
  for (let i = 0; i < 3; i++) {
    await bukaTahap(page, KODE, T1);
    if (await page.getByText('SN-UJI-001').first().waitFor({ timeout: 15000 }).then(() => true, () => false)) return 'termuat';
  }
  return 'penugasan TIDAK termuat setelah 3x buka';
}
const SUBJECTS = ['Alat dan personel', 'Sertifikat kalibrasi', 'Hasil kalibrasi', 'Dokumen pendukung'];
const bagian = (subject: string) => pic.getByTestId(`calibration-section-${SUBJECTS.indexOf(subject)}`);
async function periksa(subject: string, result: string, note: string, evidence = '') {
  await bagian(subject).getByRole('button', { name: /Catat hasil pemeriksaan|Perbarui pemeriksaan/ }).click();
  await pic.getByRole('combobox', { name: 'Hasil pemeriksaan kalibrasi' }).selectOption(result);
  await pic.getByRole('textbox', { name: 'Catatan pemeriksaan kalibrasi' }).fill(note);
  if (evidence) await pic.getByRole('textbox', { name: 'Referensi bukti kalibrasi' }).fill(evidence);
  const saved = pic.waitForResponse(r => r.request().method() === 'PUT' && /tahap1-r28\/review/.test(r.url()), { timeout: 30000 }).catch(() => null);
  await pic.getByTestId('button-save-calibration-review').click();
  await pic.waitForTimeout(800);
  const refused = await alerts(pic);
  if (refused) { await pic.getByRole('button', { name: 'Batal' }).first().click().catch(() => {}); throw new Error(refused); }
  const response = await saved;
  if (!response) throw new Error('tidak ada permintaan simpan ke server dalam 30 detik');
  if (!response.ok()) throw new Error(`server ${response.status()}: ${await response.text().catch(() => '')}`);
  await pic.waitForLoadState('networkidle').catch(() => {});
}
/** Buttons a role can press in <main> (not the stage tabs), for the per-stage report. */
async function tombolAktif(page: Page) {
  const names = await page.locator('main button:not([disabled])').evaluateAll(list => list.map(b => (b.textContent ?? '').replace(/\s+/g, ' ').trim()));
  return [...new Set(names.filter(n => n && !/^Tahap \d|^\d|^[0-9A-B]{1,2} /.test(n) && n.length < 40))].slice(0, 8).join(', ') || '-';
}
async function bukaMenu(page: Page, label: RegExp) {
  await bukaPaket(page, KODE);
  await page.locator('nav').getByText(label).first().click();
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(1000);
}

// ==== 1. Tindakan Perbaikan dari pemeriksaan kalibrasi (Tahap 1) ====
console.log(`\n1. Tindakan Perbaikan (Tahap 1, paket ${PAKET_UJI})`);
await cek('DATA: PIC melihat penugasan alat Tahap 1', async () => { const s = await bukaT1(pic); if (/TIDAK/.test(s)) throw new Error(s); return s; });

// A case from an earlier run is still open: reuse it instead of opening another. A closed case does not count:
// then "Sesuai" may be saved and no task is due, so a new case is opened.
const kasusR28 = await (await apiAs('PIC'))<{ data?: { data?: { source?: string; status?: string } }[] }>(`/paket/${PAKET_UJI}/koreksi-r28`);
const kasusAda = (kasusR28.body?.data ?? []).some(k => k.data?.source === 'Pemeriksaan kalibrasi' && k.data?.status !== 'Ditutup');
if (kasusAda) console.log('  (kasus Tindakan Perbaikan sudah terbuka dari run sebelumnya: pembuatan kasus dilewati)');
if (!kasusAda) {
await cek('BERHASIL: PIC mencatat "Ada ketidaksesuaian" + bukti pada Dokumen pendukung', async () => {
  await periksa('Dokumen pendukung', 'Ada ketidaksesuaian', 'Lampiran pendukung tidak lengkap (uji).', 'BUKTI-UJI-01');
  return flat(await bagian('Dokumen pendukung').innerText()).slice(0, 80);
});
await cek('BERHASIL: PIC membuka Tindakan Perbaikan dari temuan', async () => {
  await bagian('Dokumen pendukung').getByRole('button', { name: 'Buka Tindakan Perbaikan' }).click();
  await pic.getByRole('button', { name: 'Catat Tindakan Perbaikan' }).click();
  await pic.waitForTimeout(1500);
  await pic.waitForLoadState('networkidle').catch(() => {});
  const err = await alerts(pic);
  if (err) throw new Error(err);
  await bagian('Dokumen pendukung').getByText(/Tindakan Perbaikan · KOR/).waitFor({ timeout: 20000 });
  return flat(await bagian('Dokumen pendukung').getByText(/Tindakan Perbaikan · KOR/).first().innerText());
});
}
await cek('GAGAL: "Sesuai" ditolak selama kasus belum ditutup', async () => {
  try { await periksa('Dokumen pendukung', 'Sesuai', 'Coba setujui (uji).'); } catch (e) { return (e as Error).message; }
  throw new Error('tersimpan padahal kasus masih terbuka');
});
await cek('NOTIFIKASI: Penyedia mendapat tugas Tindakan Perbaikan', () => tugas(provider, NAMA, /perbaikan|kasus|tindakan/i, NOTIF_WAIT));
for (const [r, page] of [['Penyedia', provider], ['PIC', pic], ['Direktorat', direktorat]] as const) {
  await cek(`TAMPIL: ${r} membuka menu Tindakan Perbaikan`, async () => {
    await bukaMenu(page, /Tindakan Perbaikan/);
    // R28: PIC's first tab lists only cases waiting for its decision; an open case sits in "Tindak Lanjut Paket".
    if (r === 'PIC') { await page.getByRole('button', { name: /Tindak Lanjut Paket/ }).first().click(); await page.waitForTimeout(800); }
    const err = await alerts(page);
    const kasus = await page.getByText(/KOR-KAL/).count();
    if (!kasus) throw new Error(`kasus KOR-KAL tidak tampil${err ? ` | ${err}` : ''}`);
    return `${kasus} baris KOR-KAL; tombol: ${await tombolAktif(page)}`;
  });
}

// ==== 2. Pemeriksaan Balai lainnya (Tahap 1) ====
console.log('\n2. Pemeriksaan Balai Tahap 1');
await bukaT1(pic);
for (const subject of SUBJECTS.slice(0, 3)) {
  await cek(`BERHASIL: PIC menyatakan "${subject}" Sesuai`, async () => {
    // An earlier run already saved the same review: the app refuses a no-change save, which is right.
    try { await periksa(subject, 'Sesuai', `${subject} sesuai (uji).`); }
    catch (e) { if (!/Tidak ada perubahan/.test((e as Error).message)) throw e; return 'sudah Sesuai dari run sebelumnya'; }
    return flat(await bagian(subject).innerText()).slice(0, 50);
  });
}

// ==== 3. Setiap tahap, setiap peran ====
console.log('\n3. Tahap 0–6 per peran');
const STAGES = [/^Tahap 0 ·/, /^Tahap 1 ·/, /^Tahap 2 ·/, /^Tahap 3A ·/, /^Tahap 3B ·/, /^Tahap 4 ·/, /^Tahap 5 ·/, /^Tahap 6 ·/];
for (const [r, page] of [['Penyedia', provider], ['PIC', pic], ['Direktorat', direktorat], ['Admin', admin]] as const) {
  await bukaPaket(page, KODE).catch(() => {});
  for (const stage of STAGES) {
    await cek(`TAHAP ${String(stage).slice(7, 9).trim()} · ${r}`, async () => {
      await page.getByRole('button', { name: stage }).first().click({ timeout: 15000 });
      await page.waitForLoadState('networkidle').catch(() => {});
      await page.waitForTimeout(800);
      const err = await alerts(page);
      const h1 = flat(await page.locator('main h1').first().innerText().catch(() => '?'));
      if (/gagal|error|tidak dapat/i.test(err)) throw new Error(`${h1} | ${err}`);
      return `${h1} | tombol: ${await tombolAktif(page)}${err ? ` | pesan: ${err.slice(0, 120)}` : ''}`;
    });
  }
}

// ==== 4. Dokumen dan Notifikasi ====
console.log('\n4. Dokumen & Notifikasi');
for (const [r, page] of [['Penyedia', provider], ['PIC', pic], ['Direktorat', direktorat], ['Admin', admin]] as const) {
  await cek(`DOKUMEN: ${r} membuka Dokumen`, async () => {
    // R28: Dokumen Mutu holds the Berita Acara; only Admin has the file archive ("Arsip & Lampiran").
    await page.goto(APP + '/documents', { waitUntil: 'domcontentloaded' });
    if (r === 'Admin') await page.locator('nav').getByText('Arsip & Lampiran').first().click();
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.waitForTimeout(r === 'Admin' ? 8000 : 1500);
    const err = await alerts(page);
    if (/gagal|tidak dapat/i.test(err)) throw new Error(err);
    const main = flat(await page.locator('main').last().innerText());
    const pdf = [...new Set(main.match(/[\w.-]+\.pdf/gi) ?? [])];
    return r === 'Admin' ? `arsip: ${pdf.join(', ') || 'kosong'}` : `tombol: ${await tombolAktif(page)}`;
  });
  await cek(`NOTIFIKASI: ${r} — daftar tugas paket 13`, async () => {
    const text = await tugas(page, NAMA, /./, NOTIF_WAIT).catch(() => '');
    const all = (await page.locator('main article').allInnerTexts()).map(flat).filter(t => t.includes(NAMA));
    return all.length ? `${all.length} tugas: ${all.map(t => t.replace(NAMA, '').slice(0, 60)).join(' / ')}` : (text || 'tidak ada tugas');
  });
}

ringkasan();
await closeAll();
