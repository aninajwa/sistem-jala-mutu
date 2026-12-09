import { chromium } from 'playwright';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createDemoWorkflow } from '../src/workflow/demoScenario';
import { PACKAGE_STORE_KEY } from '../src/workflow/packageStore';
import { openFilterPanels } from './filterInteractions';

const output=process.env.TEST_ARTIFACTS||'test-artifacts/admin-monitor-final';
fs.mkdirSync(output,{recursive:true});
// Isolated test fixture, never stored in the user's application session.
const state=createDemoWorkflow('start');
state.role='Admin';state.project={...state.project,id:'UJI-MONITOR-ADMIN',packageName:'SIMULASI UJI MONITOR ADMIN',surveyTypes:['IRI','PCI']};
state.audits[2].status='Dalam Review';state.audits[2].requiresReview=true;state.audits[2].reviewReason='Bukti perlu diperiksa ulang.';
const results:string[]=[],errors:string[]=[];
let completed=false;
const server=await createServer({configFile:fileURLToPath(new URL('../vite.config.ts',import.meta.url)),server:{host:'127.0.0.1',port:5188,strictPort:true}});
let browser:Awaited<ReturnType<typeof chromium.launch>>|undefined;
try{
 await server.listen();
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
 const context=await browser.newContext({viewport:{width:1440,height:1000}});
 await context.addInitScript(({key,state})=>{
  if(sessionStorage.getItem('admin-monitor-final-seed'))return;
  sessionStorage.setItem('admin-monitor-final-seed','1');
  localStorage.setItem(key,JSON.stringify({activePackageId:state.project.id,activeRole:'Admin',packages:{[state.project.id]:state}}));
  localStorage.setItem('jala-mutu-demo-session-v1','active');
 },{key:PACKAGE_STORE_KEY,state});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(45000);
 await page.goto('http://127.0.0.1:5188/verification?testRoles=1',{waitUntil:'domcontentloaded',timeout:120000});
 const ws=page.locator('.admin-monitor-workspace');await ws.getByTestId('kpi-admin-monitor-0').waitFor({timeout:90000});
 const sidebar=page.getByRole('navigation',{name:'Navigasi modul'});
 const mobile=page.getByRole('navigation',{name:'Kategori Monitoring Workflow',includeHidden:true});
 const search=ws.getByLabel('Cari monitoring Admin');
 const stage=ws.getByLabel('Filter tahap monitoring Admin');
 const status=ws.getByLabel('Filter status monitoring Admin');
 const rows=ws.locator('table.admin-monitor-table tbody tr');
 const snapshot=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)!).packages,PACKAGE_STORE_KEY);
 const before=await snapshot();
 const assertCounts=async()=>{
  const counts=await Promise.all([0,1,2,3].map(i=>ws.getByTestId(`kpi-admin-monitor-${i}`).locator('.kpi-value').innerText()));
  assert.equal(counts.reduce((sum,v)=>sum+Number(v),0),await rows.count());
  const colors=await Promise.all([0,1,2,3].map(i=>ws.getByTestId(`kpi-admin-monitor-${i}`).evaluate(el=>getComputedStyle(el).backgroundImage)));
  assert.equal(new Set(colors).size,4);assert.ok(colors.every(x=>x.includes('linear-gradient')));
 };
 const assertReadOnly=async()=>{assert.equal(await ws.locator('table button').filter({hasNotText:'Lihat Detail'}).count(),0);assert.deepEqual(await snapshot(),before)};
 await openFilterPanels(page);assert.equal(await mobile.isVisible(),false);await assertCounts();
 await search.fill('UJI-MONITOR-ADMIN');await stage.selectOption('Tahap 2');assert.equal(await rows.count(),1);
 await rows.getByRole('button',{name:'Lihat Detail',exact:true}).click();
 const review=page.getByRole('dialog',{name:'Detail Monitoring Review'});await review.waitFor();
 assert.match(await review.innerText(),/UJI-MONITOR-ADMIN/);assert.ok(await review.locator('.admin-monitor-reasons li').count()>0);
 assert.equal(await review.locator('input,select,textarea').count(),0);
 assert.equal(await review.getByRole('button').count(),2);
 await page.keyboard.press('Escape');await review.waitFor({state:'detached'});
 await ws.getByRole('button',{name:'Reset semua filter'}).click();assert.equal(await search.inputValue(),'');assert.equal(await stage.inputValue(),'');await assertCounts();await assertReadOnly();
 results.push('Status Review: KPI exclusive, filter, exact package and grouped reasons, read-only.');
 // Filter must be cleared even if changing view while search is active.
 await search.fill('UJI-MONITOR-ADMIN');await stage.selectOption('Tahap 2');
 await sidebar.getByText('Status Audit',{exact:true}).click();await ws.getByRole('heading',{name:'Status Audit Tingkat 1–3'}).waitFor();
 await openFilterPanels(page);assert.equal(await search.inputValue(),'');assert.equal(await stage.inputValue(),'');await assertCounts();
 await search.fill('UJI-MONITOR-ADMIN');await stage.selectOption('3');await status.selectOption('Perlu Pemeriksaan Ulang');assert.equal(await rows.count(),1);
 await rows.getByRole('button',{name:'Lihat Detail',exact:true}).click();
 const audit=page.getByRole('dialog',{name:'Detail Monitoring Audit'});await audit.waitFor();
 assert.match(await audit.innerText(),/Perlu Pemeriksaan Ulang/);assert.match(await audit.innerText(),/Bukti perlu diperiksa ulang/);
 assert.ok(await audit.locator('.admin-monitor-blockers li').count()>0);assert.equal(await audit.getByRole('button').count(),2);
 assert.equal(await audit.locator('input,select,textarea').count(),0);await audit.getByRole('button',{name:'Tutup',exact:true}).click();
 await assertReadOnly();results.push('Status Audit: effective re-review status, real prerequisites and exact record; no decisions or mutations.');
 await page.setViewportSize({width:390,height:844});await mobile.waitFor({state:'visible'});
 for(const label of ['Status Review','Status Audit']){
  await mobile.getByRole('button',{name:label,exact:true}).click();assert.equal(await mobile.getByRole('button',{name:label,exact:true}).getAttribute('aria-current'),'page');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'No global horizontal overflow');
 }
 await assertReadOnly();assert.deepEqual(errors,[]);results.push('Mobile navigation, scoped tables, and no package mutation or page errors.');completed=true;
 console.log(`ADMIN MONITOR E2E: PASS (${results.length} scenario groups)`);results.forEach((v,i)=>console.log(`PASS ${i+1}. ${v}`));
}finally{
 fs.writeFileSync(`${output}/results.json`,JSON.stringify({completed,results,errors},null,2));await browser?.close();await server.close();
}
