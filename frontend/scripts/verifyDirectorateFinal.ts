import { chromium } from "playwright";
import { createServer } from "vite";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import assert from "node:assert/strict";
import { createDemoWorkflow } from "../src/workflow/demoScenario";
import { INITIAL_WORKFLOW, type OperationalWorkflowState } from "../src/workflow/model";
import { CALIBRATION_REVIEW_SUBJECTS, calibrationSourceSignature } from "../src/workflow/calibrationReview";
import { directorateAuditRows } from "../src/workflow/monitoringProjection";
import { PACKAGE_STORE_KEY } from "../src/workflow/packageStore";

const output = process.env.TEST_ARTIFACTS || "test-artifacts/directorate-final";
fs.mkdirSync(output, { recursive: true });
// Isolated fixtures; never written into the user's candidate storage.
function fixture(id: string, status: OperationalWorkflowState['audits'][2]['status'], blocked = false): OperationalWorkflowState {
  const state = createDemoWorkflow('complete');
  state.role = 'Direktorat / Pusat';
  state.project = {...state.project, id, packageName: `SIMULASI ${id}`, balai: 'Balai uji', surveyTypes: ['IRI']};
  state.audits = [ {...structuredClone(INITIAL_WORKFLOW.audits[0]), status: 'Lulus'}, {...structuredClone(INITIAL_WORKFLOW.audits[1]), status: 'Lulus'}, {...structuredClone(INITIAL_WORKFLOW.audits[2]), status} ];
  state.submission.validationStatus = blocked ? 'Draft' : 'VALID';
  const entry = {result:'Sesuai' as const,note:'Fixture uji Direktorat',evidenceReference:'TEST-CAL',reviewedAt:state.simulationDate,reviewer:'PIC Balai / Pengguna Jasa' as const,sourceSignature:calibrationSourceSignature(state,'IRI')};
  state.calibrationReviews = {...state.calibrationReviews, IRI: {...entry, subject:'Hasil kalibrasi', sections:Object.fromEntries(CALIBRATION_REVIEW_SUBJECTS.map(subject=>[subject,entry]))}};
  return state;
}
const packages = Object.fromEntries([fixture('UJI-SIAP','Belum Dimulai'),fixture('UJI-JALAN','Dalam Review'),fixture('UJI-TAHAN','Belum Dimulai',true),fixture('UJI-HASIL','Lulus')].map(p=>[p.project.id,p]));
const projected = Object.fromEntries(directorateAuditRows(packages).map(row=>[row.state.project.id,row.status]));
assert.deepEqual(projected, {'UJI-SIAP':'siap','UJI-JALAN':'berjalan','UJI-TAHAN':'tertahan','UJI-HASIL':'riwayat'});
const results:string[] = [], errors:string[] = [];
let completed = false;
const server = await createServer({configFile:fileURLToPath(new URL('../vite.config.ts',import.meta.url)),server:{host:'127.0.0.1',port:5186,strictPort:true}});
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
try {
  await server.listen();
  browser = await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
  const context = await browser.newContext({viewport:{width:1440,height:1000}});
  await context.addInitScript(({key,packages})=>{
    if(sessionStorage.getItem('dir-final-seed')) return;
    sessionStorage.setItem('dir-final-seed','1');
    localStorage.setItem(key,JSON.stringify({activePackageId:'UJI-SIAP',activeRole:'Direktorat / Pusat',packages}));
    localStorage.setItem('jala-mutu-demo-session-v1','active');
  },{key:PACKAGE_STORE_KEY,packages});
  const page = await context.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(45000);
  await page.goto('http://127.0.0.1:5186/verification?testRoles=1',{waitUntil:'domcontentloaded',timeout:120000});
  await page.getByTestId('kpi-direktorat-0').waitFor({timeout:90000});
  const snapshot = () => page.evaluate(key=>JSON.parse(localStorage.getItem(key)!).packages,PACKAGE_STORE_KEY);
  const before = await snapshot();
  const workspace = page.locator('.b-directorate-audit');
  const nav = page.getByRole('navigation',{name:'Kategori audit Direktorat',includeHidden:true});
  const sidebar = page.getByRole('navigation',{name:'Navigasi modul'});
  const choose = async(label:string)=> {await sidebar.getByText(label,{exact:true}).click();};
  assert.equal(await nav.isVisible(),false);
  const tones = await Promise.all([0,1,2,3].map(i=>page.getByTestId(`kpi-direktorat-${i}`).evaluate(el=>getComputedStyle(el).backgroundImage)));
  assert.equal(new Set(tones).size,4); assert.ok(tones.every(t=>t.includes('linear-gradient')));
  await workspace.getByRole('button',{name:'Buka Pemeriksaan',exact:true}).waitFor();
  await choose('Sedang Diaudit'); await workspace.getByRole('button',{name:'Lanjutkan Audit',exact:true}).waitFor();
  await choose('Tertahan & Tindak Lanjut');
  const blockedCard = workspace.locator('article.b-audit-card').filter({has:page.getByRole('heading',{name:'SIMULASI UJI-TAHAN',exact:true})});
  await blockedCard.waitFor({state:'visible'});
  assert.equal(await blockedCard.count(),1,'Expected exactly one designated blocked fixture');
  const blockedButton = blockedCard.getByRole('button',{name:'Lihat Hambatan',exact:true});
  await blockedButton.waitFor({state:'visible'});
  await blockedButton.click();
  const modal=page.getByRole('dialog',{name:'Detail Hambatan Audit'});
  await modal.waitFor(); assert.match(await modal.innerText(),/UJI-TAHAN/); assert.ok(await modal.locator('.directorate-blockers li').count()>0);
  assert.equal(await modal.getByRole('button',{name:'Lihat Paket',exact:true}).count(),1);
  await modal.getByRole('button',{name:'Tutup',exact:true}).click();
  await choose('Hasil & Riwayat'); await workspace.getByRole('button',{name:'Lihat Riwayat',exact:true}).first().waitFor();
  await workspace.getByRole('button',{name:'Lihat Riwayat',exact:true}).first().click();
  await page.getByRole('dialog',{name:'Detail Riwayat Audit'}).waitFor();
  await page.getByRole('dialog',{name:'Detail Riwayat Audit'}).getByRole('button',{name:'Tutup',exact:true}).click();
  assert.deepEqual(await snapshot(),before,'Queue and history must not mutate package state');
  results.push('Desktop sidebar, four KPI tones, four categories, blocker and history read-only.');
  await page.setViewportSize({width:390,height:844}); await nav.waitFor({state:'visible'});
  for(const label of ['Perlu Diaudit','Sedang Diaudit','Tertahan & Tindak Lanjut','Hasil & Riwayat']) {
    await nav.getByRole('button',{name:label,exact:true}).click();
    assert.equal(await nav.getByRole('button',{name:label,exact:true}).getAttribute('aria-current'),'page');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+2),'No global horizontal overflow');
  }
  assert.deepEqual(await snapshot(),before);
  results.push('Four mobile categories accessible without mutating packages.');
  await page.setViewportSize({width:1440,height:1000});
  await choose('Perlu Diaudit');
  await workspace.getByRole('button',{name:'Buka Pemeriksaan',exact:true}).click();
  await page.getByTestId('stage5-role-scope').waitFor();
  assert.match(await page.getByTestId('stage5-role-scope').innerText(),/Audit Tingkat 3/);
  assert.match(await page.getByTestId('stage5-role-scope').innerText(),/Pekerjaan saya/);
  results.push('Ready queue opens actual Audit Tingkat 3 workspace for Direktorat.');
  assert.deepEqual(errors,[]);
  completed=true;
  console.log(`DIRECTORATE E2E: PASS (${results.length} scenario groups)`);
  results.forEach((r,i)=>console.log(`PASS ${i+1}. ${r}`));
} finally {
  fs.writeFileSync(`${output}/results.json`,JSON.stringify({completed,results,errors,projected},null,2));
  await browser?.close(); await server.close();
}
