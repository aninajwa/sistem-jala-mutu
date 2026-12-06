/**
 * Shared helpers for the visible (headed) Playwright checks in scripts/uji. Each role logs in through R28's own
 * login screen in its own browser window, using JM_<ROLE>_EMAIL / JM_<ROLE>_PASSWORD from the environment only.
 * The frontend must run on JM_APP_URL (default http://localhost:5173) and the backend on :5000.
 * These scripts change server data of the test package they are given. Never point them at a real package.
 */
import { readFileSync } from 'node:fs';
import { chromium, type Browser, type Page } from 'playwright';
import { createClient } from '@supabase/supabase-js';

export const APP = process.env.JM_APP_URL ?? 'http://localhost:5173';
export const API = process.env.JM_API_URL ?? 'http://localhost:5000/api';
const SLOW = Number(process.env.JM_SLOWMO ?? 250);
const HEADLESS = process.env.JM_HEADLESS === '1';

export type RoleKey = 'PROVIDER' | 'PIC' | 'DIREKTORAT' | 'ADMIN';
export const ROLE_NAME: Record<RoleKey, string> = {
  PROVIDER: 'Penyedia Jasa / Ketua Tim', PIC: 'PIC Balai / Pengguna Jasa', DIREKTORAT: 'Direktorat / Pusat', ADMIN: 'Admin',
};

const env = Object.fromEntries(readFileSync(new URL('../../.env', import.meta.url), 'utf8').split(/\r?\n/)
  .filter(line => /^[A-Z_]+=/.test(line)).map(line => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1).trim()]));

function credentials(role: RoleKey) {
  const email = process.env[`JM_${role}_EMAIL`], password = process.env[`JM_${role}_PASSWORD`];
  if (!email || !password) throw new Error(`JM_${role}_EMAIL/PASSWORD belum di-set.`);
  return { email, password };
}

/** API caller with the role's own token (for setup and server-side checks only). */
export async function apiAs(role: RoleKey) {
  const { email, password } = credentials(role);
  const client = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error || !data.session) throw new Error(`Login ${role} gagal: ${error?.message ?? 'tanpa sesi'}`);
  const token = data.session.access_token;
  return async <T = unknown>(path: string, init: RequestInit = {}): Promise<{ status: number; body: T }> => {
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${token}`);
    if (init.body && !(init.body instanceof FormData)) headers.set('Content-Type', 'application/json');
    const response = await fetch(API + path, { ...init, headers });
    return { status: response.status, body: await response.json().catch(() => null) as T };
  };
}

let browser: Browser | undefined;
let windowNo = 0;

/** A logged-in window for one role, placed side by side so every role can be watched. */
export async function openAs(role: RoleKey): Promise<Page> {
  browser ??= await chromium.launch({ headless: HEADLESS, slowMo: SLOW, args: ['--window-size=960,1000'] });
  const x = (windowNo++ % 2) * 960;
  const context = await browser.newContext({ viewport: { width: 940, height: 900 } });
  const page = await context.newPage();
  if (!HEADLESS) {
    const session = await context.newCDPSession(page);
    const { windowId } = await session.send('Browser.getWindowForTarget');
    await session.send('Browser.setWindowBounds', { windowId, bounds: { left: x, top: 0, width: 960, height: 1000 } }).catch(() => {});
  }
  const { email, password } = credentials(role);
  await page.goto(APP + '/', { waitUntil: 'domcontentloaded' });
  await page.locator('#jm-username').fill(email);
  await page.locator('#jm-password').fill(password);
  await page.locator('#jm-password').press('Enter');
  await page.locator('#jm-username').waitFor({ state: 'detached', timeout: 30000 });
  const chooser = page.getByRole('button', { name: ROLE_NAME[role], exact: true });
  if (await chooser.isVisible().catch(() => false)) await chooser.click();
  await page.locator('nav').first().waitFor({ timeout: 30000 });
  return page;
}

/** The contract number shown on the package card (unique per test package). */
export async function nomorKontrak(paketId: string) { return (await paketInfo(paketId)).kode; }
export async function paketInfo(paketId: string) {
  const { status, body } = await (await apiAs('PROVIDER'))<{ data?: { nomor_kontrak?: string; nama_paket?: string } }>(`/paket/${paketId}`);
  if (status !== 200 || !body.data?.nomor_kontrak || !body.data.nama_paket) throw new Error(`Paket ${paketId} tidak terbaca (${status}).`);
  return { kode: body.data.nomor_kontrak, nama: body.data.nama_paket };
}

/**
 * Wait until Notifikasi › Tugas lists a task for the package (by contract number or name) and return that task's text.
 * Notifikasi reads every package in turn (~2 s each), so this can take a while.
 */
export async function tugas(page: Page, paketText: string, match: RegExp = /./, timeout = 180000) {
  await page.goto(APP + '/notifications?tab=Tugas', { waitUntil: 'domcontentloaded' });
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    for (const card of await page.locator('main article').all()) {
      const text = (await card.innerText()).replace(/\s+/g, ' ');
      if (text.includes(paketText) && match.test(text)) return text;
    }
    await page.waitForTimeout(2000);
  }
  throw new Error(`tidak ada tugas untuk ${paketText} dalam ${timeout / 1000} detik`);
}

/** Open a package from Paket Saya by any text on its card (e.g. its contract number). */
export async function bukaPaket(page: Page, text: string) {
  await page.goto(APP + '/packages', { waitUntil: 'domcontentloaded' });
  const card = page.locator('article').filter({ hasText: text }).first();
  await card.waitFor({ timeout: 30000 });
  await card.getByRole('button', { name: 'Buka paket' }).click();
  await page.waitForLoadState('networkidle').catch(() => {});
}

/** The test package: paket 29 (UJI ALUR 1-6 · IRI) unless JM_UJI_PAKET_ID says otherwise. Koreksi: paket 30; two surveys: paket 31. */
export const PAKET_UJI = process.env.JM_UJI_PAKET_ID ?? '29'; // paket 29 UJI ALUR 1-6 · IRI (2026-12-06)

/** Open a stage tab of the package and wait for its server data. */
export async function bukaTahap(page: Page, kode: string, tahap: string) {
  await bukaPaket(page, kode);
  await page.getByRole('button', { name: tahap }).click();
  await page.waitForLoadState('networkidle');
}

export const PDF_UJI = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');

/** Every alert currently shown, joined (for failure details). */
export const alerts = async (page: Page) => (await page.getByRole('alert').allInnerTexts()).join(' / ');

export async function closeAll() { await browser?.close(); browser = undefined; }

// ---- reporting -------------------------------------------------------------------------------------------------
type Row = { ok: boolean; name: string; detail?: string };
const rows: Row[] = [];
export function lulus(name: string, detail?: string) { rows.push({ ok: true, name, detail }); console.log(`  ✔ ${name}${detail ? ` — ${detail}` : ''}`); }
export function gagal(name: string, detail: string) { rows.push({ ok: false, name, detail }); console.log(`  ✘ ${name} — ${detail}`); }
export async function cek(name: string, run: () => Promise<string | void>) {
  try { const detail = await run(); lulus(name, detail || undefined); }
  catch (error) { gagal(name, error instanceof Error ? error.message.split('\n')[0] : String(error)); }
}
export function ringkasan() {
  const bad = rows.filter(r => !r.ok);
  console.log(`\nHasil: ${rows.length - bad.length}/${rows.length} lulus`);
  for (const r of bad) console.log(`  ✘ ${r.name} — ${r.detail}`);
  process.exitCode = bad.length ? 1 : 0;
}

/** The text of the first visible alert or status after an action (R28 shows errors and saves this way). */
export async function pesan(page: Page, timeout = 8000) {
  const box = page.locator('[role="alert"], [role="status"]').filter({ hasText: /\S/ }).last();
  await box.waitFor({ timeout });
  return (await box.innerText()).trim();
}

export const pause = (page: Page, ms = 600) => page.waitForTimeout(ms);
