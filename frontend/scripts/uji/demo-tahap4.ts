/**
 * Demo Tahap 4 · Gerbang RNI/LRS, Paket A (default) or B (JM_DEMO=B).
 * JM_FASE=data (default): Penyedia fills the data package and LRS gate, ticks the quality documents, uploads the references.
 * JM_FASE=valid: after PIC's V&V bertahap, Penyedia records the upload result VALID with its evidence.
 * JM_FASE=serah: after Audit Tingkat 1 Lulus, Penyedia records the handover reference for Balai's review, then the local readiness
 *   (in this order: a new handover reference clears the readiness record).
 * Run: node --import tsx scripts/uji/demo-tahap4.ts
 */
import { alerts, bukaTahap, cek, closeAll, openAs, ringkasan } from './lib';
import { demoKey, PAKET, TAHAP4 } from './demo-skenario';
import { berkas, shot } from './demo-lib';
import { SUBMISSION_DOCUMENTS } from '../../src/workflow/model';

const k = demoKey(), P = PAKET[k], D = TAHAP4(k), TAHAP = 'Tahap 4 · Gerbang RNI/LRS';
const fase = process.env.JM_FASE === 'valid' ? 'valid' : process.env.JM_FASE === 'serah' ? 'serah' : 'data';
const p = await openAs('PROVIDER');
console.log(`\nDemo Tahap 4 (${fase}) · Paket ${k} (${P.kode})`);
await bukaTahap(p, P.kode, TAHAP);
const tab = async (name: string) => { await p.getByRole('button', { name, exact: true }).click(); await p.waitForTimeout(1000); };
/** Fill a field and leave it, only if its value differs (an unchanged save is refused as unwired). */
const isi = async (label: string, value: string) => {
  const f = p.getByLabel(label, { exact: true }).first();
  if ((await f.inputValue()) !== value) { await f.fill(value); await f.blur(); await p.waitForTimeout(1500); }
};
/** Tick a checkbox saved to the server first: click, then wait until it shows as checked. */
const centang = async (label: string) => {
  // R28 check rows have no aria-label: the name comes from the surrounding <label> text.
  const box = p.locator('label:visible', { hasText: label }).locator('input[type=checkbox]').first();
  if (await box.isChecked()) return;
  await box.click();
  for (let i = 0; i < 30 && !(await box.isChecked()); i++) await p.waitForTimeout(500);
  if (!(await box.isChecked())) throw new Error(`centang "${label}" tidak tersimpan | ${await alerts(p)}`);
};

if (fase === 'data') {
  await shot(p, '80', 'penyedia-tahap4-awal');
  await cek('Penyedia mengisi Paket Data & gerbang RNI/LRS', async () => {
    await tab('Paket Data');
    await isi('Referensi data sumber / raw', D.raw);
    await isi('Referensi data tervalidasi', D.tervalidasi);
    await isi('Referensi bukti visual (bila berlaku)', D.visual);
    await isi('Deviasi panjang (m)', D.deviasi);
    const format = p.locator('select', { has: p.locator('option', { hasText: 'GeoJSON' }) }).first();
    if ((await format.inputValue()) !== D.format) { await format.selectOption(D.format); await p.waitForTimeout(1500); }
    await isi('Kesalahan topologi', D.topologi);
    await isi('Tanggal validasi RNI', D.tanggalRni);
    for (const c of ['STA konsisten antar data', 'Seluruh data berkoordinat dan terikat LRS', 'Format kode & glossary sesuai', 'Data sumber dipisahkan', 'Data tervalidasi dipisahkan']) await centang(c);
    const err = await alerts(p);
    if (err) throw new Error(err);
    await shot(p, '81', 'penyedia-tahap4-paket-data');
    return 'gerbang terisi';
  });
  await cek('Penyedia mencentang kelengkapan dokumen mutu', async () => {
    await tab('Pemeriksaan Mutu');
    const boxes = p.locator('[data-testid^="check-submission-doc-"]');
    if (await boxes.count() !== SUBMISSION_DOCUMENTS.length) throw new Error(`${await boxes.count()} kotak, harus ${SUBMISSION_DOCUMENTS.length}`);
    if (!(await boxes.first().isVisible())) { // the list sits in a collapsed section
      await boxes.first().locator('xpath=ancestor::details[1]/summary').click();
      await p.waitForTimeout(500);
    }
    for (let i = 0; i < SUBMISSION_DOCUMENTS.length; i++) {
      const box = boxes.nth(i);
      if (await box.isChecked()) continue;
      await box.click(); // saved to the server first; shows as checked after the reply
      for (let n = 0; n < 30 && !(await box.isChecked()); n++) await p.waitForTimeout(500);
      if (!(await box.isChecked())) throw new Error(`dokumen ${i + 1} tidak tersimpan | ${await alerts(p)}`);
    }
    await shot(p, '82', 'penyedia-tahap4-pemeriksaan-mutu');
    return `${SUBMISSION_DOCUMENTS.length} dokumen dicentang`;
  });
  for (const [jenis, name, title] of [
    ['Paket / referensi data sumber', `${k}-T4-referensi-data-sumber.pdf`, 'Referensi paket data sumber (raw)'],
    ['Paket / referensi data tervalidasi', `${k}-T4-referensi-data-tervalidasi.pdf`, 'Referensi paket data tervalidasi'],
    ['Dokumen mutu pendukung', `${k}-T4-rekap-dokumen-mutu.pdf`, 'Rekap dokumen mutu Tahap 0-3B'],
  ] as const) {
    await cek(`Penyedia mengunggah "${jenis}"`, async () => {
      await tab('Dokumen & Bukti');
      await p.getByRole('combobox', { name: 'Jenis dokumen' }).selectOption({ label: jenis }); // the list below shows this type only
      await p.waitForTimeout(800);
      if (await p.getByText(name).count()) return 'sudah ada';
      const file = berkas('07-TAHAP-4-GERBANG-RNI-LRS', name, title, [`Paket: ${P.kode}`, `Data sumber: ${D.raw}`, `Data tervalidasi: ${D.tervalidasi}`,
        `Gerbang RNI/LRS: deviasi ${D.deviasi} m, ${D.format}, topologi ${D.topologi} kesalahan, RNI divalidasi ${D.tanggalRni}`]);
      const [chooser] = await Promise.all([p.waitForEvent('filechooser', { timeout: 15000 }), p.getByRole('button', { name: 'Unggah berkas' }).first().click()]);
      await chooser.setFiles(file);
      await p.getByText(name).first().waitFor({ timeout: 30000 });
      return 'terunggah';
    });
  }
  await cek('Penyedia melihat ringkasan kesiapan', async () => {
    await tab('Kesiapan & Status Data');
    await shot(p, '83', 'penyedia-tahap4-kesiapan');
    return (await p.locator('main').innerText()).match(/Gerbang RNI\/LRS[^\n]*\n[^\n]*/)?.[0].replace(/\n/g, ' ') ?? 'tampil';
  });
} else if (fase === 'serah') {
  await cek('Penyedia mencatat referensi penyerahan untuk pemeriksaan Balai', async () => {
    await tab('Kesiapan & Status Data');
    const ref = p.getByTestId('input-stage4-review-handover');
    if ((await ref.inputValue()) !== D.serah) { await ref.fill(D.serah); await ref.blur(); await p.waitForTimeout(3000); }
    const err = await alerts(p);
    if (err && /tidak|gagal|belum/i.test(err)) throw new Error(err);
    return D.serah;
  });
  await cek('Penyedia mencatat kesiapan lokal', async () => {
    const btn = p.getByTestId('button-submission-validate');
    if (await btn.isEnabled()) { await btn.click(); await p.waitForTimeout(3000); }
    await p.reload({ waitUntil: 'domcontentloaded' });
    await bukaTahap(p, P.kode, TAHAP);
    await tab('Kesiapan & Status Data');
    const text = await p.locator('main').innerText();
    await shot(p, '87', 'penyedia-tahap4-serah');
    const siap = text.match(/Kesiapan lokal\s*\n?\s*[^\n]*/)?.[0].replace(/\s+/g, ' ') ?? '';
    const serah = text.match(/Referensi serah untuk pemeriksaan Balai\s*\n?\s*[^\n]*/)?.[0].replace(/\s+/g, ' ') ?? '';
    if (!/Tercatat/.test(siap) || !serah.includes(D.serah)) throw new Error(`${siap} | ${serah} | ${await alerts(p)}`);
    return `${siap} · ${serah}`;
  });
} else {
  await cek('Penyedia mencatat hasil unggah VALID dengan bukti', async () => {
    await tab('Kesiapan & Status Data');
    const sel = p.locator('select', { has: p.locator('option', { hasText: 'VALID' }) }).first();
    if ((await sel.inputValue()) !== 'VALID') await sel.selectOption('VALID');
    await isi('Bukti hasil unggah (nomor/tanggal unggah, catatan sistem)', D.bukti);
    const btn = p.getByRole('button', { name: 'Catat hasil unggah' });
    if (await btn.isEnabled()) { await btn.click(); await p.waitForTimeout(3000); }
    const err = await alerts(p);
    if (err) throw new Error(err);
    await shot(p, '86', 'penyedia-tahap4-valid');
    return (await p.locator('main').innerText()).match(/Status validasi tercatat \(paket\)\s*\n?\s*[^\n]*/)?.[0].replace(/\s+/g, ' ') ?? '';
  });
}
ringkasan();
await closeAll();
