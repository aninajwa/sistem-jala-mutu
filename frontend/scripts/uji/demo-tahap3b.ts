/**
 * Demo Tahap 3B · Verval 14 hari (Penyedia side) for Paket A (default) or B (JM_DEMO=B).
 * Step 1: survey schedule (2 periods of 14 days). Steps after it are added as the dry run reaches them.
 * Run: node --import tsx scripts/uji/demo-tahap3b.ts
 */
import { alerts, bukaTahap, cek, closeAll, openAs, ringkasan } from './lib';
import { demoKey, JADWAL, JEMBATAN, KONSISTENSI, PAKET, VV_INTERNAL } from './demo-skenario';
import { berkas, formSumber, isiSumber, shot } from './demo-lib';

const k = demoKey(), P = PAKET[k], TAHAP = 'Tahap 3B · Verval 14 hari';
const provider = await openAs('PROVIDER');
console.log(`\nDemo Tahap 3B · Paket ${k} (${P.kode})`);
await bukaTahap(provider, P.kode, TAHAP);
await shot(provider, '40', 'penyedia-tahap3b-awal');

await cek('Penyedia menyimpan jadwal survei', async () => {
  const periode = provider.getByRole('combobox', { name: 'Periode pemeriksaan' });
  if (await periode.count()) return `sudah ada: ${(await periode.locator('option').allInnerTexts()).join(' | ')}`;
  await provider.getByRole('button', { name: 'Ubah jadwal survei' }).click();
  await provider.getByLabel('Mulai pelaksanaan survei').fill(JADWAL.mulai);
  await provider.getByLabel('Selesai pelaksanaan survei').fill(JADWAL.selesai);
  await provider.getByRole('button', { name: 'Simpan jadwal survei' }).click();
  await provider.waitForTimeout(2500);
  const err = await alerts(provider);
  if (err) throw new Error(err);
  await periode.waitFor({ timeout: 15000 });
  return (await periode.locator('option').allInnerTexts()).join(' | ');
});
await cek('MUAT ULANG: jadwal & rekaman 3A tampil', async () => {
  await provider.reload({ waitUntil: 'domcontentloaded' });
  await bukaTahap(provider, P.kode, TAHAP);
  await provider.waitForTimeout(1500);
  await shot(provider, '41', 'penyedia-tahap3b-periode');
  return (await provider.getByText(/Rekaman Tahap 3A · \d+ rekaman/).first().innerText()).trim();
});

/** "n/m wajib" counter of the open source form, e.g. "126 isian perlu dilengkapi" or "" when complete. */
const sisa = async () => (await provider.getByText(/isian perlu dilengkapi/).allInnerTexts()).join(' ').trim();

await cek('Penyedia mengisi checklist Konsistensi Jembatan (periode 1)', async () => {
  await provider.getByRole('button', { name: 'Konsistensi', exact: true }).click();
  await provider.waitForTimeout(800);
  const n = await isiSumber(provider, formSumber(provider), KONSISTENSI);
  await provider.waitForTimeout(800);
  return `${n} grup pilihan dijawab · ${await sisa() || 'semua isian wajib lengkap'}`;
});
await cek('Penyedia mencatat penilaian ulang visual "Sesuai"', async () => {
  const panel = provider.locator('details', { hasText: 'Hasil konsistensi dan penahanan data' }).first();
  if (!(await panel.getAttribute('open').then(v => v !== null))) await panel.locator('summary').click();
  await provider.getByTestId('select-cycle-rerating').selectOption('Sesuai');
  await provider.waitForTimeout(2500);
  const err = await alerts(provider);
  if (err) throw new Error(err);
  await shot(provider, '42', 'penyedia-tahap3b-konsistensi');
  return (await provider.getByTestId('cycle-consistency-result').innerText()).trim();
});
await cek('MUAT ULANG: Konsistensi tersimpan di server', async () => {
  await provider.waitForTimeout(3000); // drafts are saved shortly after typing stops
  await provider.reload({ waitUntil: 'domcontentloaded' });
  await bukaTahap(provider, P.kode, TAHAP);
  await provider.getByRole('button', { name: 'Konsistensi', exact: true }).click();
  await provider.waitForTimeout(1500);
  const left = await sisa();
  if (left) throw new Error(left);
  return 'checklist lengkap setelah muat ulang';
});
await cek('Penyedia mengisi V&V Internal Jembatan (periode 1)', async () => {
  await provider.getByRole('button', { name: 'V&V Internal', exact: true }).click();
  await provider.waitForTimeout(800);
  const n = await isiSumber(provider, formSumber(provider), VV_INTERNAL);
  await provider.waitForTimeout(800);
  await shot(provider, '43', 'penyedia-tahap3b-vv-internal');
  const left = await sisa();
  if (left) throw new Error(`${n} grup dijawab; ${left}`);
  return `${n} grup pilihan dijawab, semua isian wajib lengkap`;
});
await cek('MUAT ULANG: V&V Internal tersimpan di server', async () => {
  await provider.waitForTimeout(3000);
  await provider.reload({ waitUntil: 'domcontentloaded' });
  await bukaTahap(provider, P.kode, TAHAP);
  await provider.getByRole('button', { name: 'V&V Internal', exact: true }).click();
  await provider.waitForTimeout(1500);
  const left = await sisa();
  if (left) throw new Error(left);
  return 'lengkap setelah muat ulang';
});
/** Upload one dummy PDF into the open tab's "Dokumen & Lampiran" under the given document type. */
async function unggah(tab: string, jenis: string, name: string, title: string, lines: string[]) {
  await cek(`Penyedia mengunggah "${jenis}" (${tab})`, async () => {
    await provider.getByRole('button', { name: tab, exact: true }).click();
    await provider.waitForTimeout(800);
    if (await provider.getByText(name).count()) return 'sudah ada';
    const file = berkas('05-TAHAP-3B-VERVAL', name, title, [`Paket: ${P.kode}`, 'Periode 1 · 4-17 November 2026', ...lines]);
    await provider.locator('select', { has: provider.locator('option', { hasText: jenis }) }).first().selectOption({ label: jenis });
    const [chooser] = await Promise.all([provider.waitForEvent('filechooser', { timeout: 15000 }), provider.getByRole('button', { name: 'Unggah berkas' }).first().click()]);
    await chooser.setFiles(file);
    await provider.getByText(name).first().waitFor({ timeout: 30000 });
    return 'terunggah';
  });
}
await unggah('Konsistensi', 'Grafik analisis statistik konsistensi', `${k}-T3B-grafik-konsistensi.pdf`, 'Grafik analisis statistik konsistensi',
  ['5 jembatan dievaluasi; konsistensi 100% di semua aspek (SIMULASI).', 'Uji antar inspektor: selisih NK 0 pada 2 elemen.']);
await unggah('V&V Internal', 'Dokumentasi foto jembatan', `${k}-T3B-foto-jembatan-vv-internal.pdf`, 'Dokumentasi foto jembatan (V&V Internal)',
  [`${JEMBATAN.nomor} · ${JEMBATAN.nama}`, 'Foto tampak samping, atas, bawah, pangkal A1/A2 (SIMULASI).']);

await cek('Penyedia mencentang pemeriksaan pelaksanaan & menyerahkan ke Balai', async () => {
  await provider.getByRole('button', { name: 'Penyerahan ke Balai', exact: true }).click();
  await provider.waitForTimeout(1000);
  const status = provider.getByText(/Sudah diserahkan|Diserahkan|Menunggu review/).first();
  const tombol = provider.getByRole('button', { name: /^(Serahkan hasil|Ajukan ulang hasil)$/ }); // the second after a closed Tindakan Perbaikan
  if (await tombol.count() === 0 && await status.count()) return 'sudah diserahkan';
  const ulang = (await tombol.innerText()).includes('ulang');
  if (!(await provider.locator('main input[type=checkbox]:visible').count())) { // the checks sit in a collapsed section
    await provider.getByText(/^Pemeriksaan pelaksanaan \(/).first().click();
    await provider.waitForTimeout(500);
  }
  // Each tick is saved to the server first and shows as checked after the reply: click, then wait for the state.
  const boxes = provider.locator('main input[type=checkbox]:visible');
  for (let i = 0, n = await boxes.count(); i < n; i++) {
    if (await boxes.nth(i).isChecked()) continue;
    await boxes.nth(i).click();
    await provider.waitForFunction(([idx]) => (document.querySelectorAll('main input[type=checkbox]')[idx as number] as HTMLInputElement)?.checked, [i], { timeout: 15000 })
      .catch(async () => { throw new Error(`centang ${i + 1} tidak tersimpan | ${await alerts(provider)}`); });
  }
  await provider.waitForTimeout(1500);
  await shot(provider, ulang ? '70' : '44', ulang ? 'penyedia-tahap3b-ajukan-ulang' : 'penyedia-tahap3b-kesiapan-penyerahan');
  const serah = tombol;
  if (!(await serah.isEnabled())) throw new Error(`Serahkan nonaktif: ${(await provider.locator('main').innerText()).match(/persyaratan belum terpenuhi[\s\S]{0,300}/)?.[0]}`);
  await serah.click();
  await provider.waitForTimeout(3000);
  const err = await alerts(provider);
  if (err) throw new Error(err);
  await shot(provider, ulang ? '71' : '45', ulang ? 'penyedia-tahap3b-diajukan-ulang' : 'penyedia-tahap3b-diserahkan');
  return (await provider.getByText(/Diserahkan|Menunggu/).first().innerText().catch(() => 'diserahkan')).trim();
});
ringkasan();
await closeAll();
