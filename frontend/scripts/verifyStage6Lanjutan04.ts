import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { createDemoWorkflow } from '../src/workflow/demoScenario';
import { PACKAGE_STORE_KEY } from '../src/workflow/packageStore';
import type { SurveyType, WorkflowRole } from '../src/workflow/model';

process.env.VITE_ENABLE_ROLE_TESTING = 'true';
const origin = 'http://127.0.0.1:5174';
const route = '/reports:Penerimaan & termin';
const server = await createServer({ server: { host: '127.0.0.1', port: 5174, strictPort: true } });
await server.listen();
try {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_EXECUTABLE,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  try {
    const sample = createDemoWorkflow('complete');
    sample.project.id = 'PAKET-DEMO-001';
    sample.project.surveyTypes = ['IRI'];
    const road = sample.project.routes[0];
    const source = sample.dailyRecords[0];
    assert.ok(source && road, 'Skenario uji perlu rekaman dan ruas');
    sample.dailyRecords = [
      { ...source, surveyType: 'IRI', road, id: 'qa-iri-a', date: '2026-05-01', objectId: 17, locationId: 21, state: 'Tercatat' },
      { ...source, surveyType: 'IRI', road, id: 'qa-iri-b', date: '2026-04-20', objectId: 18, locationId: 21, state: 'Tercatat' },
      { ...source, surveyType: 'IRI', road, id: 'qa-iri-held', date: '2026-05-03', state: 'Ditahan' },
    ];
    const context = await browser.newContext({ acceptDownloads: true });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    const go = async (role: WorkflowRole, draftOnly = false) => {
      const state = { ...sample, role, ...(draftOnly ? { serverAcceptance: { version: 0, fields: [] } } : {}) };
      await page.goto(origin + '/');
      await page.evaluate(({ state, key }) => {
        localStorage.setItem(key, JSON.stringify({ activePackageId: state.project.id, activeRole: state.role, packages: { [state.project.id]: state } }));
        localStorage.setItem('jala-mutu-demo-session-v1', 'active');
      }, { state, key: PACKAGE_STORE_KEY });
      await page.goto(origin + '/reports?testRoles=1&submodule=' + encodeURIComponent(route));
    };

    await go('PIC Balai / Pengguna Jasa', true);
    await page.getByTestId('stage6-tab-criteria').click();
    assert.equal(await page.locator('[data-testid^="term-outputs-"]').count(), 4);
    assert.equal(await page.locator('[data-testid^="term-outputs-"][open]').count(), 0);
    await page.getByTestId('term-outputs-T1').locator(':scope > summary').click();
    const row = page.getByTestId('term-outputs-T1').locator('.stage6-criteria-row').first();
    await row.getByText('Draf pemeriksaan Balai', { exact: true }).click();
    assert.ok(await row.getByRole('button', { name: 'Unduh draf pemeriksaan' }).isDisabled());
    await row.getByLabel('Usulan hasil pemeriksaan').selectOption('Perlu perbaikan');
    await row.getByLabel('Referensi bukti yang diperiksa').fill('QA-LAP-1');
    await row.getByLabel('Catatan pemeriksaan').fill('Lampirkan halaman pengesahan.');
    const termDownload = page.waitForEvent('download');
    await row.getByRole('button', { name: 'Unduh draf pemeriksaan' }).click();
    const termText = await readFile((await (await termDownload).path())!, 'utf8');
    assert.match(termText, /belum dicatat pada server/);
    assert.match(termText, /QA-LAP-1/);
    assert.match(termText, /Perlu perbaikan/);

    await page.getByTestId('stage6-tab-documents').click();
    await page.getByText('Siapkan draf cakupan', { exact: true }).click();
    const panel = page.locator('section.wf-panel').filter({ hasText: 'Bukti cakupan penerimaan' });
    await panel.getByLabel(/^Cakupan/).selectOption('final');
    await panel.getByLabel('Filter ruas').selectOption(road);
    await panel.getByLabel('Filter ID objek').selectOption('17');
    await panel.getByLabel('Tanggal survei mulai').fill('2026-05-01');
    assert.equal(await panel.getByText(/qa-iri-b/).count(), 0);
    assert.equal(await panel.getByText(/qa-iri-held/).count(), 0);
    await panel.getByLabel(/qa-iri-a/).check();
    await panel.getByLabel('Referensi bukti penerimaan').fill('QA-BA-1');
    await panel.getByLabel('Catatan cakupan dan hasil pemeriksaan').fill('Cakupan yang ditinjau.');
    const volume = panel.getByLabel('Volume yang diusulkan');
    await volume.fill('0');
    assert.ok(await panel.getByRole('button', { name: 'Unduh draf cakupan' }).isDisabled());
    await volume.fill('12,5');
    const scopeDownload = page.waitForEvent('download');
    await panel.getByRole('button', { name: 'Unduh draf cakupan' }).click();
    const scopeText = await readFile((await (await scopeDownload).path())!, 'utf8');
    assert.match(scopeText, /Penerimaan akhir/);
    assert.match(scopeText, /12,5 lajur-km/);
    assert.match(scopeText, /Objek #17/);
    assert.doesNotMatch(scopeText, /qa-iri-b|qa-iri-held/);

    await go('Penyedia Jasa / Ketua Tim');
    await page.getByTestId('stage6-tab-terms').click();
    assert.equal(await page.getByText('Draf pemeriksaan Balai', { exact: true }).count(), 0);
    assert.ok(await page.getByTestId('input-term-progress-T1').isEditable());
    for (const role of ['Direktorat / Pusat', 'Admin'] as const) {
      await go(role);
      await page.getByText(role === 'Admin' ? 'Ringkasan Administrasi' : 'Ringkasan Pengawasan', { exact: true }).waitFor();
      assert.equal(await page.getByText('Draf pemeriksaan Balai', { exact: true }).count(), 0);
      assert.equal(await page.getByTestId('input-term-progress-T1').count(), 0);
    }
    // Mobile, an eight-survey package and negative authorization through the real workspaces.
    await page.setViewportSize({ width: 390, height: 844 });
    const all: SurveyType[] = ['IRI','PCI','Lendutan','RNI','Jembatan','Lereng','Drainase','Lalu Lintas'];
    sample.project.surveyTypes = all;
    sample.dailyRecords = [];
    sample.submission.validationStatus = 'Draft';
    sample.submission.validationMessage = '';
    sample.submission.topologyErrors = undefined;
    sample.audits = sample.audits.map(audit => ({...audit,status:'Belum Dimulai' as const}));
    await go('Penyedia Jasa / Ketua Tim');
    const stage4 = origin + '/entry?testRoles=1&submodule=' + encodeURIComponent('/entry:Gerbang RNI/LRS');
    const stage5 = origin + '/verification?testRoles=1&submodule=' + encodeURIComponent('/verification:Audit tingkat 1–3');
    await page.goto(stage4);
    assert.match(await page.getByTestId('lrs-gate-check-4').innerText(), /Periksa/);
    await page.getByTestId('stage4-tab-penyerahan').click();
    await page.getByTestId('select-source-result').selectOption('VALID');
    await page.getByTestId('input-source-evidence').fill('REFERENSI QA');
    assert.ok(await page.getByTestId('button-source-result').isDisabled());
    await page.goto(stage5);
    await page.getByTestId('stage5-tab-sampel').click();
    assert.ok(await page.getByTestId('button-create-samples-1').isDisabled());
    await go('PIC Balai / Pengguna Jasa');
    await page.goto(stage5);
    await page.getByTestId('stage5-tab-sampel').click();
    assert.ok(await page.getByTestId('button-create-samples-2').isDisabled());
    await go('Direktorat / Pusat');
    await page.goto(stage5);
    await page.getByTestId('stage5-tab-sampel').click();
    assert.ok(await page.getByTestId('button-create-samples-3').isDisabled());
    await go('Admin');
    await page.goto(stage5);
    await page.getByTestId('stage5-role-scope').waitFor();
    assert.equal(await page.getByTestId('stage5-tab-sampel').count(),0);
    await go('PIC Balai / Pengguna Jasa');
    await page.getByTestId('stage6-tab-criteria').click();
    const term2 = page.getByTestId('term-outputs-T2');
    const term2Summary = term2.locator(':scope > summary');
    await term2Summary.focus();
    await term2Summary.press('Enter');
    assert.equal(await term2.getByText(/^Pengumpulan data /).count(),8);
    for(const type of all) await term2.getByText(new RegExp('^Pengumpulan data '+type)).waitFor({state:'visible'});
    const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(pageWidth <= 390,`Lebar halaman mobile ${pageWidth}`);
    assert.deepEqual(errors, []);
    console.log('PASS Chromium: Tahap 4–6, empat role, draf cakupan, T1–T4, paket delapan survei dan viewport 390 px (mode demo terisolasi).');
  } finally { await browser.close(); }
} finally { await server.close(); }
