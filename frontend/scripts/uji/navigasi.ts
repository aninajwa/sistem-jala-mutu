/**
 * Checks every sidebar menu and submenu for the four roles (Master Checklist sheet "Navigasi", N-001..N-080).
 * For each submenu: URL, page title, rows/cards shown, alerts, failed /api calls, console errors, demo-data markers,
 * and a screenshot. Reads only: it clicks menus and tabs, never a save button. Writes docs/bukti/navigasi/.
 *   $env:JM_HEADLESS='1'; node --import tsx scripts/uji/navigasi.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Page } from 'playwright';
import { alerts, closeAll, openAs, paketInfo, PAKET_UJI, type RoleKey } from './lib';

const OUT = path.resolve('..', 'docs', 'bukti', 'navigasi');
fs.mkdirSync(OUT, { recursive: true });
const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
// Values that only exist in the local R28 demo data (demoScenario/defaultDaily); a logged-in user must never see them.
const DEMO = [/Medan – Binjai/, /D\. Prasetyo/, /B\. Santoso/, /Paket demo/i, /data demo/i, /KOR-DEMO/];
const ROLES: [RoleKey, string][] = [['PROVIDER', 'Penyedia'], ['PIC', 'PIC Balai'], ['DIREKTORAT', 'Direktorat'], ['ADMIN', 'Admin']];

type Row = { role: string; menu: string; submenu: string; url: string; judul: string; isi: number; api: number; apiGagal: string[];
  console: string[]; alert: string; demo: string[]; kosong: boolean; screenshot: string; status: 'OK' | 'PERIKSA' | 'GAGAL'; catatan: string };
const rows: Row[] = [];
const { kode } = await paketInfo(PAKET_UJI);

async function cekHalaman(page: Page, role: string, menu: string, submenu: string, act: () => Promise<void>, track: { api: number; fail: string[]; cons: string[] }) {
  track.api = 0; track.fail = []; track.cons = [];
  let catatan = '';
  try { await act(); } catch (e) { catatan = `klik gagal: ${(e as Error).message.split('\n')[0]}`; }
  await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(1200);
  const main = page.locator('main').last();
  const text = flat(await main.innerText().catch(() => ''));
  const judul = flat(await main.locator('h1, h2').first().innerText().catch(() => '')).slice(0, 80);
  const isi = await main.locator('tbody tr, article, [role="row"], li.wf-row, .wf-card').count().catch(() => 0);
  const alert = (await alerts(page)).slice(0, 160);
  const demo = DEMO.filter(re => re.test(text)).map(String);
  const kosong = /belum ada|tidak ada data|kosong|0 pekerjaan/i.test(text);
  const n = rows.length + 1;
  const file = `${String(n).padStart(3, '0')}-${role}-${menu}-${submenu}`.replace(/[^A-Za-z0-9-]+/g, '_').slice(0, 90) + '.png';
  await page.screenshot({ path: path.join(OUT, file), fullPage: false }).catch(() => {});
  const gagal = catatan || track.fail.length || demo.length || /gagal|error|tidak dapat dimuat/i.test(alert);
  const status: Row['status'] = gagal ? 'GAGAL' : (!judul || (isi === 0 && !kosong)) ? 'PERIKSA' : 'OK';
  const row: Row = { role, menu, submenu, url: page.url().replace(/^https?:\/\/[^/]+/, ''), judul, isi, api: track.api,
    apiGagal: [...track.fail], console: [...track.cons].slice(0, 3), alert, demo, kosong, screenshot: file, status, catatan };
  rows.push(row);
  console.log(`${status.padEnd(7)} ${role} › ${menu} › ${submenu} | ${row.url} | "${judul}" | isi ${isi} | api ${track.api}${track.fail.length ? ` | GAGAL ${track.fail.join(', ')}` : ''}${alert ? ` | alert: ${alert}` : ''}${demo.length ? ` | DEMO ${demo}` : ''}${catatan ? ` | ${catatan}` : ''}`);
}

for (const [key, role] of ROLES) {
  const page = await openAs(key);
  const track = { api: 0, fail: [] as string[], cons: [] as string[] };
  page.on('response', r => {
    if (!/\/api\//.test(r.url())) return;
    track.api++;
    if (r.status() >= 400) track.fail.push(`${r.request().method()} ${r.url().replace(/.*\/api/, '').replace(/\?.*/, '')} ${r.status()}`);
  });
  page.on('console', m => { if (m.type() === 'error') track.cons.push(m.text().slice(0, 160)); });
  const nav = page.locator('nav.side-nav');
  const modules = await nav.locator('.nav-module-button').allInnerTexts();
  for (const raw of modules) {
    const menu = flat(raw);
    const button = nav.locator('.nav-module-button', { hasText: menu }).first();
    if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
    await page.waitForTimeout(300);
    const group = nav.locator('.nav-group').filter({ has: page.locator('.nav-module-button', { hasText: menu }) }).first();
    const children = (await group.locator('.nav-child').allInnerTexts()).map(flat);
    for (const submenu of children) {
      await cekHalaman(page, role, menu, submenu, async () => {
        const g = nav.locator('.nav-group').filter({ has: page.locator('.nav-module-button', { hasText: menu }) }).first();
        if ((await g.locator('.nav-module-button').getAttribute('aria-expanded')) !== 'true') await g.locator('.nav-module-button').click();
        await g.locator('.nav-child', { hasText: submenu }).first().click({ timeout: 10000 });
      }, track);
    }
  }
  // Ringkasan Paket only appears once a package is open (N-015/N-037/N-060/N-080).
  await cekHalaman(page, role, 'Paket', 'Ringkasan Paket', async () => {
    await page.goto(page.url().replace(/(https?:\/\/[^/]+).*/, '$1/packages'), { waitUntil: 'domcontentloaded' });
    const card = page.locator('article').filter({ hasText: kode }).first();
    await card.waitFor({ timeout: 30000 });
    await card.getByRole('button', { name: 'Buka paket' }).click();
    await page.waitForLoadState('networkidle').catch(() => {});
    await nav.locator('.nav-child', { hasText: 'Ringkasan Paket' }).first().click({ timeout: 10000 });
  }, track);
}
await closeAll();

fs.writeFileSync(path.join(OUT, 'hasil.json'), JSON.stringify(rows, null, 2));
const md = ['| # | Role | Menu | Submenu | URL | Judul | Isi | API | Status | Catatan |', '|---|---|---|---|---|---|---|---|---|---|',
  ...rows.map((r, i) => `| ${i + 1} | ${r.role} | ${r.menu} | ${r.submenu} | ${r.url} | ${r.judul.replace(/\|/g, '/')} | ${r.isi} | ${r.api} | ${r.status} | ${[r.catatan, ...r.apiGagal, r.alert, ...r.demo].filter(Boolean).join('; ').replace(/\|/g, '/')} |`)];
fs.writeFileSync(path.join(OUT, 'hasil.md'), md.join('\n') + '\n');
const count = (s: Row['status']) => rows.filter(r => r.status === s).length;
console.log(`\nTotal ${rows.length}: OK ${count('OK')}, PERIKSA ${count('PERIKSA')}, GAGAL ${count('GAGAL')} → docs/bukti/navigasi/`);
