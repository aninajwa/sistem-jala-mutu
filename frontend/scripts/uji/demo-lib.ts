/** Helpers for the demo dry run: fill an R28 source checklist and save numbered screenshots. */
import { mkdirSync, writeFileSync } from 'node:fs';
import type { Locator, Page } from 'playwright';
import { demoKey } from './demo-skenario';

const SHOT_DIR = new URL(`../../../docs/demo/screenshot/${demoKey()}/`, import.meta.url);
mkdirSync(SHOT_DIR, { recursive: true });
/** Screenshot named by Master Script step, e.g. shot(page, '03', 'penyedia-tahap0-diajukan'). */
export async function shot(page: Page, step: string, name: string) {
  const file = new URL(`${step}-${name}.png`, SHOT_DIR);
  await page.screenshot({ path: decodeURIComponent(file.pathname.replace(/^\/([A-Za-z]:)/, '$1')), fullPage: false });
}

/** A real, openable one-page PDF (Helvetica text) marked DATA DUMMY / SIMULASI DEMONSTRASI. */
export function pdfDummy(title: string, lines: string[]): Buffer {
  const esc = (s: string) => s.normalize('NFKD').replace(/[^\x20-\x7e]/g, '').replace(/([\\()])/g, '\\$1');
  const text = ['DATA DUMMY / SIMULASI DEMONSTRASI - BUKAN DOKUMEN RESMI', '', title, '', ...lines, '', 'Dibuat untuk latihan & live demo JALA MUTU. Tanpa tanda tangan.']
    .map((l, i) => `BT /F1 ${i === 2 ? 14 : 10} Tf 50 ${790 - i * 16} Td (${esc(l)}) Tj ET`).join('\n');
  const objs = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>',
    '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 5 0 R>>>>/Contents 4 0 R>>',
    `<</Length ${Buffer.byteLength(text)}>>stream\n${text}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
  let out = '%PDF-1.4\n'; const offs: number[] = [];
  objs.forEach((o, i) => { offs.push(Buffer.byteLength(out)); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}`;
  out += `trailer\n<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

const UPLOAD_DIR = new URL(`../../../docs/demo/upload/${demoKey()}/`, import.meta.url);
const pathOf = (u: URL) => decodeURIComponent(u.pathname.replace(/^\/([A-Za-z]:)/, '$1'));
/** Write the dummy PDF into docs/demo/upload/<A|B>/<folder>/<name> (the upload folder handed to the presenters) and return its path. */
export function berkas(folder: string, name: string, title: string, lines: string[]): string {
  const dir = new URL(`${folder}/`, UPLOAD_DIR); mkdirSync(dir, { recursive: true });
  const file = pathOf(new URL(name, dir)); writeFileSync(file, pdfDummy(title, lines)); return file;
}

/** khusus: answer for one row, keyed by text found in that table row (e.g. 'D.5' → 'Tidak'); overrides `pilihan`. */
export type SumberIsi = { teks: Record<string, string>; tidakBerlaku: string[]; berlaku: string[]; pilihan: string[]; khusus?: Record<string, string> };

/**
 * Fill a source checklist form inside `scope`: text/number/date fields by the label suffix after "<Survei>, ",
 * the "Keberlakuan" selects of optional items, then one radio per group by preference order (first match wins).
 * Returns the number of radio groups answered.
 */
/** The open source-checklist form (the element holding its filter and its answers), not the page header or menus. */
export const formSumber = (page: Page) =>
  page.locator('select[aria-label="Filter checklist sumber"]').first().locator('xpath=ancestor::*[.//input[@type="radio"]][1]');

export async function isiSumber(page: Page, scope: Locator, isi: SumberIsi): Promise<number> {
  // R28 shows each checklist section (A., B., C. ...) collapsed: open every one, as a user clicks the section titles.
  for (let round = 0; round < 3; round++) {
    const closed = scope.locator('button[aria-expanded="false"]:visible, details:not([open]) > summary:visible');
    const n = await closed.count();
    if (!n) break;
    for (let i = n - 1; i >= 0; i--) await closed.nth(i).click().catch(() => {});
    await page.waitForTimeout(300);
  }
  for (const [label, value] of Object.entries(isi.teks)) {
    const field = scope.locator([`input[aria-label$=", ${label}"]`, `textarea[aria-label$=", ${label}"]`, `input[aria-label="${label}"]`, `textarea[aria-label="${label}"]`]
      .map(s => `${s}:visible`).join(', ')).first().or(scope.getByLabel(label, { exact: true }).first());
    if (!(await field.count())) { console.log(`    (field "${label}" tidak tampil)`); continue; }
    await field.fill(value, { timeout: 5000 }).catch(e => console.log(`    (field "${label}" gagal diisi: ${String(e).split(/\r?\n/)[0]})`));
  }
  for (const [items, choice] of [[isi.tidakBerlaku, 'Tidak berlaku'], [isi.berlaku, 'Berlaku']] as const) {
    for (const no of items) {
      const sel = scope.locator(`select[aria-label^="Keberlakuan ${no} "]`).first();
      if (await sel.count()) await sel.selectOption({ label: choice });
    }
  }
  const byName = new Map<string, string[]>(), rowOf = new Map<string, string>();
  const radios = scope.locator('input[type=radio]');
  for (let i = 0, n = await radios.count(); i < n; i++) {
    const r = radios.nth(i), name = (await r.getAttribute('name')) ?? '';
    const label = ((await r.getAttribute('aria-label'))?.split(': ').pop() ?? (await r.locator('xpath=..').innerText())).trim();
    byName.set(name, [...(byName.get(name) ?? []), label]);
    if (isi.khusus && !rowOf.has(name)) rowOf.set(name, await r.evaluate(e => (e.closest('tr') ?? e.closest('fieldset') ?? e.parentElement)?.textContent ?? ''));
  }
  const groups = [...byName].map(([name, labels]) => ({ name, labels }));
  let answered = 0;
  for (const g of groups) {
    const row = rowOf.get(g.name) ?? '';
    const special = Object.entries(isi.khusus ?? {}).find(([key]) => row.includes(key))?.[1];
    const index = [...(special ? [special] : []), ...isi.pilihan].map(p => g.labels.findIndex(l => l === p)).find(i => i >= 0);
    if (index == null) continue;
    const radio = scope.locator(`input[type=radio][name="${g.name}"]`).nth(index);
    if (await radio.isEnabled() && !(await radio.isChecked())) await radio.check({ force: true });
    answered++;
  }
  return answered;
}
