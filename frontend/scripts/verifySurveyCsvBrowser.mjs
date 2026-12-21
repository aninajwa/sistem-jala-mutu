import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const harness = `<!doctype html><html lang="id"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div>
<script type="module" src="/__survey-csv-entry.js"></script></html>`;
const entry = `
import React from 'react';
import {createRoot} from 'react-dom/client';
import {SurveyCsvPanel} from '/src/workflow/intake/SurveyCsvPanel.tsx';
import {PackageLocationExplorer} from '/src/pages/PackageLocationExplorer.tsx';
import '/src/workflow/workflow.css';
const scope = {packageId: 32, balaiId: 3, locations: [
  {lokasi_id: 81, paket_id: 32, ruas_id: 9, jenis_survei_id: 4, semester: 1, nama_ruas: 'Ruas uji A', nama_survei: 'IRI', nomor_ruas: 'R-1', kode_survei: 'IRI', jembatan_id: null, lereng_id: null},
  {lokasi_id: 82, paket_id: 32, ruas_id: 10, jenis_survei_id: 8, semester: 2, nama_ruas: 'Ruas uji B', nama_survei: 'Jembatan'},
]};
createRoot(document.getElementById('root')).render(React.createElement(React.Fragment, null,
  React.createElement(SurveyCsvPanel, {scope}),
  React.createElement(PackageLocationExplorer, {packageId: '32', stage: 'Tahap 3A', openPackage: () => {
    document.body.dataset.openedPackage = '32';
  }}),
));
`;

const cacheDir=mkdtempSync(join(tmpdir(),'jala-survey-csv-vite-'));
const server = await createServer({
  cacheDir,
  server: { host: '127.0.0.1', port: Number(process.env.TEST_PORT || 5198), strictPort: true },
  optimizeDeps: { include: ['react', 'react-dom/client'] },
  plugins: [{ name: 'csv-qa-fixture',
    resolveId(id) { if (id === '/__survey-csv-entry.js') return id; },
    load(id) { if (id === '/__survey-csv-entry.js') return entry; },
    configureServer(vite) {
    vite.middlewares.use(async (request, response, next) => {
      if (request.url !== '/__survey-csv') return next();
      try {
        const html = await vite.transformIndexHtml('/__survey-csv', harness);
        response.setHeader('Content-Type', 'text/html');
        response.end(html);
      } catch (error) { next(error); }
    });
  } }],
});
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    ...(process.env.CHROMIUM_EXECUTABLE ? { executablePath: process.env.CHROMIUM_EXECUTABLE } : {}),
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  for (const width of [1440, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 844 } });
    try {
      await context.route(/\/src\/auth\/client\.ts(?:\?|$)/, route => route.fulfill({
        contentType: 'application/javascript',
        body: `export class ApiError extends Error {}
        export class MutationOutcomeUnknown extends Error {}
        export const supabase = null;
        const iri = {
          lokasi_id: 81, paket_id: 32, ruas_id: 9, jenis_survei_id: 4, semester: 1,
          nama_ruas: 'Ruas uji A', nama_survei: 'IRI', nomor_ruas: 'R-1', kode_survei: 'IRI',
          jembatan_id: null, lereng_id: null, selectable: true,
        };
        const bridge = {...iri, lokasi_id: 82, ruas_id: 10, jenis_survei_id: 8, semester: 2,
          nama_ruas: 'Ruas uji B', nama_survei: 'Jembatan', nomor_ruas: 'R-2', kode_survei: 'JEMBATAN', jembatan_id: 446};
        export async function apiRequest(path) {
          if (path === '/paket/32/tahap3a-r28') return {data:[{
            sesi_id: 80, jenis_kode:'IRI', ruas_id:9,
            data:{locationId:81,objectId:5,technicalData:{latitude:'-7.08',longitude:'112.07'}},
          }, {
            sesi_id: 90, jenis_kode:'IRI', ruas_id:9,
            data:{locationId:81,objectId:900,technicalData:{latitude:'-7.08',longitude:'112.07'}},
          }]};
          if (path === '/paket/32/lokasi-pekerjaan') return {data: [iri, bridge]};
          if (path !== '/paket/32/objek-pekerjaan') throw new Error('Path fixture di luar cakupan');
          return { enabled: true, data: { paket_id: 32, scope_version: 1, locations: [iri, bridge],
            objects: [{ objek_id: 5, lokasi_id: 81, versi: 1, linked: false, aktif: true,
            referensi_objek: 'Segmen uji', referensi_sumber: 'Fixture', varian: 'Kelas 1' }] } };
        }`,
      }));
      const page = await context.newPage();
      page.setDefaultTimeout(15_000);
      const writes = [];
      page.on('request', request => {
        if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method())) writes.push(request.url());
      });
      await page.goto(new URL('__survey-csv', server.resolvedUrls.local[0]).href);
      await page.getByText('Periksa cakupan dari CSV', { exact: true }).click();
      await page.getByText('Lihat ID ruas dan jenis survei yang ditugaskan').click();
      await page.locator('[aria-label="Identitas lokasi yang ditugaskan"]').getByRole('cell', { name: 'Jembatan', exact: true }).waitFor();
      await page.getByLabel('Berkas CSV UTF-8').setInputFiles({
        name: 'cakupan.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from('paket_id;balai_id;ruas_id;Survei Saya;semester\n32;3;9;4;1\n32;3;10;8;2\n32;3;10;8;2\n91;9;10;8;2'),
      });
      await page.getByText('cakupan.csv · 4 baris').waitFor();
      const run = page.getByRole('button', { name: 'Periksa CSV' });
      assert.equal(await run.isDisabled(), true);
      await page.getByLabel('ID jenis survei', { exact: true }).selectOption('3');
      await run.click();
      await page.getByRole('status').filter({ hasText: '2 baris perlu diperiksa' }).waitFor();
      const downloadEvent = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Unduh daftar masalah' }).click();
      const download = await downloadEvent;
      const text = await readFile(await download.path(), 'utf8');
      assert.match(text, /Isi baris sama dengan baris 3/);
      assert.match(text, /ID Balai tidak cocok/);
      assert.doesNotMatch(text, /91/);
      await page.getByText('Riwayat pemeriksaan selama halaman terbuka').click();
      await page.getByText(/4 baris · 2 perlu diperiksa/).waitFor();
      await page.getByLabel('Jenis survei lokasi').selectOption('4');
      assert.equal(await page.getByRole('button', { name: 'Lihat rincian lokasi 82' }).count(), 0);
      await page.getByRole('button', { name: 'Buka peta titik survei' }).click();
      await page.getByRole('region',{name:'Peta titik survei'}).waitFor();
      assert.equal(await page.locator('.leaflet-marker-icon').count(), 1);
      await page.getByLabel('Pilih titik pengukuran').selectOption('80');
      await page.getByText(/Sesi 80 · -7.08, 112.07/).waitFor();
      await page.getByRole('button',{name:'Tampilkan semua titik'}).click();
      await page.getByRole('heading', {name: 'R-1 Ruas uji A · IRI'}).waitFor();
      await page.getByRole('cell', {name:'Segmen uji'}).waitFor();
      await page.getByRole('button', {name:'Buka paket sumber'}).click();
      assert.equal(await page.locator('body').getAttribute('data-opened-package'), '32');
      await page.getByLabel('Ruas lokasi').selectOption('10');
      await page.getByText('Tidak ada lokasi yang cocok dengan filter.').waitFor();
      assert.equal(await page.locator('.leaflet-marker-icon').count(), 0);
      console.log(`PASS ${width}px: marker Leaflet, cakupan penugasan, detail dan penyaringan peta`);
      const bodyWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      assert.ok(bodyWidth <= width + 2, `Horizontal page overflow at ${width}px (${bodyWidth})`);
      await page.reload();
      await page.getByText('Periksa cakupan dari CSV', { exact: true }).click();
      assert.equal(await page.getByText('Riwayat pemeriksaan selama halaman terbuka').count(), 0);
      await page.getByLabel('Berkas CSV UTF-8').setInputFiles({
        name: 'gapman.csv', mimeType: 'text/csv',
        buffer: Buffer.from('Device: GAPMAN\nDistance (m),Elevation (mm),IRI (mm/m),Latitude,Longitude\n1,0,3,-6,106'),
      });
      await page.getByRole('heading', {name: 'Hasil pengukuran IRI dari alat GAPMAN'}).waitFor();
      const confirm = page.getByRole('button', {name: 'Konfirmasi pemeriksaan lokal'});
      assert.equal(await confirm.isDisabled(), true);
      await page.getByLabel('Ruas dan lokasi IRI').selectOption('81');
      await page.getByLabel('Objek pengukuran').selectOption('5');
      await confirm.click();
      await page.getByText(/dikonfirmasi untuk Segmen uji/).waitFor();
      if (process.env.GAPMAN_QA_CSV) {
        const files = process.env.GAPMAN_QA_CSV.split('|');
        for (const [i,file] of files.entries()) {
          const [records, issues] = [[53,2],[42,3],[133,13]][i];
          await page.getByLabel('Berkas CSV UTF-8').setInputFiles(file);
          await page.getByText(`${records} pengukuran · ${issues} baris perlu diperiksa.`, { exact: false }).waitFor();
          assert.equal(await confirm.isDisabled(), true);
          const event = page.waitForEvent('download');
          await page.getByRole('button', {name: 'Unduh daftar masalah'}).click();
          const report = await readFile(await (await event).path(), 'utf8');
          assert.equal(report.trim().split(/\r?\n/).length, issues + 1);
          assert.match(report, i < 2 ? /Lintang atau bujur/ : /kolom tanpa judul/);
          console.log(`PASS ${width}px data GAPMAN lapangan: ${records} pengukuran, ${issues} masalah tampil dan terunduh`);
        }
      }
      assert.deepEqual(writes, []);
      console.log(`PASS ${width}px fixture multisurvei: pemetaan, validasi, duplikat, unduhan, refresh, tanpa HTTP tulis`);
    } finally { await context.close(); }
  }
} finally {
  await browser?.close();
  await server.close();
  rmSync(cacheDir,{recursive:true,force:true});
}
