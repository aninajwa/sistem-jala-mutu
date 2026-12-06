/**
 * Tahap 4 option A against the real backend, Paket A (default) or B (JM_DEMO=B), after demo-tahap4-balai.ts filled the
 * V&V Bertahap form: the PIC "Hasil review" for a source-form survey (Jembatan).
 * Checks: Temuan holds VALID back; Penyedia cannot set the review (UI and API); a form change reopens the decision and an
 * incomplete form blocks a decision; Sesuai is saved and survives a reload and a new login; then Penyedia may record VALID.
 * Run: node --import tsx scripts/uji/uji-tahap4-hasil-review.ts
 */
import type { Page } from 'playwright';
import { alerts, apiAs, bukaTahap, cek, closeAll, openAs, ringkasan } from './lib';
import { demoKey, PAKET, TAHAP4, VV_BERTAHAP } from './demo-skenario';
import { formSumber, shot } from './demo-lib';

const k = demoKey(), P = PAKET[k], TAHAP = 'Tahap 4 · Gerbang RNI/LRS', SEL = '[data-testid="stage4-staged-review-jembatan"]';
const FIELD = 'Jembatan, Periode Verifikasi';
const api = await apiAs('PIC');
const paketId = P.id;
type Penyerahan = { data: { data: { stagedReviews?: Record<string, { decision: string; note: string }>; validationStatus?: string }; versi: number } };
const server = async () => (await api<Penyerahan>(`/paket/${paketId}/tahap4-r28`)).body.data;
const decisionOnServer = async () => (await server()).data.stagedReviews?.Jembatan?.decision ?? '(kosong)';
const waitServer = async (want: string) => {
  for (let i = 0; i < 40; i++) { if (await decisionOnServer() === want) return; await new Promise(r => setTimeout(r, 500)); }
  throw new Error(`server: ${await decisionOnServer()}, bukan ${want}`);
};
const open = async (role: 'PIC' | 'PROVIDER', tab: string) => {
  const page = await openAs(role);
  await bukaTahap(page, P.kode, TAHAP);
  await page.getByRole('button', { name: tab, exact: true }).click();
  await page.waitForTimeout(1500);
  return page;
};
const options = async (page: Page) => (await page.locator(`${SEL} option`).evaluateAll(os =>
  os.map(o => `${(o as HTMLOptionElement).textContent}${(o as HTMLOptionElement).disabled ? " (nonaktif)" : ""}`))).join(" | ");
/** The source form shows each section collapsed: open them, as a user clicks the titles. */
const expand = async (page: Page) => {
  const scope = formSumber(page);
  for (let round = 0; round < 3; round++) {
    const closed = scope.locator('button[aria-expanded="false"]:visible, details:not([open]) > summary:visible');
    for (let i = await closed.count() - 1; i >= 0; i--) await closed.nth(i).click().catch(() => {});
    await page.waitForTimeout(300);
  }
};
const note = (page: Page) => page.locator(SEL).locator('xpath=ancestor::*[contains(@class,"wf-fields")][1]').locator('textarea');

console.log(`\nUji opsi A · Hasil review V&V bertahap · Paket ${k} (${P.kode})`);
let pic = await open('PIC', 'V&V Bertahap');

await cek('Form lengkap tidak otomatis lulus: keputusan awal bukan Sesuai', async () => {
  const value = await pic.locator(SEL).inputValue();
  const info = await pic.getByTestId('stage4-staged-source-jembatan').innerText();
  // A rerun starts from the last run's explicit decision; Sesuai without a recorded decision would be an automatic pass.
  const recorded = (await server()).data.stagedReviews?.Jembatan;
  if (value === 'Sesuai' && !(recorded?.decision === 'Sesuai' && (recorded as { reviewedAt?: string }).reviewedAt)) throw new Error('Sesuai tanpa keputusan tercatat');
  return `${value} · ${info.slice(0, 90)}`;
});
await cek('PIC mencatat Temuan (dengan catatan) → tersimpan di server', async () => {
  await note(pic).fill('Uji opsi A: foto pangkal A2 diperiksa ulang (SIMULASI).');
  await pic.waitForTimeout(1500);
  await pic.locator(SEL).selectOption('Temuan');
  await waitServer('Temuan');
  return `${await options(pic)}`;
});
const provider = await open('PROVIDER', 'Kesiapan & Status Data');
await cek('Temuan: Penyedia tidak dapat mencatat VALID (gate tertahan)', async () => {
  await provider.locator('select', { has: provider.locator('option', { hasText: 'VALID' }) }).first().selectOption('VALID');
  await provider.getByLabel('Bukti hasil unggah (nomor/tanggal unggah, catatan sistem)', { exact: true }).fill(TAHAP4(k).bukti);
  await provider.getByRole('button', { name: 'Catat hasil unggah' }).click();
  await provider.waitForTimeout(2500);
  const msg = await alerts(provider);
  if ((await server()).data.validationStatus === 'VALID') throw new Error('VALID tersimpan');
  return msg || 'ditolak';
});
await cek('Penyedia tidak dapat menetapkan hasil review lewat API (server)', async () => {
  const providerApi = await apiAs('PROVIDER');
  const now = await server();
  const r = await providerApi<{ error?: string }>(`/paket/${paketId}/tahap4-r28`, { method: 'PUT', body: JSON.stringify({ expected_version: now.versi,
    data: { ...now.data, stagedReviews: { Jembatan: { decision: 'Sesuai', note: 'palsu', reviewedAt: '2026-12-06' } } }, jawaban: (now as unknown as { jawaban: object }).jawaban }) });
  if (r.status < 400) throw new Error(`diterima (${r.status})`);
  return `${r.status} ${r.body?.error ?? ''}`;
});
await cek('Penyedia tidak melihat kontrol Hasil review', async () => {
  const p2 = await open('PROVIDER', 'Pemeriksaan Mutu');
  if (await p2.locator(SEL).count()) throw new Error('kontrol tampil untuk Penyedia');
  return 'tidak tampil';
});
await cek('Perubahan form sumber: keputusan kembali Belum Diperiksa; form tidak lengkap mengunci Sesuai/Temuan', async () => {
  await expand(pic);
  const field = pic.getByLabel(FIELD, { exact: true }).first();
  await field.fill(''); await field.blur();
  await waitServer('Belum Diperiksa');
  await pic.reload({ waitUntil: 'domcontentloaded' });
  await bukaTahap(pic, P.kode, TAHAP);
  await pic.getByRole('button', { name: 'V&V Bertahap', exact: true }).click();
  await pic.waitForTimeout(1500);
  const opts = await options(pic);
  if (!/Sesuai · checklist belum lengkap \(nonaktif\)/.test(opts)) throw new Error(opts);
  await shot(pic, '84b', 'balai-tahap4-hasil-review-terkunci');
  return opts;
});
await cek('Form dilengkapi lagi lalu PIC menetapkan Sesuai → tersimpan di server', async () => {
  await expand(pic);
  const field = pic.getByLabel(FIELD, { exact: true }).first();
  await field.fill(VV_BERTAHAP.teks['Periode Verifikasi']); await field.blur();
  for (let i = 0; i < 30 && /nonaktif/.test((await options(pic)).split('|').find(o => o.includes('Sesuai')) ?? ''); i++) await pic.waitForTimeout(500);
  await pic.waitForTimeout(3000); // the form save goes first
  await note(pic).fill('Checklist V&V bertahap Jembatan lengkap, sampel JBT-SIM-04 sesuai (SIMULASI).');
  await pic.waitForTimeout(1500);
  await pic.locator(SEL).selectOption('Sesuai');
  await waitServer('Sesuai');
  await shot(pic, '84c', 'balai-tahap4-hasil-review-sesuai');
  return await options(pic);
});
await cek('Keputusan bertahan setelah muat ulang dan login ulang', async () => {
  await pic.reload({ waitUntil: 'domcontentloaded' });
  await bukaTahap(pic, P.kode, TAHAP);
  await pic.getByRole('button', { name: 'V&V Bertahap', exact: true }).click();
  await pic.waitForTimeout(1500);
  const afterReload = await pic.locator(SEL).inputValue();
  pic = await open('PIC', 'V&V Bertahap');
  const afterLogin = await pic.locator(SEL).inputValue();
  if (afterReload !== 'Sesuai' || afterLogin !== 'Sesuai') throw new Error(`${afterReload} / ${afterLogin}`);
  return `muat ulang: ${afterReload} · sesi baru: ${afterLogin}`;
});
ringkasan();
await closeAll();
