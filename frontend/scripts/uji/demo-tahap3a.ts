/**
 * Demo Tahap 3A · Survei harian (Jembatan, Pemeriksaan Rutin). Penyedia records the HARIAN records through the 3-step
 * form. JM_HARIAN=1,2 limits which records (1-based). JM_DEMO=B for Paket B.
 */
import { readFileSync } from 'node:fs';
import { alerts, bukaTahap, cek, closeAll, openAs, ringkasan } from './lib';
import { demoKey, HARIAN, PAKET } from './demo-skenario';
import { berkas, shot } from './demo-lib';

const k = demoKey(), P = PAKET[k], TAHAP = 'Tahap 3A · Survei harian';
const pilih = (process.env.JM_HARIAN ?? '1,2,3,4,5,6').split(',').map(Number);
const p = await openAs('PROVIDER');
console.log(`\nDemo Tahap 3A · Paket ${k}`);
/** Fill by data-testid, whether the id sits on the input itself or on its wrapper. */
async function isi(id: string, value: string) {
  const el = p.getByTestId(id);
  if (!(await el.count())) { console.log(`    (testid ${id} tidak ada)`); return; }
  const tag = await el.first().evaluate(e => e.tagName);
  const target = ['INPUT', 'TEXTAREA', 'SELECT'].includes(tag as string) ? el : el.locator('input, textarea, select').first();
  if ((await target.evaluate(e => e.tagName)) === 'SELECT') await target.selectOption(value); else await target.fill(value);
}
const dump = async () => (await p.evaluate(readFileSync(new URL('./_probe-dom.js', import.meta.url), 'utf8')) as string[]).filter(r => !/^button (Tahap|Notifikasi)|""$|Filter/.test(r)).join('\n');

for (const no of pilih) {
  const r = HARIAN(k)[no - 1];
  await bukaTahap(p, P.kode, TAHAP);
  if (await p.getByText(r.teknis.assetId).count()) { console.log(`  (rekaman ${no} ${r.teknis.assetId} sudah ada)`); continue; }
  await cek(`Penyedia mencatat rekaman ${no} · ${r.tanggal} · ${r.teknis.assetId}`, async () => {
    await p.getByRole('button', { name: 'Catat kegiatan' }).click();
    await isi('input-daily-date', r.tanggal);
    await isi('input-daily-time', r.waktu);
    await isi('input-daily-length', r.panjangKm);
    await isi('input-daily-lane', r.jalur);
    await isi('input-daily-operator', r.operator);
    await isi('input-daily-driver', r.pengemudi);
    await isi('input-daily-poi', r.poi);
    const selects = p.locator('main select:visible');
    for (let i = 0; i < await selects.count(); i++) {
      const s = selects.nth(i), opts = await s.locator('option').allInnerTexts();
      for (const want of [r.alat, r.cuaca, r.arah]) if (opts.includes(want)) await s.selectOption({ label: want });
    }
    if (no === 1) await shot(p, '31', 'penyedia-tahap3a-langkah1');
    await p.getByRole('button', { name: 'Lanjut ke data survei' }).click();
    await isi('input-daily-technical-inspection', r.teknis.inspection);
    for (const [key, value] of Object.entries(r.teknis)) {
      if (key === 'inspection') continue;
      const f = p.getByTestId(`input-daily-technical-${key}`);
      if (!(await f.count())) { console.log(`    (field ${key} tidak ada)`); continue; }
      await isi(`input-daily-technical-${key}`, value);
    }
    await isi('input-daily-raw', r.ringkasan);
    await isi('input-daily-disturbances', r.pengganggu);
    await isi('input-daily-events', r.kejadian);
    if (no === 1) await shot(p, '32', 'penyedia-tahap3a-langkah2');
    await p.getByRole('button', { name: 'Lanjut ke pemeriksaan' }).click();
    await p.waitForTimeout(600);
    for (const box of await p.locator('main input[type=checkbox]:visible').all()) if (await box.isEnabled() && !(await box.isChecked())) await box.check();
    const file = p.locator('main input[type=file]').first();
    if (await file.count()) await file.setInputFiles(berkas('04-TAHAP-3A-SURVEI-HARIAN', `${k}-T3A-${no}-${r.teknis.assetId.split(' ')[0]}-foto-formulir.pdf`,
      `Formulir pemeriksaan rutin & foto ${r.teknis.assetId}`, [`Paket: ${P.kode}`, `Tanggal: ${r.tanggal}`, `Koordinat: ${r.teknis.latitude}, ${r.teknis.longitude}`, `Formulir A.3: ${r.teknis.routineForm}`, r.ringkasan]));
    await p.waitForTimeout(1500);
    if (no === 1) await shot(p, '33', 'penyedia-tahap3a-langkah3');
    const save = p.getByRole('button', { name: 'Simpan kegiatan' });
    const label = (await save.innerText()).trim();
    if (!(await save.isEnabled())) throw new Error(`"${label}" nonaktif\n${await dump()}\n${(await p.locator('main').innerText()).match(/[^\n]*(wajib|belum|harus)[^\n]*/gi)?.slice(0, 8).join(' | ')}`);
    await save.click();
    await p.waitForTimeout(2500);
    const err = await alerts(p);
    if (err) throw new Error(err);
    await bukaTahap(p, P.kode, TAHAP);
    await p.getByText(r.teknis.assetId).first().waitFor({ timeout: 15000 });
    return `tersimpan ("${label}")`;
  });
}
await bukaTahap(p, P.kode, TAHAP);
await shot(p, '34', 'penyedia-tahap3a-riwayat');
ringkasan();
await closeAll();
