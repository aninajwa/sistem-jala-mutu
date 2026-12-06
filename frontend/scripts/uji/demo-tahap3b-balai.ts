/**
 * Demo Tahap 3B · Balai side for Paket A (default) or B (JM_DEMO=B).
 * JM_FASE=temuan (default): PIC samples JBT-SIM-04, fills the joint inspection with the photo finding and records
 *   "Temuan" → the app opens Tindakan Perbaikan kasus 1.
 * JM_FASE=tutup: after the case is closed, PIC updates the joint inspection and records "Sesuai".
 * Run: node --import tsx scripts/uji/demo-tahap3b-balai.ts
 */
import { alerts, bukaTahap, cek, closeAll, openAs, ringkasan, tugas } from './lib';
import { BERSAMA, demoKey, KASUS1, PAKET } from './demo-skenario';
import { berkas, formSumber, isiSumber, shot } from './demo-lib';

const k = demoKey(), P = PAKET[k], TAHAP = 'Tahap 3B · Verval 14 hari';
const fase = process.env.JM_FASE === 'tutup' ? 'tutup' : 'temuan';
const pic = await openAs('PIC');
console.log(`\nDemo Tahap 3B Balai (${fase}) · Paket ${k} (${P.kode})`);
const tab = async (name: string) => { await pic.getByRole('button', { name, exact: true }).click(); await pic.waitForTimeout(1000); };

if (fase === 'temuan') {
  await cek('PIC mendapat tugas review verval periode', () => tugas(pic, P.nama, /verval|Verval|periode/i, 30000));
  await shot(pic, '50', 'balai-notifikasi-verval');
}
await bukaTahap(pic, P.kode, TAHAP);

// Both phases: a resubmitted period starts without Balai's sample, so it is chosen again.
await cek(`PIC memilih sampel validasi lapangan ${KASUS1.sampel}`, async () => {
  await tab('Keputusan & Tindak Lanjut');
  const box = pic.getByRole('checkbox', { name: new RegExp(`^${KASUS1.sampel} ·`) });
  if (!(await box.isChecked())) {
    await box.click(); // saved to the server first; shows as checked after the reply
    for (let i = 0; i < 30 && !(await box.isChecked()); i++) await pic.waitForTimeout(500);
    if (!(await box.isChecked())) throw new Error(`centang sampel tidak tersimpan | ${await alerts(pic)}`);
  }
  if (fase === 'temuan') await shot(pic, '51', 'balai-tahap3b-sampel');
  return (await pic.getByText(/Rutin: \d+\/\d+ jembatan/).first().innerText()).trim();
});

await cek(`PIC mengisi Pemeriksaan Bersama (${fase})`, async () => {
  await tab('Pemeriksaan Bersama');
  const n = await isiSumber(pic, formSumber(pic), BERSAMA(fase));
  await pic.waitForTimeout(1000);
  const left = (await pic.getByText(/isian perlu dilengkapi/).allInnerTexts()).join(' ').trim();
  await shot(pic, fase === 'temuan' ? '52' : '72', `balai-tahap3b-pemeriksaan-bersama-${fase}`);
  if (left) throw new Error(`${n} grup dijawab; ${left}`);
  return `${n} grup pilihan dijawab, isian wajib lengkap`;
});
if (fase === 'temuan') {
  await cek('PIC mengunggah berita acara pemeriksaan lapangan (bukti temuan)', async () => {
    const name = `${k}-T3B-catatan-lapangan-${KASUS1.sampel}.pdf`;
    if (await pic.getByText(name).count()) return 'sudah ada';
    const file = berkas('05-TAHAP-3B-VERVAL', name, `Catatan pemeriksaan lapangan Balai · ${KASUS1.sampel}`,
      [`Paket: ${P.kode}`, 'Periode 1 · 4-17 November 2026 · diperiksa 18 November 2026', `Temuan: ${KASUS1.temuan}`, `Tindakan: ${KASUS1.tindakan}`]);
    const [chooser] = await Promise.all([pic.waitForEvent('filechooser', { timeout: 15000 }), pic.getByRole('button', { name: 'Unggah berkas' }).first().click()]);
    await chooser.setFiles(file);
    await pic.getByText(name).first().waitFor({ timeout: 30000 });
    return 'terunggah';
  });
}

await cek(`PIC mencatat keputusan "${fase === 'temuan' ? 'Temuan' : 'Sesuai'}"`, async () => {
  // Every answer saved after a decision marks the review pending again (R28): let the joint-inspection saves finish,
  // decide, then reload and decide again if a late save reopened the review.
  const teks = fase === 'temuan' ? KASUS1.temuan : 'Foto sandaran kanan dan pangkal A2 JBT-SIM-04 sudah lengkap; pemeriksaan bersama periode 1 sesuai (SIMULASI).';
  const select = pic.locator('select', { has: pic.locator('option', { hasText: 'Temuan' }) }).first();
  const target = fase === 'temuan' ? 'Temuan' : 'Sesuai';
  for (let attempt = 1; ; attempt++) {
    await pic.waitForTimeout(6000);
    await tab('Keputusan & Tindak Lanjut');
    const note = pic.getByRole('textbox', { name: 'Catatan hasil pemeriksaan' });
    if ((await note.inputValue()) !== teks) { await note.fill(teks); await note.blur(); await pic.waitForTimeout(2000); }
    const chosen = await select.evaluate(e => (e as HTMLSelectElement).selectedOptions[0]?.text ?? '');
    if (!chosen.startsWith(target)) {
      const option = (await select.locator('option').allInnerTexts()).find(o => o.startsWith(target))!;
      await select.selectOption({ label: option });
      await pic.waitForTimeout(3000);
      const err = (await pic.locator('[role=alert]').allInnerTexts()).join(' | ').replace(/\s+/g, ' ').trim();
      if (err) throw new Error(err);
    }
    await pic.reload({ waitUntil: 'domcontentloaded' });
    await bukaTahap(pic, P.kode, TAHAP);
    await tab('Keputusan & Tindak Lanjut');
    if ((await select.evaluate(e => (e as HTMLSelectElement).selectedOptions[0]?.text ?? '')).startsWith(target)) break;
    if (attempt === 3) throw new Error('keputusan tertimpa simpanan jawaban setelah 3 percobaan');
  }
  await shot(pic, fase === 'temuan' ? '53' : '73', `balai-tahap3b-keputusan-${fase}`);
  return await select.evaluate(e => (e as HTMLSelectElement).selectedOptions[0]?.text ?? '');
});
if (fase === 'tutup') {
  await cek('PIC mencatat validasi lapangan jembatan (sampel ≥10%)', async () => {
    await tab('Keputusan & Tindak Lanjut');
    const ref = pic.getByRole('textbox', { name: 'Referensi laporan validasi lapangan' });
    if (!(await ref.inputValue())) { await ref.fill(`LAP-VAL-SIM-${k}/P1/${KASUS1.sampel}`); await ref.blur(); await pic.waitForTimeout(2000); }
    const box = pic.getByRole('checkbox', { name: 'Validasi lapangan jembatan oleh Pengguna Jasa' });
    if (!(await box.isChecked())) {
      await box.click();
      await pic.waitForTimeout(2500);
      if (!(await box.isChecked())) throw new Error(`centang tidak tersimpan | ${(await pic.locator('[role=alert]').allInnerTexts()).join(' ')}`);
    }
    return 'validasi lapangan tercatat';
  });
  // Period 1 is the last period of the schedule: the final-period validation (location, tool unchanged) is recorded too.
  await cek('PIC mencatat validasi periode akhir (lokasi uji, alat tidak berubah)', async () => {
    await tab('Keputusan & Tindak Lanjut');
    const loc = pic.getByTestId('input-cycle-final-location');
    const lokasi = `${KASUS1.sampel} · Jembatan Kali Simulasi (uji validasi akhir, SIMULASI)`;
    if ((await loc.inputValue()) !== lokasi) { await loc.fill(lokasi); await loc.blur(); await pic.waitForTimeout(2000); }
    for (const id of ['check-cycle-tool-unchanged', 'check-cycle-final-period-validation']) {
      const box = pic.getByTestId(id);
      if (await box.isChecked()) continue;
      await box.click();
      for (let i = 0; i < 30 && !(await box.isChecked()); i++) await pic.waitForTimeout(500);
      if (!(await box.isChecked())) throw new Error(`${id} tidak tersimpan | ${await alerts(pic)}`);
    }
    return lokasi;
  });
  await cek('PIC mencatat nomor BA V&V 2-Mingguan periode 1', async () => {
    await tab('BA');
    const ba = `BA-SIM-${k}/T3B/P1/001`;
    // A recorded BA is recorded again when the period is marked for re-review (e.g. after a schedule change).
    if (await pic.getByText(ba).count() && !(await pic.getByText('Perlu diperiksa ulang').count())) return 'sudah tercatat';
    await pic.getByRole('textbox', { name: 'Nomor BA V&V 2-Mingguan yang diterbitkan' }).fill(ba);
    await pic.waitForTimeout(800);
    const catat = pic.getByRole('button', { name: 'Catat nomor BA' });
    if (!(await catat.isEnabled())) {
      await pic.getByText('Persyaratan pencatatan BA').click();
      await pic.waitForTimeout(500);
      throw new Error(`Catat nomor BA nonaktif: ${(await pic.locator('main').innerText()).match(/Persyaratan pencatatan BA[\s\S]{0,600}/)?.[0]}`);
    }
    await catat.click();
    await pic.waitForTimeout(3000);
    const err = (await pic.locator('[role=alert]').allInnerTexts()).join(' | ').replace(/\s+/g, ' ').trim();
    if (err) throw new Error(err);
    await shot(pic, '74', 'balai-tahap3b-ba-periode1');
    return ba;
  });
}
if (fase === 'temuan') {
  await cek('Tindakan Perbaikan kasus 1 terbuka', async () => {
    await pic.getByRole('link', { name: 'Tindakan Perbaikan' }).first().click().catch(() => pic.getByText('Tindakan Perbaikan').first().click());
    await pic.waitForTimeout(1500);
    await pic.getByText('Tindak Lanjut Paket', { exact: true }).first().click(); // the default "Antrian Verifikasi" lists proposals only
    await pic.waitForTimeout(2500);
    const row = pic.getByText(/Temuan proses verval/).first();
    await row.waitFor({ timeout: 15000 });
    await shot(pic, '54', 'balai-tindakan-perbaikan-kasus1-terbuka');
    return (await pic.locator('main').innerText()).match(/Temuan proses verval[^\n]*/)?.[0] ?? 'kasus tampil';
  });
}
ringkasan();
await closeAll();
