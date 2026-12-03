/**
 * Read-only UI tour for every role: signs in through the real login form, opens every
 * menu the role may use and every section of one package's workspace, and reports what
 * looks broken or unfinished. Run it after verifyFullFlow so the package has data in
 * every stage.
 *
 * For each page it records: JavaScript errors, console errors, API answers 4xx/5xx, and
 * on-page text that signals a gap ("belum tersedia", "gagal memuat", ...). Every page is
 * photographed to JM_SCREENSHOT_DIR (default frontend/test-results/ui-tour).
 * Any non-GET API request fails the run: the tour must not change data.
 *
 * Needs backend :5000 and frontend :5173 (or JM_BASE_URL). Credentials only from env:
 * JM_PROVIDER_*, JM_PIC_*, JM_DIRECTOR_*, JM_ADMIN_* (EMAIL and PASSWORD; any role left
 * unset is skipped). JM_PACKAGE = package to tour (default: the newest one each role sees).
 * Writes a summary to <screenshot dir>/report.json. Exit 1 when any page has an error.
 */
import { chromium, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const base = process.env.JM_BASE_URL ?? 'http://127.0.0.1:5173';
const shotDir = process.env.JM_SCREENSHOT_DIR ?? fileURLToPath(new URL('../test-results/ui-tour', import.meta.url));
mkdirSync(shotDir, { recursive: true });

const ROLES = [
  { tag: 'penyedia', env: 'JM_PROVIDER', routes: ['/', '/packages', '/entry', '/verification', '/actions', '/reports', '/documents', '/notifications'] },
  { tag: 'pic', env: 'JM_PIC', routes: ['/', '/packages', '/entry', '/verification', '/actions', '/compliance', '/reports', '/documents', '/notifications'] },
  { tag: 'direktorat', env: 'JM_DIRECTOR', routes: ['/', '/packages', '/entry', '/verification', '/actions', '/compliance', '/reports', '/documents', '/notifications'] },
  { tag: 'admin', env: 'JM_ADMIN', routes: ['/', '/data-master', '/packages', '/entry', '/verification', '/actions', '/compliance', '/reports', '/documents', '/notifications', '/audit'] },
];
// Every section of a package workspace (frontend/src/app/navigation.ts workflowSubmodules).
const WORKSPACE = [
  '/packages:Ringkasan Paket', '/entry:Persiapan & SPMK', '/documents:Kalibrasi & personel', '/entry:Validasi produksi',
  '/entry:Survei harian', '/verification:Verval 14 hari', '/entry:Gerbang RNI/LRS', '/verification:Audit tingkat 1–3',
  '/reports:Penerimaan & termin', '/actions:Koreksi berbukti', '/documents:BA & dokumen workflow',
  '/notifications:Pengingat & eskalasi', '/reports:Matriks cakupan diagram',
];
const GAP_TEXT = /belum tersedia|belum terhubung|belum diaktifkan|dinonaktifkan|tidak dapat dimuat|gagal memuat|permintaan supabase gagal|kesalahan dalaman|sesi telah berakhir|halaman tidak ditemukan|di luar kewenangan|backend tidak dapat dihubungi/gi;
const RAW_VALUE = /\bundefined\b|\bNaN\b|\[object Object\]/g; // case-sensitive: leaked JS values

type PageReport = { role: string; page: string; screenshot: string; errors: string[]; warnings: string[] };
const reports: PageReport[] = [];

async function settle(page: Page) {
  await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => undefined);
  await page.waitForFunction(() => !/Memuat|Memeriksa sesi/.test(document.querySelector('main')?.textContent ?? ''), undefined, { timeout: 15000 }).catch(() => undefined);
  await page.waitForTimeout(400);
}

async function tour(role: typeof ROLES[number]) {
  const email = process.env[`${role.env}_EMAIL`], password = process.env[`${role.env}_PASSWORD`];
  if (!email || !password) { console.log(`-- ${role.tag}: kredensial tidak diisi, dilewati`); return; }
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  let pageErrors: string[] = [], pageWarnings: string[] = [];
  page.on('pageerror', error => pageErrors.push(`JS error: ${error.message}`));
  page.on('console', message => { if (message.type() === 'error') pageWarnings.push(`console: ${message.text().slice(0, 200)}`); });
  page.on('request', request => {
    if (request.url().includes('/api/') && request.method() !== 'GET') pageErrors.push(`tur mengirim ${request.method()} ${new URL(request.url()).pathname}`);
  });
  page.on('response', response => {
    const url = new URL(response.url());
    if (!url.pathname.startsWith('/api/')) return;
    if (response.status() >= 500) pageErrors.push(`API ${response.status()} ${url.pathname}`);
    else if (response.status() >= 400) pageWarnings.push(`API ${response.status()} ${url.pathname}`);
  });

  const visit = async (label: string, url: string) => {
    pageErrors = []; pageWarnings = [];
    await page.goto(`${base}${url}`);
    await settle(page);
    // The content area (App.tsx renders it as #main-content); `main` also holds the sidebar shell.
    const text = await page.locator('#main-content').innerText().catch(() => '');
    const gaps = [...new Set([...(text.match(GAP_TEXT) ?? []).map(m => m.toLowerCase()), ...(text.match(RAW_VALUE) ?? [])])];
    if (gaps.length) pageWarnings.push(`teks: ${gaps.join(', ')}`);
    if (text.trim().length < 40) pageWarnings.push('halaman hampir kosong');
    const file = `${role.tag}-${label.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase()}.png`;
    await page.screenshot({ path: `${shotDir}/${file}`, fullPage: true });
    reports.push({ role: role.tag, page: label, screenshot: file, errors: [...new Set(pageErrors)], warnings: [...new Set(pageWarnings)] });
    const mark = pageErrors.length ? 'ERROR' : pageWarnings.length ? 'CEK  ' : 'OK   ';
    console.log(`${mark} ${role.tag.padEnd(10)} ${label}${pageErrors.length || pageWarnings.length ? `  — ${[...new Set([...pageErrors, ...pageWarnings])].join(' | ')}` : ''}`);
  };

  try {
    await page.goto(base);
    await page.fill('#login-email', email);
    await page.fill('#login-password', password);
    await page.click('button[type=submit]');
    await page.waitForSelector('.app-shell, .auth-card h1', { timeout: 30000 });
    if (await page.getByText('Pilih peran akun').count()) await page.locator('.auth-card button').first().click();
    await page.waitForSelector('.app-shell', { timeout: 30000 });

    for (const route of role.routes) await visit(route === '/' ? 'Beranda' : route, route);

    let packageId = process.env.JM_PACKAGE;
    if (!packageId) {
      await page.goto(`${base}/packages`);
      await page.locator('[data-testid^="package-card-"]').first().waitFor({ timeout: 20000 }).catch(() => undefined);
      const testId = await page.locator('[data-testid^="package-card-"]').first().getAttribute('data-testid').catch(() => null);
      packageId = testId?.replace('package-card-', '') ?? undefined;
    }
    if (!packageId) console.log(`CEK   ${role.tag.padEnd(10)} workspace paket — tidak ada paket yang terlihat`);
    else for (const selection of WORKSPACE) {
      await visit(`paket ${packageId} · ${selection.split(':')[1]}`, `${selection.split(':')[0]}?paket=${packageId}&submodule=${encodeURIComponent(selection)}`);
    }
  } finally {
    await browser.close();
  }
}

for (const role of ROLES) {
  try { await tour(role); }
  catch (error) { reports.push({ role: role.tag, page: '(login/navigasi)', screenshot: '', errors: [error instanceof Error ? error.message : String(error)], warnings: [] }); console.log(`ERROR ${role.tag}: ${error instanceof Error ? error.message : error}`); }
}
writeFileSync(`${shotDir}/report.json`, JSON.stringify(reports, null, 2));
const errors = reports.filter(r => r.errors.length).length, warnings = reports.filter(r => !r.errors.length && r.warnings.length).length;
console.log(`\n${reports.length} halaman: ${reports.length - errors - warnings} OK, ${warnings} perlu dicek, ${errors} error. Foto & laporan: ${shotDir}`);
process.exitCode = errors ? 1 : 0;
