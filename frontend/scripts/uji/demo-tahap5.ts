/**
 * Demo Tahap 5 · Audit Mutu for Paket A (default) or B (JM_DEMO=B).
 * JM_LEVEL=1 (Penyedia) | 2 (PIC Balai) | 3 (Direktorat). JM_FASE=lulus (default) | tolak (level 2: opens kasus 2).
 * Kasus 2 (level 2, tolak): the first sampled unit is "Tidak Valid"; the rejection opens the case in Tindakan Perbaikan.
 * Each level: record the sample scope, fill the audit checklist form, tick the review checks, record the BA and the decision.
 * Run: node --import tsx scripts/uji/demo-tahap5.ts
 */
import type { Page } from 'playwright';
import { alerts, bukaTahap, cek, closeAll, openAs, ringkasan } from './lib';
import { AUDIT, AUDIT_FORM, demoKey, PAKET } from './demo-skenario';
import { formSumber, isiSumber, shot } from './demo-lib';

const k = demoKey(), P = PAKET[k];
const level = Number(process.env.JM_LEVEL ?? '1') as 1 | 2 | 3;
const fase = process.env.JM_FASE === 'tolak' ? 'tolak' : 'lulus';
const role = level === 1 ? 'PROVIDER' : level === 2 ? 'PIC' : 'DIREKTORAT';
const A = AUDIT(k, level);
const no = 90 + level * 2 + (fase === 'tolak' ? 1 : 0);
console.log(`\nDemo Tahap 5 · Audit tingkat ${level} (${fase}) · Paket ${k} (${P.kode})`);

const page = await openAs(role);
const tab = async (p: Page, id: string) => { await p.getByTestId(`stage5-tab-${id}`).click(); await p.waitForTimeout(1200); };
await bukaTahap(page, P.kode, 'Tahap 5');
await page.getByTestId(`button-audit-level-${level}`).click();
await page.waitForTimeout(1200);

await cek(`Syarat audit tingkat ${level} terpenuhi`, async () => {
  const text = await page.locator('main').innerText();
  const gate = text.match(/Syarat Tingkat \d[\s\S]{0,400}/)?.[0].replace(/\s+/g, ' ') ?? '';
  if (/Belum lulus|Belum tercatat/.test(gate)) throw new Error(gate);
  await shot(page, String(no), `audit${level}-ringkasan`);
  return gate.slice(0, 200);
});

await cek(`Cakupan / sampel audit tingkat ${level} tercatat`, async () => {
  await tab(page, 'sampel');
  const badge = page.getByText(/\d+ unit · \d+ rekaman sumber/).first();
  // After a closed case or a change upstream the level needs a fresh sample (R28: Siapkan ulang sampel), also after a rejection.
  const fresh = /Perlu Review Ulang|Ditolak/.test(await page.locator('.stage5-header').innerText());
  if (/^0 unit/.test(await badge.innerText()) || fresh) {
    await page.getByTestId(`button-create-samples-${level}`).click();
    await page.waitForTimeout(3000);
  }
  const now = await badge.innerText();
  if (/^0 unit/.test(now)) throw new Error(`${now} | ${await alerts(page)}`);
  if (level > 1) {
    // Balai/Direktorat check each sampled unit and record its evidence.
    const rows = page.locator(`[data-testid^="sample-unit-"]`);
    for (let i = 0, n = await rows.count(); i < n; i++) {
      const row = rows.nth(i), unit = (await row.locator('strong').first().innerText()).trim();
      const result = fase === 'tolak' && i === 0 ? 'Tidak Valid' : 'Valid';
      const select = row.locator('select');
      if ((await select.inputValue()) !== result) { await select.selectOption(result); await page.waitForTimeout(2000); }
      const ev = row.locator('input');
      const want = `${A.buktiSampel} · ${unit}`;
      if ((await ev.inputValue()) !== want) { await ev.fill(want); await ev.blur(); await page.waitForTimeout(2000); }
    }
  }
  await shot(page, String(no), `audit${level}-sampel`);
  return now;
});

await cek(`Formulir audit tingkat ${level} terisi (checklist Jembatan)`, async () => {
  await tab(page, 'formulir');
  // The form saves each answer in turn; a field typed while an earlier save lands can be lost, so fill twice if needed.
  let n = 0, left = '';
  for (let round = 0; round < 2; round++) {
    n = await isiSumber(page, formSumber(page), AUDIT_FORM(level));
    await page.waitForTimeout(4000);
    left = (await page.getByText(/isian perlu dilengkapi/).allInnerTexts()).join(' ').trim();
    if (!left) break;
  }
  if (left) {
    const empty = await formSumber(page).locator('input:not([type=radio]):not([type=checkbox]):not([type=file]), textarea').evaluateAll(es => es.filter(e => !(e as HTMLInputElement).value).map(e => e.getAttribute('aria-label') ?? e.id));
    throw new Error(`${n} dijawab; ${left} kosong: ${empty.join(' | ')}`);
  }
  await shot(page, String(no), `audit${level}-formulir`);
  return `${n} butir dijawab "Ya"`;
});

await cek(`Keputusan audit tingkat ${level}: ${fase === 'tolak' ? 'Ditolak (kasus 2)' : 'Lulus'}`, async () => {
  await tab(page, 'keputusan');
  const checks = page.locator(`[data-testid^="check-audit-review-${level}-"]`);
  for (let i = 0, n = await checks.count(); i < n; i++) {
    const box = checks.nth(i);
    if (!(await box.isChecked())) { await box.check(); await page.waitForTimeout(1500); }
  }
  if (level === 3) {
    const ref = page.getByTestId('input-audit-bridge-trust-reference');
    if ((await ref.inputValue()) !== A.frm01) { await ref.fill(A.frm01); await ref.blur(); await page.waitForTimeout(1500); }
    const score = page.getByTestId('input-audit-bridge-score');
    if ((await score.inputValue()) !== A.skor) { await score.fill(A.skor); await score.blur(); await page.waitForTimeout(1500); }
  }
  await page.getByTestId(`select-audit-status-${level}`).selectOption(fase === 'tolak' ? 'Ditolak' : 'Lulus');
  await page.getByTestId(`input-audit-note-${level}`).fill(fase === 'tolak' ? A.catatanTolak : A.catatan);
  if (fase === 'tolak') {
    await page.getByTestId(`select-audit-rejection-type-${level}`).selectOption('Jembatan');
    await page.getByTestId(`input-audit-rejection-${level}`).fill(A.alasanTolak);
  }
  await page.getByTestId(`input-audit-ba-${level}`).fill(A.ba);
  await page.getByTestId(`button-save-audit-${level}`).click();
  await page.waitForTimeout(4000);
  const err = await alerts(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await bukaTahap(page, P.kode, 'Tahap 5');
  await page.getByTestId(`button-audit-level-${level}`).click();
  await page.waitForTimeout(1500);
  const status = (await page.getByTestId(`audit-stage-${level}`).innerText()).replace(/\s+/g, ' ');
  await shot(page, String(no), `audit${level}-keputusan-${fase}`);
  const want = fase === 'tolak' ? /Ditolak/ : /Lulus/;
  if (!want.test(status)) throw new Error(`${status} | ${err}`);
  return status;
});
ringkasan();
await closeAll();
