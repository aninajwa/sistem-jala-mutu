/**
 * Demo Tahap 6 · Penerimaan for Paket A (default) or B (JM_DEMO=B), both roles in order. Each step checks its own state,
 * so the script can be re-run after a stop:
 * Penyedia submits the handover and uploads the final report → Balai marks the handover reviewed, assesses the 5 acceptance
 * criteria and records the supporting documents of T1–T3 → Penyedia completes T1–T3 and records the final report →
 * Balai records T4 → Penyedia completes T4 → Balai records the final acceptance with its BA.
 * Run: node --import tsx scripts/uji/demo-tahap6.ts
 */
import type { Page } from 'playwright';
import { alerts, bukaTahap, cek, closeAll, openAs, ringkasan } from './lib';
import { demoKey, PAKET, TAHAP6 } from './demo-skenario';
import { berkas, shot } from './demo-lib';
import { ACCEPTANCE_CRITERIA } from '../../src/workflow/acceptanceReadiness';

const k = demoKey(), P = PAKET[k], D = TAHAP6(k);
console.log(`\nDemo Tahap 6 · Penerimaan · Paket ${k} (${P.kode})`);
const buka = async (role: 'PROVIDER' | 'PIC') => { const p = await openAs(role); await bukaTahap(p, P.kode, 'Tahap 6'); await p.waitForTimeout(1500); return p; };
const tab = async (p: Page, name: string) => { await p.getByRole('button', { name, exact: true }).click(); await p.waitForTimeout(1200); };
const centang = async (p: Page, label: string) => {
  const box = p.locator('label', { hasText: label }).locator('input[type=checkbox]').first();
  if (await box.isChecked()) return 'sudah';
  await box.click();
  for (let i = 0; i < 30 && !(await box.isChecked()); i++) await p.waitForTimeout(500);
  if (!(await box.isChecked())) throw new Error(`"${label}" tidak tersimpan | ${await alerts(p)}`);
  return 'tercatat';
};
const termin = async (p: Page, ids: ('T1' | 'T2' | 'T3' | 'T4')[]) => {
  await tab(p, 'Termin & Laporan');
  const out: string[] = [];
  for (const id of ids) {
    const card = p.getByTestId(`row-term-${id}`);
    if (/Selesai/.test(await card.locator('.stage6-term-head').innerText())) { out.push(`${id} sudah`); continue; }
    await p.getByTestId(`input-term-note-${id}`).fill(D.termin[id][0]);
    await p.getByTestId(`input-term-date-${id}`).fill(D.termin[id][1]);
    await p.getByTestId(`input-term-progress-${id}`).fill('100');
    await p.getByTestId(`button-save-term-${id}`).click();
    await p.waitForTimeout(3000);
    const head = await card.locator('.stage6-term-head').innerText();
    if (!/Selesai/.test(head)) throw new Error(`${id}: ${head} | ${await alerts(p)}`);
    out.push(`${id} selesai`);
  }
  return out.join(', ');
};

let p = await buka('PROVIDER');
await cek('Penyedia mengajukan penyerahan data Jembatan', async () => {
  await tab(p, 'Penyerahan & Dokumen');
  if (await p.getByText(/Penyerahan Jembatan: (Diajukan|Diperiksa|Telah Diperiksa)/).count()) return 'sudah diajukan';
  const form = p.locator('.stage6-handover-form');
  await form.getByLabel('Cakupan data / ruas').fill(D.cakupan);
  await form.getByLabel('Referensi data dan bukti QA/QC').fill(D.buktiQa);
  await p.waitForTimeout(500);
  const syarat = await form.locator('details summary').allInnerTexts();
  await form.getByRole('button', { name: /Ajukan (ulang|penyerahan)/ }).click();
  await p.waitForTimeout(3000);
  const e = await alerts(p);
  if (e) throw new Error(`${e} | ${syarat.join(' ')}`);
  await shot(p, '110', 'penyedia-tahap6-penyerahan');
  return (await p.locator('.stage6-handover-status').innerText().catch(() => 'diajukan')).trim();
});
await cek('Penyedia mengunggah laporan akhir (dokumen pendukung)', async () => {
  const name = `${k}-T6-laporan-akhir.pdf`;
  if (await p.getByText(name).count()) return 'sudah ada';
  const file = berkas('09-TAHAP-6-PENERIMAAN', name, `Laporan akhir survei kondisi jembatan · ${P.kode}`, [D.laporan, D.cakupan, `Bukti QA/QC: ${D.buktiQa}`]);
  const [chooser] = await Promise.all([p.waitForEvent('filechooser', { timeout: 15000 }), p.getByRole('button', { name: 'Unggah berkas' }).first().click()]);
  await chooser.setFiles(file);
  await p.getByText(name).first().waitFor({ timeout: 30000 });
  return 'terunggah';
});

let b = await buka('PIC');
await cek('PIC menandai penyerahan Jembatan telah diperiksa', async () => {
  const btn = b.getByRole('button', { name: 'Tandai telah diperiksa' });
  if (await btn.count()) { await btn.first().click(); await b.waitForTimeout(3000); }
  const e = await alerts(b);
  if (e) throw new Error(e);
  await shot(b, '111', 'balai-tahap6-penyerahan-diperiksa');
  return (await b.locator('.stage6-handover-item-head').first().innerText()).replace(/\s+/g, ' ');
});
await cek('PIC menilai seluruh kriteria penerimaan', async () => {
  await tab(b, 'Pemeriksaan Data');
  for (const c of ACCEPTANCE_CRITERIA) await centang(b, c);
  await shot(b, '112', 'balai-tahap6-kriteria');
  return (await b.locator('.stage6-criteria-progress').innerText()).trim();
});
await cek('PIC mencatat dokumen pendukung termin T1–T3', async () => {
  await tab(b, 'Keputusan Penerimaan');
  for (const t of ['T1', 'T2', 'T3']) await centang(b, `Dokumen pendukung Termin ${t} tercatat`);
  return 'T1, T2, T3';
});

p = await buka('PROVIDER');
await cek('Penyedia menyelesaikan termin T1–T3', () => termin(p, ['T1', 'T2', 'T3']));
await cek('Penyedia mencatat laporan akhir', async () => {
  const ref = p.getByTestId('input-semester-two-finalReportReference');
  if ((await ref.inputValue()) !== D.laporan) { await ref.fill(D.laporan); await ref.blur(); await p.waitForTimeout(2500); }
  return centang(p, 'Laporan akhir tersedia');
});

b = await buka('PIC');
await cek('PIC mencatat dokumen pendukung termin T4', async () => {
  await tab(b, 'Keputusan Penerimaan');
  return centang(b, 'Dokumen pendukung Termin T4 tercatat');
});
p = await buka('PROVIDER');
await cek('Penyedia menyelesaikan termin T4', async () => {
  const r = await termin(p, ['T4']);
  await shot(p, '113', 'penyedia-tahap6-termin');
  return r;
});

b = await buka('PIC');
await cek('PIC mencatat penerimaan akhir (Diterima) dengan BA', async () => {
  await tab(b, 'Keputusan Penerimaan');
  let e = '';
  if ((await b.getByTestId('button-final-acceptance').innerText()).trim() !== 'Penerimaan akhir tercatat') {
    await b.getByTestId('select-acceptance-decision').selectOption('Diterima');
    await b.getByTestId('input-final-acceptance-ba').fill(D.baAkhir);
    await b.getByTestId('button-final-acceptance').click();
    await b.waitForTimeout(3500);
    e = await alerts(b);
  }
  b = await buka('PIC');
  await tab(b, 'Keputusan Penerimaan');
  const ba = await b.getByTestId('input-final-acceptance-ba').inputValue();
  const tombol = (await b.getByTestId('button-final-acceptance').innerText()).trim();
  await shot(b, '114', 'balai-tahap6-penerimaan-akhir');
  if (ba !== D.baAkhir || tombol !== 'Penerimaan akhir tercatat') throw new Error(`${ba} · ${tombol} | ${e}`);
  // The Penyedia sees Balai's decision on its overview.
  p = await buka('PROVIDER');
  const text = (await p.locator('main').innerText()).replace(/\s+/g, ' ');
  await shot(p, '115', 'penyedia-tahap6-hasil-penerimaan');
  return `${tombol} · ${ba} · Penyedia: ${text.match(/Keputusan Diterima.{0,60}/)?.[0] ?? '-'}`;
});
ringkasan();
await closeAll();
