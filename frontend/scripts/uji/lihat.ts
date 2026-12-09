/**
 * Look at one screen as one role: prints the accessibility snapshot of <main> (headings, buttons, fields).
 * Run: JM_HEADLESS=1 node --import tsx scripts/uji/lihat.ts PIC /packages [paket text] [button to click]...
 */
import { APP, bukaPaket, closeAll, openAs, type RoleKey } from './lib';

const [role = 'PROVIDER', path = '/', paket, ...clicks] = process.argv.slice(2);
const page = await openAs(role as RoleKey);
try {
  await page.goto(APP + path, { waitUntil: 'domcontentloaded' });
  await page.locator('main').waitFor();
  if (paket) await bukaPaket(page, paket);
  for (const name of clicks) {
    await page.getByRole('button', { name, exact: true }).first().click();
    await page.waitForLoadState('networkidle');
  }
  await page.waitForTimeout(1500);
  console.log(await page.locator('main').ariaSnapshot());
} finally { await closeAll(); }
