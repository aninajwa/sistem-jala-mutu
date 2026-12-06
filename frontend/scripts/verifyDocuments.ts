import { openFilterPanels } from "./filterInteractions";
/** Browser regression for the current role-based Dokumen Mutu UI.
 * Isolated on 127.0.0.1:5178; never imports user browser storage.
 * Legacy table-documents selectors deliberately removed.
 */
import { chromium } from "playwright";
import { createServer } from "vite";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import assert from "node:assert/strict";
import { createDemoWorkflow } from "../src/workflow/demoScenario";
import { PACKAGE_STORE_KEY } from "../src/workflow/packageStore";
import { BA_TEMPLATES, fieldsFor } from "../src/workflow/ba/docxEngine";
import { baKey, type BaIdentity } from "../src/workflow/ba/documentRepository";
import { documentNavigation } from "../src/workflow/documents/documentNavigation";
import { appendScopedEvidence } from "../src/workflow/ba/scopedEvidence";
import { scopedVolumeRules } from "../src/workflow/ba/scopedVolume";
import type { WorkflowRole, OperationalWorkflowState } from "../src/workflow/model";

const output = process.env.TEST_ARTIFACTS || "test-artifacts/documents";
fs.mkdirSync(output, { recursive: true });
const origin = "http://127.0.0.1:5178";
const PROVIDER: WorkflowRole = "Penyedia Jasa / Ketua Tim";
const BALAI: WorkflowRole = "PIC Balai / Pengguna Jasa";
const DIRECTORATE: WorkflowRole = "Direktorat / Pusat";
const ADMIN: WorkflowRole = "Admin";
const state = createDemoWorkflow("complete");
state.project.id = "PAKET-DEMO-001";
state.project.packageName = "PAKET UJI DOKUMEN TERISOLASI";
state.project.surveyTypes = ["IRI", "PCI"];
state.activeCyclePeriod = 2;
state.cycleHistory = { "1": structuredClone(state.cycle) };
state.role = PROVIDER;
const id = (
  kind: BaIdentity["kind"],
  period: number,
  auditLevel: number,
): BaIdentity => ({
  packageId: state.project.id,
  kind,
  period,
  survey: "IRI",
  auditLevel,
});
const internal = id("internal", 2, 1),
  joint = id("duaMingguan", 2, 1),
  audit3 = id("audit", 0, 3);
const filled = (identity: BaIdentity) => {
  const template = BA_TEMPLATES.find((t) => t.id === identity.kind)!;
  return Object.fromEntries(
    fieldsFor(template, "IRI").map((f) => [
      f.id,
      f.choices?.[0] ??
        (/tanggal|dd\/mm/i.test(f.label)
          ? "2026-11-11"
          : "ISIAN UJI TERISOLASI"),
    ]),
  );
};
const record = (
  identity: BaIdentity,
  status: "local-draft" | "submitted-local",
) => {
  const template = BA_TEMPLATES.find((t) => t.id === identity.kind)!;
  const fields = filled(identity);
  return {
    draft: fields,
    versions: [
      {
        id: `E2E-${identity.kind}-${identity.auditLevel}`,
        version: 1,
        createdAt: "2026-11-11T00:00:00Z",
        actor: PROVIDER,
        templateHash: template.sha256,
        status,
        fields,
        officiallySigned: false,
      },
    ],
  };
};
const legacyInternalKey = `jala-ba-draft-v1:${internal.packageId}:internal:p2:IRI`;
const legacyInternalValue = JSON.stringify({nomor:"BA-LAMA-UJI",catatan:"Catatan riwayat uji terisolasi"});
const seededRecords = Object.fromEntries([
  [baKey(internal), record(internal, "local-draft")],
  [baKey(joint), record(joint, "submitted-local")],
  [baKey(audit3), record(audit3, "submitted-local")],
]);
const results: string[] = [],
  errors: string[] = [];
let completed = false,
  phase = "starting",
  browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
const server = await createServer({
  configFile: fileURLToPath(new URL("../vite.config.ts", import.meta.url)),
  server: { host: "127.0.0.1", port: 5178, strictPort: true, watch: { ignored: ["**/test-artifacts/**"] } },
});
try {
  await server.listen();
  phase = "Vite HTTP readiness";
  const startup = await fetch(origin, {signal: AbortSignal.timeout(20000)});
  assert.ok(startup.ok && (await startup.text()).includes('id="root"'), "Vite entry point unavailable");
  phase = "browser launch";
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_EXECUTABLE,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
  });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 950 },
    acceptDownloads: true,
  });
  await context.addInitScript(
    ({ state, key, records, origin, legacyInternalKey, legacyInternalValue }) => {
      if (
        location.origin !== origin ||
        sessionStorage.getItem("documents-seeded")
      )
        return;
      sessionStorage.setItem("documents-seeded", "yes");
      localStorage.setItem(
        key,
        JSON.stringify({
          activePackageId: state.project.id,
          activeRole: state.role,
          packages: { [state.project.id]: state },
        }),
      );
      localStorage.setItem("jala-mutu-demo-session-v1", "active");
      localStorage.setItem(legacyInternalKey, legacyInternalValue);
      for (const [key, value] of Object.entries(records))
        localStorage.setItem(key, JSON.stringify(value));
      localStorage.setItem(
        "jala-ba-draft-v1:legacy-protected",
        '{"nomor":"ARSIP-TETAP"}',
      );
    },
    { state, key: PACKAGE_STORE_KEY, records: seededRecords, origin, legacyInternalKey, legacyInternalValue },
  );
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  const goto = async (tab?: string) => {
    const url = `${origin}/documents?testRoles=1${tab ? "&tab=" + encodeURIComponent(tab) : ""}`;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
        assert.ok(response?.ok(), `Document route HTTP status: ${response?.status()}`);
        await page.locator(".app-shell .topbar").waitFor({ state: "visible", timeout: 60000 });
        await page.locator(".jm-loading").waitFor({ state: "detached", timeout: 60000 });
        await page.locator("main.documents-page").waitFor({ state: "visible", timeout: 60000 });
        assert.equal(new URL(page.url()).pathname, "/documents");
        await openFilterPanels(page);
        return;
      } catch (error) {
        const prefix = `${output}/navigation-${Date.now()}-${attempt}`;
        fs.writeFileSync(`${prefix}.txt`, `${url}\n${page.url()}\n${String(error)}`);
        try { await page.screenshot({path:`${prefix}.png`,timeout:5000}); } catch {}
        try { fs.writeFileSync(`${prefix}-dom.txt`,await page.locator('body').innerText({timeout:3000})); } catch {}
        if (attempt === 2) throw error;
      }
    }
  };
  const role = async (name: WorkflowRole, tab?: string) => {
    await page.evaluate(
      ({ name, key, id }) => {
        const saved = JSON.parse(localStorage.getItem(key)!);
        saved.activeRole = name;
        saved.packages[id].role = name;
        localStorage.setItem(key, JSON.stringify(saved));
      },
      { name, key: PACKAGE_STORE_KEY, id: state.project.id },
    );
    await goto(tab);
  };
  const recordCount = () =>
    page.locator("main.documents-page article.dr-record").count();
  const seedRead = () =>
    page.evaluate(
      (keys: string[]) =>
        Object.fromEntries(keys.map((key) => [key, localStorage.getItem(key)])),
      [...Object.keys(seededRecords), "jala-ba-draft-v1:legacy-protected"],
    );
  phase = "provider list/filter/navigation";
  await goto("Tugas Dokumen");
  await page.getByText("Tugas Dokumen", { exact: true }).first().waitFor();
  assert.equal(
    await recordCount(),
    1,
    "Provider tasks must contain only the local internal draft",
  );
  await page
    .getByLabel("Cari dokumen", { exact: true })
    .fill("paket-tidak-ada");
  assert.equal(
    await recordCount(),
    0,
    "Search must filter existing records without inventing drafts",
  );
  await page.getByRole("button", { name: "Reset filter", exact: true }).click();
  assert.equal(await recordCount(), 1);
  await page
    .locator("main.documents-page article.dr-record")
    .first()
    .getByRole("button")
    .click();
  await page
    .getByRole("heading", { name: "Berita acara dan dokumen pemeriksaan" })
    .waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Simpan versi draft", exact: true })
      .count(),
    1,
    "Provider may edit owned local draft",
  );
  await page.getByRole("button", {name:"Riwayat (1)",exact:true}).click();
  await page.getByText("BA-LAMA-UJI", {exact:true}).waitFor();
  assert.equal(await page.locator(".dm-legacy-notes input, .dm-legacy-notes textarea").count(), 0, "Old notes must be read-only");
  await page.getByText("Ganti konteks dokumen", { exact: true }).click();
  assert.equal(
    await page.getByLabel("Format BA", { exact: true }).inputValue(),
    "internal",
  );
  assert.equal(
    await page.getByLabel("Periode BA", { exact: true }).inputValue(),
    "2",
  );
  await page
    .getByRole("button", { name: "Daftar Dokumen Mutu", exact: true })
    .click();
  await page.locator("main.documents-page").waitFor();
  results.push(
    "Provider: current card list, search/reset, exact BA identity, and editable own draft",
  );

  phase = "seven original BA templates";
  // Preview every template. Download is only expected when an existing draft or
  // the active role's authoring permission makes the download button available.
  // A disabled button is legitimate read-only protection, not a browser failure.
  await role(PROVIDER, "Tugas Dokumen");
  await page
    .locator("main.documents-page article.dr-record")
    .first()
    .getByRole("button")
    .click();
  await page
    .getByRole("heading", { name: "Berita acara dan dokumen pemeriksaan" })
    .waitFor();
  await page.getByText("Ganti konteks dokumen", { exact: true }).click();
  const downloaded: string[] = [],
    restricted: string[] = [];
  for (const template of BA_TEMPLATES) {
    phase = `BA ${template.id}: select and preview`;
    await page
      .getByLabel("Format BA", { exact: true })
      .selectOption(template.id);
    await page
      .getByRole("button", { name: "Pratinjau DOCX", exact: true })
      .click();
    await page
      .locator(".ba-document-preview section.docx")
      .first()
      .waitFor({ timeout: 30000 });
    assert.ok(
      (await page.locator(".ba-document-preview").innerText()).includes(
        "DRAFT LOKAL",
      ),
      `${template.id}: preview must remain unsigned`,
    );
    const downloadButton = page.getByRole("button", {
      name: "Unduh DOCX draft",
      exact: true,
    });
    phase = `BA ${template.id}: download permission`;
    if (await downloadButton.isDisabled()) {
      // No permitted active draft in this context; never force a download event.
      restricted.push(template.id);
      console.log(
        `  BA ${template.id}: preview PASS; download correctly unavailable for current role/draft`,
      );
      continue;
    }
    phase = `BA ${template.id}: download event`;
    // Register the event before clicking to avoid losing a fast browser download.
    // Record a meaningful failure instead of an unexplained 30s timeout.
    try {
      const [download] = await Promise.all([
        page.waitForEvent("download", { timeout: 12000 }),
        downloadButton.click(),
      ]);
      assert.ok(
        download.suggestedFilename().endsWith("-DRAFT.docx"),
        `${template.id}: unsigned filename required`,
      );
      await download.saveAs(`${output}/${template.id}.docx`);
      downloaded.push(template.id);
    } catch (error) {
      const notice = await page.locator('[role="status"]').allTextContents();
      throw new Error(
        `BA ${template.id}: tombol unduh aktif tetapi unduhan tidak terjadi. Pesan halaman: ${notice.join(" | ") || "(tidak ada)"}. Detail: ${String(error)}`,
      );
    }
  }
  assert.ok(
    downloaded.includes("internal"),
    "The authorized provider internal BA must download successfully",
  );
  results.push(
    `Seven original BA previews rendered as unsigned drafts; downloads verified where enabled (${downloaded.join(", ")}); protected when unavailable (${restricted.join(", ") || "none"})`,
  );

  phase = "Balai queue and read-only source";
  await role(BALAI, "Antrian Pemeriksaan");
  assert.equal(
    await recordCount(),
    1,
    "Balai queue must contain the submitted joint BA",
  );
  await page
    .locator("main.documents-page article.dr-record")
    .first()
    .getByRole("button")
    .click();
  await page
    .getByRole("heading", { name: "Berita acara dan dokumen pemeriksaan" })
    .waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Simpan versi draft", exact: true })
      .count(),
    0,
    "Balai cannot edit provider submitted draft",
  );
  assert.equal(
    await page
      .getByRole("button", { name: "Minta revisi BA", exact: true })
      .count(),
    1,
    "Balai can review submitted joint BA",
  );
  await page.getByLabel("Bagian dokumen yang diperiksa", {exact:true}).waitFor();
  await page.getByLabel("Cari isi BA", {exact:true}).fill("tidak-ada-isian-uji");
  await page.getByText("Tidak ada isian yang sesuai.", {exact:true}).waitFor();
  await page.getByLabel("Cari isi BA", {exact:true}).fill("");
  await page.getByRole("button", {name:"Data sumber",exact:true}).click();
  await page.getByRole("heading", {name:"Data dan bukti dari tahap asal",exact:true}).waitFor();
  await page.getByRole("button", {name:"Lampiran",exact:true}).click();
  await page.getByText("Lampiran khusus dokumen ini",{exact:true}).first().waitFor();
  await page.getByRole("button", {name:"Isi BA",exact:true}).click();
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false,"Editor review must fit 390px");
  await page.screenshot({path:`${output}/balai-review-390.png`,animations:"disabled"});
  await page.setViewportSize({width:1440,height:950});
  results.push("Balai: section-based review, search, source evidence, attachments and mobile layout");

  phase = "Directorate audit level 3";
  await role(DIRECTORATE, "Audit & Dokumen Pusat");
  assert.equal(
    await recordCount(),
    1,
    "Directorate audit tab must contain audit level 3 only",
  );
  await page
    .locator("main.documents-page article.dr-record")
    .first()
    .getByRole("button")
    .click();
  await page
    .getByRole("heading", { name: "Berita acara dan dokumen pemeriksaan" })
    .waitFor();
  await page.getByText("Ganti konteks dokumen", { exact: true }).click();
  assert.equal(
    await page.getByLabel("Format BA", { exact: true }).inputValue(),
    "audit",
  );
  assert.equal(
    await page.getByLabel("Tingkat audit BA", { exact: true }).inputValue(),
    "3",
  );
  results.push("Directorate: audit-level 3 card opens the exact BA identity");

  phase = "Admin read-only archive";
  await role(ADMIN, "Monitoring Dokumen");
  assert.equal(
    await recordCount(),
    3,
    "Admin monitors three real stored documents",
  );
  await page
    .locator("main.documents-page article.dr-record")
    .first()
    .getByRole("button")
    .click();
  await page
    .getByRole("heading", { name: "Berita acara dan dokumen pemeriksaan" })
    .waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Simpan versi draft", exact: true })
      .count(),
    0,
  );
  assert.equal(
    await page
      .getByRole("button", { name: "Ajukan pemeriksaan BA", exact: true })
      .count(),
    0,
  );
  assert.equal(
    await page
      .getByRole("button", { name: "Minta revisi BA", exact: true })
      .count(),
    0,
  );
  results.push(
    "Admin: monitors existing documents without draft or review actions",
  );

  phase = "all role workspaces";
  for(const [roleIndex, actor] of [PROVIDER,BALAI,DIRECTORATE,ADMIN].entries()) {
    await page.setViewportSize({width:1440,height:950});
    await role(actor);
    const menu = page.locator(".nav-module-button").filter({hasText:"Dokumen Mutu"});
    if(await menu.getAttribute("aria-expanded")!=="true") await menu.click();
    for(const [index,item] of documentNavigation(actor).entries()) {
      phase = `workspace ${actor}: ${item.label}`;
      if(await menu.getAttribute("aria-expanded")!=="true") await menu.click();
      await menu.locator("..").getByRole("button",{name:item.label,exact:true}).click();
      await page.locator("main.documents-page").getByRole("heading",{name:item.label,exact:true}).waitFor();
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false);
      const metrics = page.locator("main.documents-page .dm-metrics");
      if (await metrics.count()) {
        const cards = await metrics.evaluate(node => {
          const style = getComputedStyle(node);
          return {gap: parseFloat(style.columnGap), border: parseFloat(style.borderTopWidth), cards: Array.from(node.querySelectorAll(":scope > .b-metric"), item => ({radius: parseFloat(getComputedStyle(item).borderTopLeftRadius), border: parseFloat(getComputedStyle(item).borderTopWidth), rect:item.getBoundingClientRect().toJSON()}))};
        });
        assert.equal(cards.cards.length,3, `${item.label}: KPI count`);
        assert.ok(cards.gap >= 8 && cards.border === 0, `${item.label}: separate KPI cards`);
        assert.ok(cards.cards.every(card=>card.radius >= 6 && card.border > 0), `${item.label}: shared rounded card style`);
        assert.ok(cards.cards.every((card,i)=>i===0 || card.rect.left>=cards.cards[i-1].rect.right+7),`${item.label}: desktop KPI spacing`);
      }
      await page.screenshot({path:`${output}/role-${roleIndex}-menu-${index}-1440.png`,animations:"disabled"});
      await page.setViewportSize({width:390,height:844});
      await goto(item.tab);
      await page.locator("main.documents-page").getByRole("heading",{name:item.label,exact:true}).waitFor();
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false,`${item.label} overflow at 390px`);
      await page.screenshot({path:`${output}/role-${roleIndex}-menu-${index}-390.png`,animations:"disabled"});
      await page.setViewportSize({width:1440,height:950});
    }
  }
  results.push("All 12 role menus resolve to their own workspace, desktop and mobile screenshots saved");

  phase = "layout, integrity";
  await role(PROVIDER, "Tugas Dokumen");
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth + 2,
    ),
    false,
    "Document list must not overflow mobile viewport",
  );
  const final = await seedRead();
  for (const [key, value] of Object.entries(seededRecords))
    assert.equal(
      final[key],
      JSON.stringify(value),
      "Navigation and previews must not mutate seeded BA history",
    );
  assert.equal(
    final["jala-ba-draft-v1:legacy-protected"],
    '{"nomor":"ARSIP-TETAP"}',
  );
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),legacyInternalKey),legacyInternalValue,"Old notes remain unchanged");
  phase = "scoped activity and receipt picker";
  // Additional fixture after the original history-integrity checks. No operational data.
  let scopedState:OperationalWorkflowState = {...structuredClone(state),role:BALAI};
  const sourceRecord = scopedState.dailyRecords.find(r=>r.state==='Tercatat' && r.surveyType==='IRI')!;
  assert.ok(sourceRecord);
  const firstActivity:BaIdentity = {...id('bertahap',0,1),activityRef:'uji_kegiatan_1'};
  const secondActivity:BaIdentity = {...id('bertahap',0,1),activityRef:'uji_kegiatan_2'};
  for (const identity of [firstActivity,secondActivity]) scopedState=appendScopedEvidence(scopedState,{identity,reference:identity.activityRef!,recordIds:[sourceRecord.id],volume:'',unit:'',note:'Bukti kegiatan uji browser',decision:'Sesuai'});
  scopedState.acceptance.partialReceipts.push('BA penerimaan T2','BA penerimaan T3');
  const t2:BaIdentity={...id('penerimaan',0,1),acceptanceScope:'T2'};
  const t3:BaIdentity={...id('penerimaan',0,1),acceptanceScope:'T3'};
  for(const identity of [t2,t3]) scopedState=appendScopedEvidence(scopedState,{identity,reference:`BA penerimaan ${identity.acceptanceScope}`,recordIds:[sourceRecord.id],volume:'1',unit:scopedVolumeRules.IRI.unit,note:'Bukti penerimaan uji browser'});
  await page.evaluate(({key,state})=>{ const stored=JSON.parse(localStorage.getItem(key)!);stored.packages[state.project.id]=state;localStorage.setItem(key,JSON.stringify(stored)); },{key:PACKAGE_STORE_KEY,state:scopedState});
  await page.setViewportSize({width:1440,height:950});
  await role(PROVIDER,'Siapkan BA');
  await page.getByLabel('Jenis dokumen BA',{exact:true}).selectOption('bertahap:1');
  await page.getByLabel('Survei pilihan BA',{exact:true}).selectOption('IRI');
  await page.getByLabel('Cakupan BA',{exact:true}).selectOption(baKey(secondActivity));
  await page.getByRole('button',{name:'Mulai siapkan BA',exact:true}).click();
  await page.getByRole('heading',{name:'Berita acara dan dokumen pemeriksaan'}).waitFor();
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('jala-ba-navigation-v2')!).activityRef),secondActivity.activityRef);
  await page.getByText('Ganti konteks dokumen',{exact:true}).click();
  assert.equal(await page.getByLabel('Cakupan BA',{exact:true}).inputValue(),baKey(secondActivity));
  await page.getByLabel('Cakupan BA',{exact:true}).selectOption(baKey(firstActivity));
  await page.getByRole('button',{name:'Data sumber',exact:true}).click();
  await page.getByRole('heading',{name:'Bukti kegiatan',exact:true}).waitFor();
  await page.getByText(/uji_kegiatan_1 · 1 rekaman/).waitFor();
  await page.screenshot({path:`${output}/scoped-activity-source.png`,animations:'disabled'});
  await role(BALAI,'Siapkan BA');
  await page.getByLabel('Jenis dokumen BA',{exact:true}).selectOption('penerimaan:1');
  await page.getByLabel('Survei pilihan BA',{exact:true}).selectOption('IRI');
  await page.getByLabel('Cakupan BA',{exact:true}).selectOption(baKey(t3));
  await page.getByRole('button',{name:'Mulai siapkan BA',exact:true}).click();
  await page.getByRole('heading',{name:'Berita acara dan dokumen pemeriksaan'}).waitFor();
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('jala-ba-navigation-v2')!).acceptanceScope),'T3');
  await page.getByText('Ganti konteks dokumen',{exact:true}).click();
  assert.equal(await page.getByLabel('Cakupan BA',{exact:true}).inputValue(),baKey(t3));
  await page.getByRole('button',{name:'Data sumber',exact:true}).click();
  await page.getByText(/BA penerimaan T3 · 1 rekaman/).waitFor();
  await page.screenshot({path:`${output}/scoped-receipt-source.png`,animations:'disabled'});
  results.push('Scoped picker and editor retain exact activity or receipt identity and show its recorded evidence');
  assert.deepEqual(errors, [], "Browser should have no uncaught page errors");
  results.push(
    "390px list has no page overflow; document versions and legacy data remain unchanged; no browser errors",
  );
  completed = true;
  await context.close();
  console.log(
    `DOCUMENTS E2E: PASS (${results.length}/${results.length} scenario groups)`,
  );
  results.forEach((r, i) => console.log(`  PASS ${i + 1}. ${r}`));
} catch (error) {
  console.error(`DOCUMENTS E2E FAIL at: ${phase}`);
  console.error(error);
  throw error;
} finally {
  fs.writeFileSync(
    output + "/results.json",
    JSON.stringify(
      {
        completed,
        phase,
        results,
        errors,
        classification: completed ? "PASS" : "FAIL",
      },
      null,
      2,
    ),
  );
  await browser?.close();
  await server.close();
}
