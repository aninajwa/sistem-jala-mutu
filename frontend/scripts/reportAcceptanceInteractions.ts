import assert from "node:assert/strict";
import type { Page } from "playwright";
import type { WorkflowRole } from "../src/workflow/model";
/** Navigate through the actual role sidebar, including its mobile disclosure. */
export async function openReportTab(page: Page, role: WorkflowRole, tab: "recap"|"periodic") {
  await page.locator(".topbar").waitFor();
  await page.locator(".jm-loading").waitFor({state:"detached"});
  const label=tab==="recap"?"Rekap & Ekspor":role==="Penyedia Jasa / Ketua Tim"?"Laporan Periodik":"Monitoring Laporan";
  const toggle=page.getByTestId("button-open-navigation");
  if(await toggle.isVisible() && !(await page.locator(".sidebar.open").count())) {
    await toggle.click();
    await page.locator(".sidebar.open").waitFor();
  }
  const sidebar=page.locator(".side-nav");
  const target=sidebar.getByRole("button",{name:label,exact:true});
  if(!(await target.count())) await sidebar.getByRole("button",{name:"Pelaporan",exact:true}).click();
  await target.click();
  if(tab==="recap") await page.getByTestId("table-report-rows").waitFor();
  else await page.locator(".rv-periodic").waitFor();
}
/** Current reporting output is a printable HTML draft, not an approved BA or JSON export. */
export async function assertReadOnlyReportMonitoring(page:Page,packageId:string) {
  const root=page.locator('.rv-periodic');
  const packages=root.getByRole('combobox',{name:'Paket',exact:true});
  await packages.waitFor();
  const options=await packages.locator('option').evaluateAll(nodes=>nodes.map(node=>({value:(node as HTMLOptionElement).value,text:node.textContent??''})));
  assert.ok(options.some(option=>option.value===packageId),'Assigned package must be available');
  assert.ok(options.every(option=>!/(?:SECRET|RAHASIA)/i.test(option.value+' '+option.text)),'Out-of-scope fixture must not be offered');
  await packages.selectOption(packageId);
  assert.equal(await packages.inputValue(),packageId);
  await root.getByLabel('Tanggal awal',{exact:true}).fill('2026-11-01');
  await root.getByLabel('Tanggal akhir',{exact:true}).fill('2026-11-07');
  assert.equal(await root.getByRole('button',{name:'Simpan versi draf',exact:true}).count(),0);
  assert.equal(await root.getByRole('button',{name:'Unduh draf (cetak/PDF)',exact:true}).count(),0);
  await root.getByText('Data penerimaan laporan belum tersedia.',{exact:true}).waitFor();
  await root.getByRole('button',{name:'Buka rekap',exact:true}).click();
  await page.getByTestId('table-report-rows').waitFor();
  assert.equal(await page.getByLabel('Paket',{exact:true}).inputValue(),packageId);
  assert.equal(await page.getByLabel('Tanggal awal',{exact:true}).inputValue(),'2026-11-01');
  assert.equal(await page.getByLabel('Tanggal akhir',{exact:true}).inputValue(),'2026-11-07');
}
export async function storedDrafts(page:Page) {
  return page.evaluate(()=>JSON.parse(localStorage.getItem('jala-report-drafts-v2:'+encodeURIComponent('local:Penyedia Jasa / Ketua Tim'))||'[]'));
}
