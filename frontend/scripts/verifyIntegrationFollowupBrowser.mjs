import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const entry = `
import React, {useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Stage2ProductionWorkspace} from '/src/workflow/stages/Stage2ProductionWorkspace.tsx';
import {Stage3PeriodicWorkspace} from '/src/workflow/stages/Stage3PeriodicWorkspace.tsx';
import {SourceDocumentChecklist} from '/src/workflow/SourceDocumentChecklist.tsx';
import {createDemoWorkflow} from '/src/workflow/demoScenario.ts';
import {withProductionReferences} from '/src/workflow/testing/productionFixture.ts';
import {withCompleteDailyRecord} from '/src/workflow/testing/dailyRecordFixture.ts';
import {CALIBRATION_REVIEW_SUBJECTS,calibrationSourceSignature} from '/src/workflow/calibrationReview.ts';
import {sourceDocument,sourceDocumentKey} from '/src/workflow/sourceDocumentModel.ts';
import {sourceFormFixture} from '/src/workflow/testing/sourceFormFixture.ts';
import {readLocal,writeLocal} from '/src/workflow/repository/localPersistence.ts';
import '/src/workflow/workflow.css';

const h=React.createElement;
const view=new URLSearchParams(location.search).get('view');
const storageKey='fixture-followup-'+view;
const provider='Penyedia Jasa / Ketua Tim',pic='PIC Balai / Pengguna Jasa';
function makeState(){
 const s=withProductionReferences(createDemoWorkflow('complete'));
 s.role=view==='period'?pic:provider;
 s.project.id='24680';
 s.project.surveyTypes=view==='period'?['IRI','Lendutan']:['PCI'];
 s.project.surveyStartDate='2027-05-01';s.project.surveyEndDate='2027-05-28';
 s.project.preparation.reportApproval='Disetujui';
 s.corrections=[];
 s.calibrations=s.project.surveyTypes.map(surveyType=>({...s.calibrations[0],surveyType,condition:'Baik',qualificationValid:true,trainingVerified:true,dueDate:'2099-01-01'}));
 s.calibrationReviews={};
 for(const type of s.project.surveyTypes){
  s.calibrationChecklist[type]=true;
  const r={result:'Sesuai',subject:'Hasil kalibrasi',note:'Kalibrasi diperiksa',evidenceReference:'BA-UJI',reviewedAt:s.simulationDate,reviewer:pic,sourceSignature:calibrationSourceSignature(s,type)};
  s.calibrationReviews[type]={...r,sections:Object.fromEntries(CALIBRATION_REVIEW_SUBJECTS.map(subject=>[subject,r]))};
 }
 if(view==='period'){
  s.activeCyclePeriod=1;s.cycle.selectedTypes=['IRI','Lendutan'];s.cycle.periodCompleted=true;s.cycle.providerResubmissionRequired=false;
  s.cycle.surveyReviews={};s.cycle.reviewPendingTypes=[];
  const sample=s.dailyRecords[0];
  s.dailyRecords=s.project.surveyTypes.map(type=>withCompleteDailyRecord({...sample,road:s.project.routes[0],id:'record-'+type,surveyType:type,date:'2027-05-07'}));
  s.cycle.submittedRecordIds=s.dailyRecords.map(record=>record.id);
 }else{
  s.productionApproval='Draft';s.productionApprovalBa='';
  s.productionTests.PCI.pciManual=view==='manual';
  for(const key of ['f1Before','f1After','meanAveragePrecision','sections','repeats','segmentsWithinFive','segmentsAtLeastFifteen','standardDeviation'])s.productionTests.PCI[key]=NaN;
  s.productionTests.PCI.pciBenchmarkBalanced=false;
 }
 return s;
}
function fixtureState(){
 const s=JSON.parse(sessionStorage.getItem(storageKey) || 'null') ?? makeState();
 for(const type of s.project.surveyTypes){
  const doc=sourceDocument(type,'calibration',s.productionTests.PCI.pciManual!==false);
  if(doc)writeLocal(sourceDocumentKey(s.project.id,doc.id),sourceFormFixture(doc,s.project));
  const approved=s.calibrationReviews[type];
  if(approved){
   const sourceSignature=calibrationSourceSignature(s,type);
   approved.sourceSignature=sourceSignature;
   for(const section of Object.values(approved.sections))section.sourceSignature=sourceSignature;
  }
 }
 return s;
}
function Workspace(){
 const [state,setState]=useState(fixtureState);
 const latest=useRef(state);
 const queue=useRef(Promise.resolve());
 const [notice,setNotice]=useState('');
 function update(fn){
  queue.current=queue.current.then(async()=>{
   if(view==='period') await new Promise(resolve=>setTimeout(resolve,850));
   const next=fn(latest.current);latest.current=next;
   sessionStorage.setItem(storageKey,JSON.stringify(next));
   setState(next);
  });
 }
 const props={state,onUpdate:update,onNavigate:()=>{},setNotice,
   selection:view==='period'?'/verification:Verval 14 hari':'/documents:Validasi produksi'};
 return h(React.Fragment,null,h('output',{'data-testid':'notice'},notice),
  h('output',{'data-testid':'fixture-status'},state.productionApproval),
  h(view==='period'?Stage3PeriodicWorkspace:Stage2ProductionWorkspace,props));
}
function Source(){
 const [complete,setComplete]=useState(false);
 return h(React.Fragment,null,h('output',{'data-testid':'complete'},String(complete)),
  h(SourceDocumentChecklist,{packageId:'24680',phase:'staged',surveyTypes:['PCI'],role:pic,editableRoles:[pic],pciManual:false,
   onCompletionChange:(_,value)=>setComplete(value)}));
}
if(view==='source'){
 const doc=sourceDocument('PCI','staged',false),key=sourceDocumentKey('24680',doc.id);
 if(readLocal(key,null)===null){
  const seed=sourceFormFixture(doc);
  for(const id of Object.keys(seed))if(id.startsWith('value:t22:'))delete seed[id];
  writeLocal(key,seed);
 }
}
createRoot(document.getElementById('root')).render(h(view==='source'?Source:Workspace));
`;

const origin = 'http://127.0.0.1:5497';
const cacheDir = mkdtempSync(join(tmpdir(), 'jala-followup-vite-'));
const server = await createServer({ cacheDir, optimizeDeps: {include:['react','react-dom/client']},
  server: { host: '127.0.0.1', port: 5497, strictPort: true },
  plugins: [{ name: 'integration-followup-fixture',
    resolveId(id) { if (id === '/__followup.js') return id; },
    load(id) { if (id === '/__followup.js') return entry; },
    configureServer(vite) {
      vite.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/__followup?')) return next();
        try {
          res.setHeader('Content-Type', 'text/html');
          res.end(await vite.transformIndexHtml(req.url, '<!doctype html><html lang="id"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/__followup.js"></script></html>'));
        } catch (error) { next(error); }
      });
    },
  }],
});
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE || undefined, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  for (const width of process.env.JALA_REPRO_BASELINE === '1' ? [1440] : [1440, 390]) {
    const context = await browser.newContext({viewport:{width,height:844}});
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    page.on('pageerror', error => console.error(error.message));
    const open = view => page.goto(`${origin}/__followup?view=${view}`);
    const label = text => page.getByLabel(text, {exact:true});
    const submit = page.getByTestId('button-production-submit-review');
    await open('ai');
    const inputs = [
      ['Segmen dengan selisih ≤5 poin PCI (%)', '50'],
      ['Segmen dengan selisih ≥15 poin PCI (%)', '12'],
      ['Jumlah seksi benchmark', '6'],
      ['Jumlah pengulangan PCI', '5'],
      ['Simpangan baku pengulangan (poin PCI)', '8'],
      ['Skor F1 sebelum QA (0–1)', '0.8'],
      ['Skor F1 sesudah QA (0–1)', '0.9'],
      ['Mean Average Precision (mAP, 0–1)', '0.9'],
    ];
    if (process.env.JALA_REPRO_BASELINE === '1') {
      await page.getByText('Data Uji Coba PCI', {exact:false}).first().waitFor();
      assert.equal(await label(inputs[0][0]).count(), 0);
      assert.equal(await submit.isDisabled(), true);
      await open('source');
      await page.getByText('Formulir pemeriksaan PCI AI', {exact:true}).waitFor();
      assert.equal(await page.locator('[data-source-table="table:22"]').count(), 0);
      assert.equal(await page.getByTestId('complete').innerText(), 'false');
      await open('period');
      await page.getByRole('button',{name:'Keputusan & Tindak Lanjut'}).click();
      await page.getByTestId('input-cycle-user-review-note').fill('Temuan IRI dari Balai');
      await page.getByTestId('select-cycle-user-review').selectOption('Temuan');
      assert.match(await page.getByTestId('notice').innerText(), /Uraian temuan wajib/);
      console.log('REPRODUKSI 5fe55a4: metrik AI dan tabel 22 tidak tampil; keputusan cepat ditolak meski catatan sudah diketik (fixture).');
      await context.close();
      continue;
    }
    for (const [name, value] of inputs) { await label(name).fill(value); await label(name).blur(); }
    await label('Seksi benchmark mewakili kategori kondisi jalan').check();
    assert.equal(await submit.isDisabled(), true);
    await label(inputs[0][0]).fill('50.01');
    await submit.waitFor();
    await label(inputs[1][0]).fill('');
    assert.equal(await submit.isDisabled(), true);
    await label(inputs[1][0]).fill('12');
    await page.reload();
    await label(inputs[0][0]).waitFor();
    assert.equal(await label(inputs[0][0]).inputValue(), '50.01');
    if (await submit.isDisabled()) console.error(await page.locator('.stage2-blockers ul').allTextContents());
    await submit.click();
    await page.waitForFunction(() => document.querySelector('[data-testid=fixture-status]')?.textContent === 'Diajukan');
    await open('manual');
    await page.getByText('Data Uji Coba PCI', {exact:false}).first().waitFor();
    assert.equal(await label(inputs[0][0]).count(), 0);
    if (await submit.isDisabled()) console.error(await page.locator('.stage2-blockers ul').allTextContents());
    await submit.click();
    await page.waitForFunction(() => document.querySelector('[data-testid=fixture-status]')?.textContent === 'Diajukan');
    console.log(`PASS ${width}: PCI AI dan Manual dari layar, batas ketat 50%, kosong, baca ulang fixture dan pengajuan`);

    await open('source');
    const table = page.locator('[data-source-table="table:22"]');
    await table.waitFor({state:'attached'});
    assert.equal(await page.getByTestId('complete').innerText(), 'false');
    await table.evaluate(node => { for (let p=node.parentElement;p;p=p.parentElement) if (p.tagName==='DETAILS') p.open=true; });
    const cells = table.locator('input:visible,textarea:visible');
    for (let i=0;i<3;i++) await cells.nth(i).fill('Referensi visual '+i);
    await page.waitForFunction(() => document.querySelector('[data-testid=complete]')?.textContent === 'true');
    await page.reload();
    await page.waitForFunction(() => document.querySelector('[data-testid=complete]')?.textContent === 'true');
    console.log(`PASS ${width}: tabel 22 tersedia, mengisi baris visual melalui UI menutup validasi, hasil dibaca setelah refresh`);

    await open('period');
    await page.getByRole('button',{name:'Keputusan & Tindak Lanjut'}).click();
    const note = page.getByTestId('input-cycle-user-review-note');
    const decision = page.getByTestId('select-cycle-user-review');
    const survey = page.getByTestId('select-periodic-review-survey');
    await note.fill('Temuan IRI dari Balai');
    await note.press('Tab');
    await decision.selectOption('Temuan');
    await survey.selectOption('Lendutan');
    await note.fill('Catatan Lendutan terpisah');
    await note.press('Tab');
    await page.waitForFunction(() => document.querySelector('[data-testid=input-cycle-user-review-note]')?.value === 'Catatan Lendutan terpisah');
    await survey.selectOption('IRI');
    assert.equal(await note.inputValue(), 'Temuan IRI dari Balai');
    assert.equal(await decision.inputValue(), 'Temuan');
    await page.reload();
    await page.getByRole('button',{name:'Keputusan & Tindak Lanjut'}).click();
    assert.equal(await page.getByTestId('input-cycle-user-review-note').inputValue(), 'Temuan IRI dari Balai');
    console.log(`PASS ${width}: Tahap 3B catatan, Temuan, pindah survei saat penyimpanan tertunda, dan baca ulang fixture`);
    await context.close();
  }
} finally {
  await browser?.close();
  await server.close();
  rmSync(cacheDir,{recursive:true,force:true});
}
