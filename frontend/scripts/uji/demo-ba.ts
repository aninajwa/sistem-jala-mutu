/**
 * Demo data for Dokumen Mutu: prepares R28 BA documents for a finished test package through the UI
 * (Dokumen Mutu › Siapkan BA → BA editor), the same way a user would.
 *   JM_BA_PAKET   package name in the picker (default "UJI ALUR LENGKAP")
 *   JM_BA_ROLE    PROVIDER | PIC | DIREKTORAT (default PROVIDER)
 *   JM_BA_LIST    comma list of kind:level:step[:period[:scopeIndex]] where step = draft | submit | approve
 *                 e.g. "kalibrasi:1:approve,internal:1:submit:1"
 * Empty mandatory fields get plausible demo values; fields R28 fills from server data stay as they are.
 *   node --import tsx scripts/uji/demo-ba.ts
 */
import type { Page } from 'playwright';
import { APP, openAs, closeAll, cek, ringkasan, type RoleKey } from './lib';

const PAKET = process.env.JM_BA_PAKET ?? 'UJI ALUR LENGKAP';
const ROLE = (process.env.JM_BA_ROLE ?? 'PROVIDER') as RoleKey;
const LIST = (process.env.JM_BA_LIST ?? 'kalibrasi:1:draft').split(',').map(s => s.trim()).filter(Boolean);

/** A plausible demo value for a free-text field, chosen from its label. */
function nilai(label: string) {
  const l = label.toLowerCase();
  if (/tahun/.test(l)) return '2026';
  if (/\bnip\b/.test(l)) return '198203152008011004';
  if (/nama|ketua|pelaksana|penanggung|petugas|inspektor|operator|surveyor|pemeriksa|auditor/.test(l)) return 'Ir. Budi Santoso';
  if (/jabatan/.test(l)) return 'Ketua Tim Survei';
  if (/instansi|perusahaan|penyedia/.test(l)) return 'PT Jala Survei Nusantara';
  if (/nomor|no\.|kode/.test(l)) return 'BA/033/XII/2026';
  if (/lokasi|ruas|tempat|jalan/.test(l)) return 'Ruas Jembatan Citarum, Kab. Bandung';
  if (/alat|peralatan|merk|tipe|seri/.test(l)) return 'Total Station Topcon GM-52 (SN 7G1234)';
  if (/suhu|temperatur/.test(l)) return '28 °C';
  if (/kelembab/.test(l)) return '70 %';
  if (/waktu|jam|pukul/.test(l)) return '09.00 WIB';
  if (/jumlah|panjang|lebar|nilai|volume|km|sta|persen|%/.test(l)) return '12';
  if (/hari/.test(l)) return 'Senin';
  if (/tanggal|periode/.test(l)) return '20 November 2026';
  return 'Sesuai ketentuan dan data lapangan';
}

/** Fill every visible empty mandatory field, section by section, until the progress line is complete. */
async function isiSemua(page: Page) {
  const only = page.getByLabel('Wajib dan belum diisi');
  if (await only.count() && !(await only.isChecked())) await only.check();
  const progress = page.locator('.dm-field-progress [role=status]');
  const year = page.getByLabel('Tahun pelaksanaan BA');
  if (await year.count() && !(await year.inputValue())) await year.fill('2026');
  for (let pass = 0; pass < 6; pass++) {
    const sections = await page.getByLabel('Bagian formulir').locator('option').evaluateAll(o => o.map(x => (x as HTMLOptionElement).value).filter(Boolean));
    for (const section of sections) {
      const sel = page.getByLabel('Bagian formulir');
      if (!(await sel.locator(`option[value="${section.replace(/"/g, '\\"')}"]`).count())) continue;
      await sel.selectOption(section);
      // Read every row once in the page (rows vanish from the "belum diisi" view as soon as they are filled).
      const todo = await page.locator('.ba-form-section .ba-field-row').evaluateAll(rows => rows.map(row => {
        const label = row.querySelector('label')?.textContent?.trim() ?? '';
        const input = row.querySelector('select, input[type=date], textarea') as HTMLSelectElement | HTMLInputElement | HTMLTextAreaElement | null;
        if (!input || !label.includes('· wajib') || input.value.trim()) return null;
        const options = input instanceof HTMLSelectElement ? [...input.options].map(o => o.text).filter(o => o !== 'Belum diisi') : [];
        return { id: input.id, label, tag: input.tagName, type: (input as HTMLInputElement).type, options };
      }).filter(Boolean)) as { id: string; label: string; tag: string; type: string; options: string[] }[];
      for (const f of todo) {
        const el = page.locator(`[id="${f.id}"]`);
        if (!(await el.count())) continue;
        if (f.tag === 'SELECT') {
          const pick = f.options.find(o => /^(Sesuai|Ya|Valid|Terverifikasi|Memenuhi|Lulus|Baik|Selesai|DITERIMA|Diterima|Ada)/.test(o)) ?? f.options[0];
          if (pick) await el.selectOption({ label: pick });
        } else if (f.type === 'date') await el.fill('2026-11-20');
        else await el.fill(nilai(f.label));
      }
    }
    const status = (await progress.innerText({ timeout: 3000 }).catch(() => '')).trim();
    const m = /(\d+) dari (\d+)/.exec(status);
    if (m && m[1] === m[2]) return status;
  }
  return (await progress.innerText({ timeout: 3000 }).catch(() => '')).trim();
}

async function bukaBa(page: Page, kind: string, level: string, period?: string, scopeIndex?: string) {
  // Direktorat prepares Audit 3 from "Audit & Dokumen Pusat"; the other roles from "Siapkan BA".
  const tab = ROLE === 'DIREKTORAT' ? 'Audit & Dokumen Pusat' : 'Siapkan BA';
  await page.goto(APP + '/documents?tab=' + encodeURIComponent(tab), { waitUntil: 'domcontentloaded' });
  if (ROLE === 'DIREKTORAT') await page.locator('summary', { hasText: 'Siapkan BA Audit 3' }).click({ timeout: 30000 });
  await page.getByLabel('Paket BA').waitFor({ timeout: 30000 });
  await page.getByLabel('Paket BA').selectOption({ label: PAKET });
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(1500);
  await page.getByLabel('Jenis dokumen BA').selectOption(`${kind}:${level}`);
  if (period && await page.getByLabel('Periode pilihan BA').count()) await page.getByLabel('Periode pilihan BA').selectOption(period);
  if (scopeIndex && await page.getByLabel('Cakupan BA').count()) await page.getByLabel('Cakupan BA').selectOption({ index: Number(scopeIndex) });
  const ringkas = (await page.locator('.document-picker').innerText()).replace(/\s+/g, ' ');
  await page.getByRole('button', { name: /Mulai siapkan BA|Buka \/ lengkapi BA/ }).click();
  await page.getByRole('button', { name: 'Pratinjau DOCX' }).waitFor({ timeout: 30000 });
  await page.waitForTimeout(1500);
  return ringkas;
}

async function tombol(page: Page, name: string) {
  const b = page.getByRole('button', { name, exact: true });
  if (!(await b.count())) return `tombol "${name}" tidak ada`;
  if (await b.isDisabled()) return `"${name}" terkunci: ${await b.getAttribute('title')}`;
  await b.click();
  await page.waitForTimeout(2500);
  const note = await page.locator('.wf-callout[role=status]').allInnerTexts().catch(() => []);
  return note.join(' / ') || 'ok';
}

const page = await openAs(ROLE);
for (const item of LIST) {
  const [kind, level, step, period, scopeIndex] = item.split(':');
  await cek(`${ROLE} ${item}`, async () => {
    const ringkas = await bukaBa(page, kind, level, period, scopeIndex);
    const status = /Belum dibuat|Draft|Menunggu pemeriksaan|Pemeriksaan selesai|Perlu revisi/.exec(ringkas)?.[0] ?? '?';
    const out: string[] = [`awal ${status}`];
    if (step === 'review') {
      out.push(await tombol(page, 'Selesaikan pemeriksaan BA'));
      return out.join(' · ');
    }
    if (status === 'Belum dibuat' || status === 'Draft' || status === 'Perlu revisi') {
      out.push(await isiSemua(page));
      out.push('simpan ' + await tombol(page, 'Simpan versi draft'));
      if (step === 'submit' || step === 'approve') out.push('ajukan ' + await tombol(page, 'Ajukan pemeriksaan BA'));
    }
    if (step === 'approve') out.push('periksa ' + await tombol(page, 'Selesaikan pemeriksaan BA'));
    const text = out.join(' · ');
    if (/terkunci|tidak ada/.test(text)) throw new Error(text);
    return text;
  });
}
await closeAll();
ringkasan();
