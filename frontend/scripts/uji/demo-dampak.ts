/**
 * Demo · impact of Paket A (default) or B (JM_DEMO=B) on the shared menus, for Penyedia, PIC Balai and Direktorat:
 * Dashboard, Notifikasi, Tindakan Perbaikan, Dokumen Mutu, Pelaporan, Analisis & Kepatuhan. Reads only (clicks menus).
 * For each menu: is the package shown, its status words, alerts; plus a screenshot.
 * Run: node --import tsx scripts/uji/demo-dampak.ts
 */
import { alerts, cek, closeAll, openAs, ringkasan, type RoleKey } from './lib';
import { demoKey, PAKET } from './demo-skenario';
import { shot } from './demo-lib';

const k = demoKey(), P = PAKET[k];
const MENU: [string, string][] = [['Dashboard', '/'], ['Notifikasi', '/notifications'], ['Tindakan Perbaikan', '/actions'],
  ['Dokumen Mutu', '/documents'], ['Pelaporan', '/reports'], ['Analisis & Kepatuhan', '/compliance']];
console.log(`\nDemo dampak menu · Paket ${k} (${P.kode})`);
let no = 120;
for (const [role, nama] of [['PROVIDER', 'penyedia'], ['PIC', 'balai'], ['DIREKTORAT', 'direktorat']] as [RoleKey, string][]) {
  const page = await openAs(role);
  for (const [menu] of MENU) {
    await cek(`${nama} · ${menu}`, async () => {
      // The dashboard menu is named per role (Dashboard Pengawasan, Dashboard Penyedia, ...).
      const link = page.locator('nav').getByText(menu === 'Dashboard' ? /^Dashboard/ : menu, { exact: menu !== 'Dashboard' }).first();
      if (!(await link.count())) return 'menu tidak tersedia untuk peran ini';
      await link.click();
      await page.waitForLoadState('networkidle').catch(() => {});
      await page.waitForTimeout(2000);
      const text = (await page.locator('main').last().innerText()).replace(/\s+/g, ' ');
      const err = await alerts(page);
      await shot(page, String(no++), `dampak-${nama}-${menu.toLowerCase().replace(/[^a-z]+/g, '-')}`);
      if (/gagal|tidak dapat dimuat/i.test(err)) throw new Error(err);
      const tampil = text.includes(P.kode) || text.includes(P.nama.split(' · ')[0]);
      const ctx = text.match(new RegExp(`(${P.kode}|${P.nama.split(' · ')[0].replace(/[()]/g, '.')}).{0,140}`))?.[0] ?? '';
      return `${tampil ? 'paket tampil' : 'paket tidak disebut'}${ctx ? ` · ${ctx}` : ''}`;
    });
  }
}
ringkasan();
await closeAll();
