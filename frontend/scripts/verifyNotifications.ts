import { openAccountMenu, openFilterPanels } from "./filterInteractions";
import { createServer } from "vite";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import assert from "node:assert/strict";
import { INITIAL_WORKFLOW, type WorkflowRole } from "../src/workflow/model";
import { notificationManualFixture } from "./notificationManualFixture";
import { createDemoWorkflow } from "../src/workflow/demoScenario";
import { PACKAGE_STORE_KEY } from "../src/workflow/packageStore";
import {
  emptyConfig,
  PROVIDER,
  BALAI,
  CENTRE,
} from "../src/workflow/notifications/notificationEvents";
import { auditReadyFixture } from "../src/workflow/testing/auditReadyFixture";
import { auditPackagePrepared } from "../src/workflow/auditReviewEligibility";
import { sourceObligations } from "../src/workflow/notifications/notificationSchedule";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const output =
  process.env.TEST_ARTIFACTS ||
  fileURLToPath(new URL("../test-artifacts/notifications", import.meta.url));
fs.mkdirSync(output + "/screenshots", { recursive: true });
const port = Number(process.env.TEST_PORT || 5173),
  baseUrl = `http://127.0.0.1:${port}`;
process.env.VITE_NOTIFICATION_DEMO = "true"; // Only this isolated development browser server.
const server = await createServer({
  configFile: fileURLToPath(new URL("../vite.config.ts", import.meta.url)),
  server: { host: "127.0.0.1", port, strictPort: true },
});
await server.listen();
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM_EXECUTABLE,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const roles: WorkflowRole[] = [PROVIDER, BALAI, CENTRE, "Admin"],
  results: any[] = [],
  errors: string[] = [],
  externalWarnings: string[] = [];
const s = structuredClone(INITIAL_WORKFLOW);
s.project.id = "NOTIF-TEST-A";
s.project.packageName = "Paket uji integrasi notifikasi";
s.project.balai = "Balai Pengujian";
s.project.surveyTypes = ["IRI"];
s.project.surveyStartDate = "2026-11-01";
s.project.surveyEndDate = "2026-11-28";
s.project.preparation.reportApproval = "Draft";
s.productionApproval = "Draft";
s.cycleHistory = {};
s.activeCyclePeriod = 1;
s.cycle.periodCompleted = false;
s.cycle.userReview = "Belum Diperiksa";
s.submission.validationStatus = "VALID";
s.audits[0].status = "Lulus";
s.audits[0].requiresReview = false;
s.audits[1].status = "Dalam Review";
s.audits[1].requiresReview = false;
s.audits[2].status = "Belum Dimulai";
const c = structuredClone(createDemoWorkflow("verval-finding").corrections[0]);
c.id = "NOTIF-CASE";
c.status = "Menunggu Persetujuan";
c.approval = "Belum Diajukan";
s.corrections = [c];
const cfg = emptyConfig();
cfg.members = roles.map((role, i) => ({
  id: `actual-test-${i}`,
  name: `Pengguna pengujian ${i}`,
  role,
  active: true,
  assignments: [
    {
      packageId: s.project.id,
      balai: s.project.balai,
      duties: (i === 0
        ? ["lead"]
        : i === 1
          ? ["review", "audit", "supervise"]
          : i === 2
            ? ["audit", "supervise"]
            : ["administration"]) as any,
    },
  ],
}));
cfg.bindings = Object.fromEntries(
  cfg.members.map((m) => [`local:${m.role}`, m.id]),
);
cfg.caseOwners = { [`${s.project.id}:${c.id}`]: "actual-test-0" };
const o = sourceObligations(s).find((o) => o.kind === "cycle14")!;
cfg.confirmedDates[o.id] = {
  date: o.dueDate,
  reference: "Tanggal pengujian terisolasi, bukan jadwal operasional",
};
cfg.appointments = [
  {
    id: "inspection",
    packageId: s.project.id,
    title: "Agenda pemeriksaan terisolasi",
    date: o.dueDate,
    role: BALAI,
    duty: "review",
    reference: "Penugasan uji",
    target: {
      module: "workflow",
      packageId: s.project.id,
      selection: "/verification:Verval 14 hari",
      period: 1,
    },
  },
  {
    id: "audit",
    packageId: s.project.id,
    title: "Agenda audit terisolasi",
    date: o.dueDate,
    role: CENTRE,
    duty: "audit",
    reference: "Penugasan uji",
    target: {
      module: "workflow",
      packageId: s.project.id,
      selection: "/verification:Audit tingkat 1–3",
      auditLevel: 3,
    },
  },
];
async function noOverflow(page: any, label: string) {
  const bad = await page.evaluate(
    () => document.documentElement.scrollWidth > innerWidth + 2,
  );
  if (bad) {
    await page.screenshot({ path: output + "/overflow.png", fullPage: true });
    fs.writeFileSync(
      output + "/overflow.json",
      JSON.stringify(
        await page.locator("body *").evaluateAll((els: any[]) =>
          els
            .filter(
              (el) =>
                el.getBoundingClientRect().right > innerWidth + 2 &&
                el.getBoundingClientRect().width > 0,
            )
            .map((el) => ({
              tag: el.tagName,
              class: el.className,
              text: el.textContent?.slice(0, 60),
              right: el.getBoundingClientRect().right,
              width: el.getBoundingClientRect().width,
            })),
        ),
        null,
        2,
      ),
    );
  }
  assert.equal(bad, false, label);
}
try {
  for (let r = 0; r < roles.length; r++)
    for (const width of [1440, 360, 390]) {
      // The Direktorat scenario has independent, actually prepared audit data;
      // preparation/revision fixtures must not bypass audit gates.
      const fixture = r === 2 ? auditReadyFixture() : structuredClone(s);
      const config = structuredClone(cfg);
      if (r === 2) {
        fixture.project = {...fixture.project, id:s.project.id, packageName:s.project.packageName, balai:s.project.balai, surveyTypes:s.project.surveyTypes, surveyStartDate:s.project.surveyStartDate,surveyEndDate:s.project.surveyEndDate};
        fixture.submission.validationStatus = "VALID";
        fixture.audits[0].status = "Lulus";
        fixture.audits[0].requiresReview = false;
        fixture.audits[1].status = "Dalam Review";
        fixture.audits[1].requiresReview = false;
        config.caseOwners = {};
        assert.ok(auditPackagePrepared(fixture), "Directorate fixture must pass actual audit readiness");
      }
      const context = await browser.newContext({
        viewport: { width, height: 960 },
      });
      await context.addInitScript(
        ({ state, config, role, key }: any) => {
          if (localStorage.getItem("notification-test-init")) return;
          state.role = role;
          localStorage.setItem(
            key,
            JSON.stringify({
              activeRole: role,
              activePackageId: state.project.id,
              packages: { [state.project.id]: state },
            }),
          );
          localStorage.setItem(
            "jala-local-assignments-v1",
            JSON.stringify(
              Object.fromEntries(
                Object.keys(config.bindings).map((k) => [
                  k,
                  [state.project.id],
                ]),
              ),
            ),
          );
          localStorage.setItem(
            "jala-notification-config-v1",
            JSON.stringify({ revision: 1, config }),
          );
          localStorage.setItem("jala-mutu-demo-session-v1", "active");
          localStorage.setItem("notification-test-init", "1");
        },
        { state: fixture, config, role: roles[r], key: PACKAGE_STORE_KEY },
      );
      const page = await context.newPage();
      page.setDefaultTimeout(15000);
      try {
        await page.clock.install({ time: new Date("2026-11-03T02:00:00Z") });
        page.on("pageerror", (e: any) =>
          errors.push(`${r}/${width}: ${e.message}`),
        );
        page.on("console", (msg: any) => {
          if (
            msg.type() === "error" &&
            /^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(
              msg.location().url,
            )
          ) {
            externalWarnings.push(msg.text() + " " + msg.location().url);
            return;
          }
          if (msg.type() === "error")
            errors.push(
              `${r}/${width}: ${msg.text()} ${JSON.stringify(msg.location())}`,
            );
        });
        await page.goto(baseUrl + "/notifications?testRoles=1", {waitUntil:"domcontentloaded", timeout:60000});
        await page.locator(".notif-page").waitFor({timeout:60000});
        await openFilterPanels(page);
        // Actual repository calls, not direct inbox seeding. App receives its real persisted-change events.
        await page.locator(".notif-page").waitFor({ timeout: 30000 });
        await page.evaluate(async () => {
          const repo = await import(
            "/src/workflow/repository/packageRepository.ts" as string
          );
          const st = JSON.parse(
            localStorage.getItem("jala-mutu-package-store-v3")!,
          );
          const x = st.packages["NOTIF-TEST-A"];
          if (x.role !== "Direktorat / Pusat") {
            x.project.preparation.reportApproval = "Diajukan";
            x.productionApproval = "Perlu Revisi";
            x.corrections[0].status = "Disetujui";
            x.corrections[0].approval = "Disetujui";
          }
          x.audits[1].status = "Lulus";
          repo.packageRepository.save(st);
          const ba = await import(
            "/src/workflow/ba/documentRepository.ts" as string
          );
          ba.documentRepository.addVersion(
            {
              packageId: x.project.id,
              kind: "duaMingguan",
              period: 1,
              survey: "IRI",
              auditLevel: 1,
            },
            {
              actor: "Penyedia Jasa / Ketua Tim",
              templateHash: "test",
              status: "submitted-local",
              fields: {},
            },
          );
        });
        // React workflow snapshot refreshes through the normal repository on reload; delivery remains stable.
        await page.reload({waitUntil:"domcontentloaded", timeout:60000});
        await page.locator(".notif-page").waitFor();
        await openFilterPanels(page);
        async function menu(label: string) {
          if (
            width < 800 &&
            !(await page
              .locator(".sidebar")
              .evaluate((el: any) => el.classList.contains("open")))
          )
            await page.locator(".mobile-toggle").click();
          const child = page.locator(".nav-child").filter({ hasText: label });
          if (!(await child.isVisible()))
            await page
              .locator(".nav-module-button")
              .filter({ hasText: "Notifikasi" })
              .click();
          await child.click();
        }
        if (r === 3) {
          await menu("Pengaturan Notifikasi");
          await page.locator(".notif-settings").waitFor();
          assert.equal(await page.locator(".notif-row").count(), 0);
          assert.equal(await page.locator(".notif-calendar").count(), 0);
          await page
            .getByRole("button", { name: "Simpan pengaturan", exact: true })
            .click();
          assert.equal(
            await page.evaluate(
              () =>
                JSON.parse(localStorage.getItem("jala-notification-config-v1")!)
                  .revision,
            ),
            2,
          );
          // Account creation was intentionally removed in CP06. Assert the
          // boundary and exercise invalid rule rejection instead of dead inputs.
          assert.equal(await page.getByLabel("ID petugas", {exact:true}).count(),0);
          assert.equal(await page.getByRole("button",{name:"Tambah petugas",exact:true}).count(),0);
          await page.getByRole("button",{name:"Tambah aturan",exact:true}).click();
          await page.getByLabel("Waktu (hari relatif terhadap tenggat)").fill("-1");
          await page.getByLabel("Penerima",{exact:true}).selectOption("actual-test-1");
          await page.getByLabel("Referensi penugasan dan waktu").fill("Referensi uji terisolasi");
          await page.getByRole("button",{name:"Simpan pengaturan",exact:true}).click();
          await page.getByText(/Eskalasi perlu pemicu, offset/).waitFor();
          assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("jala-notification-config-v1")!).revision),2);
          await page.getByLabel("Waktu (hari relatif terhadap tenggat)").fill("-7");
          await page.getByRole("button",{name:"Simpan pengaturan",exact:true}).click();
          await page.getByText("Pengaturan berhasil disimpan.",{exact:true}).waitFor();
          assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("jala-notification-config-v1")!).revision),3);
          assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem("jala-notification-config-v1")!).config.members),config.members);
          await page
            .getByRole("button", { name: "Muat ulang", exact: true })
            .click();
        } else {
          assert.ok(
            (await page.locator(".notif-row").count()) > 0,
            `role ${r} delivered inbox`,
          );
          assert.equal(await page.locator(".notif-page .tabs").count(), 0);
          assert.equal(
            await page.getByTestId("select-global-balai").count(),
            0,
          );
          assert.equal(
            await page.getByTestId("mobile-global-filters").count(),
            0,
          );
          const count = await page.locator(".notif-row").count();
          assert.equal(Number(await page.locator(".notif-stat-number").first().innerText()),await page.locator(".notif-row-unread").count(),"Unread KPI matches unfiltered active inbox");
          assert.equal(await page.locator(".notif-row-actions .notif-primary-btn").count(),0,"No duplicate navigation button");
          await page.reload({waitUntil:"domcontentloaded", timeout:60000});
          await page.locator(".notif-page").waitFor();
          await openFilterPanels(page);
          assert.equal(await page.locator(".notif-row").count(), count);
          await page
            .getByRole("button", { name: "Tandai semua dibaca", exact: true })
            .click();
          assert.equal(await page.locator(".notif-row-unread").count(), 0);
          await page.reload({waitUntil:"domcontentloaded", timeout:60000});
          await page.locator(".notif-page").waitFor();
          await openFilterPanels(page);
          assert.equal(await page.locator(".notif-row-unread").count(), 0);
          await page.getByRole("searchbox").fill("Tidak ada hasil xyz");
          assert.equal(await page.locator(".notif-row").count(), 0);
          await page.getByRole("searchbox").fill("");
          assert.equal(await page.locator(".notif-row").count(), count);
          await page.getByRole("button", { name: /^Filter/ }).click();
          await page.getByLabel("Mulai", { exact: true }).fill("2099-01-01");
          assert.equal(await page.locator(".notif-row").count(), 0);
          await page.getByLabel("Mulai", { exact: true }).fill("");
          await page
            .getByLabel("Pilih paket", { exact: true })
            .selectOption("NOTIF-TEST-A");
          assert.equal(await page.locator(".notif-row").count(), count);
          assert.equal(await page.locator(".notif-calendar").count(),0);
          await menu("Jadwal & pengingat");
          await page.locator(".notif-calendar").waitFor();
          await page.getByRole("button", { name: /2026-11-14, / }).click();
          assert.equal(
            await page.locator(".notif-agenda").count(),
            r === 0 ? 1 : r === 1 ? 2 : 1,
          );
          await page.getByRole("button", { name: "Bulan berikutnya" }).click();
          assert.match(
            await page.locator(".notif-calendar-nav").innerText(),
            /Desember/i,
          );
          await page.getByRole("button", { name: "Bulan sebelumnya" }).click();
          await page.getByRole("button", { name: /2026-11-14, / }).click();
          await menu(
            r === 0 ? "Perlu ditindaklanjuti" : "Menunggu pemeriksaan",
          );
          await page.locator(".notif-inbox h2").waitFor();
          assert.equal(await page.locator(".notif-calendar").count(),0);
          assert.ok((await page.locator(".notif-row").count()) > 0);
        }
        await noOverflow(page, `role ${r}/${width}`);
        await page.screenshot({
          path: `${output}/screenshots/role-${r}-${width}.png`,
          fullPage: true,
          animations: "disabled",
        });
        results.push({
          role: roles[r],
          width,
          status: "pass",
          checks:
            "real repository events, scope, read/reload, filter, calendar date/month, sidebar, overflow",
        });
        if (r !== 3) {
          const cards = page.locator(".notif-row");
          const target =
            r === 0
              ? cards.filter({ hasText: "NOTIF-CASE" }).first()
              : r === 1
                ? cards.filter({ hasText: "BA Dua Mingguan" }).first()
                : cards.filter({ hasText: "Audit tingkat 3" }).first();
          await target
            .getByRole("button", {
              name: "Lihat",
              exact: true,
            })
            .click();
          await page.waitForTimeout(400);
          assert.ok(!page.url().includes("/notifications"), `destination ${r}`);
          if (r === 0) {
            await page.locator(".case-detail-header").waitFor();
            assert.match(
              await page.locator(".case-detail-header").innerText(),
              /NOTIF-CASE/,
            );
          }
          if (r === 1) {
            assert.equal(
              await page.getByLabel("Format BA", { exact: true }).inputValue(),
              "duaMingguan",
            );
            assert.equal(
              await page
                .getByLabel("Jenis survei BA", { exact: true })
                .inputValue(),
              "IRI",
            );
            assert.equal(
              await page.getByLabel("Periode BA", { exact: true }).inputValue(),
              "1",
            );
          }
          if (r === 2) {
            await page.getByText("Pekerjaan saya · Audit Tingkat 3", { exact: true }).waitFor();
            assert.ok(await page.getByText("Kesiapan Pemeriksaan", { exact: true }).isVisible());
            assert.ok(await page.getByText("NOTIF-TEST-A", { exact: true }).isVisible());
          }
          await noOverflow(page, `destination ${r}/${width}`);
          results.push({
            role: roles[r],
            width,
            status: "pass",
            checks: "exact correction/BA/audit destination navigation",
          });
        }
      } catch (error) {
        errors.push(
          `${r}/${width}: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`,
        );
        fs.writeFileSync(
          `${output}/failure-${r}-${width}.txt`,
          await page.locator("body").innerText(),
        );
        fs.writeFileSync(
          `${output}/storage-${r}-${width}.json`,
          JSON.stringify(
            await page.evaluate(() =>
              Object.fromEntries(Object.entries(localStorage)),
            ),
            null,
            2,
          ),
        );
        await page
          .screenshot({
            path: `${output}/failure-${r}-${width}.png`,
            timeout: 5000,
          })
          .catch(() => {});
      } finally {
        await context.close();
      }
    }
  // Exercise the real H+0 inbox → queue → correction pages across role changes.
  // The fixture is confined to a fresh context, never the operating browser.
  const journeyContext=await browser.newContext({viewport:{width:1440,height:960}});
  const journey=await journeyContext.newPage();
  try {
    const demo=structuredClone(INITIAL_WORKFLOW);
    demo.project.id="PAKET-DEMO-001";
    demo.project.packageName="Paket data uji Notifikasi";
    demo.role=PROVIDER;
    demo.corrections=[];
    await journeyContext.addInitScript(({state,key,role}:any)=>{
      if(localStorage.getItem("h0-browser-init"))return;
      localStorage.setItem(key,JSON.stringify({activeRole:role,activePackageId:state.project.id,packages:{[state.project.id]:state}}));
      localStorage.setItem("jala-mutu-demo-session-v1","active");
      localStorage.setItem("h0-browser-init","1");
    },{state:demo,key:PACKAGE_STORE_KEY,role:PROVIDER});
    journey.setDefaultTimeout(15000);
    journey.on("pageerror",e=>errors.push(`H+0: ${e.message}`));
    const inbox=async()=>{await journey.goto(baseUrl+"/notifications?testRoles=1&tab=Semua");await journey.locator(".notif-page").waitFor();await openFilterPanels(journey);};
    const queue=async()=>{await journey.goto(baseUrl+"/notifications?testRoles=1&tab=Tugas");await journey.locator(".notif-inbox").waitFor();};
    const role=async(next:WorkflowRole)=>{
      await openAccountMenu(journey);
      await journey.getByTestId("button-switch-role").click();
      await journey.goto(baseUrl+"/?testRoles=1");
      await journey.getByTestId(`button-enter-role-${next.toLowerCase().replace(/[^a-z0-9]+/g,"-")}`).click();
      await journey.locator(".topbar").waitFor();
    };
    const record=()=>journey.getByRole("region",{name:"Keterlambatan termin",exact:true});
    const row=()=>journey.locator(".notif-row").filter({has:journey.getByRole("heading",{name:"Keterlambatan termin",exact:true})});
    const ledger=()=>journey.evaluate(()=>JSON.parse(localStorage.getItem("jala-mutu:demo:overdue:v1")!));
    async function act(button:string,field:string,status:string,reference=false){
      await queue();await row().getByRole("button",{name:"Lihat",exact:true}).click();
      await record().getByRole("button",{name:button,exact:true}).click();
      await record().getByLabel(field,{exact:true}).fill(`Catatan uji ${button}`);
      const save=record().getByRole("button",{name:"Simpan",exact:true});
      if(reference){assert.equal(await save.isEnabled(),false,"Evidence required");await record().getByLabel("Referensi bukti",{exact:true}).fill(`BUKTI-${button}`);}
      await save.click();
      await journey.waitForFunction(expected=>JSON.parse(localStorage.getItem("jala-mutu:demo:overdue:v1")!).cases[0].status===expected,status);
      await noOverflow(journey,`H+0 ${button}`);
      await journey.screenshot({path:`${output}/screenshots/h0-${button.replace(/[^a-z0-9]+/gi,"-")}.png`,fullPage:true});
    }
    await inbox();
    const opened=journey.locator(".notif-row").filter({hasText:"Kasus keterlambatan dibuka"});
    await opened.getByRole("button",{name:"Tandai dibaca",exact:true}).click();
    await queue();await row().waitFor(); // Reading never completes the task.
    await act("Ajukan usulan","Usulan tindakan","Menunggu Persetujuan");
    await role(BALAI);await inbox();await journey.getByRole("heading",{name:"Usulan tindakan diajukan",exact:true}).waitFor();
    await act("Kembalikan","Alasan pengembalian","Terbuka");
    await role(PROVIDER);await act("Ajukan usulan","Usulan tindakan","Menunggu Persetujuan");
    await role(BALAI);await act("Setujui","Catatan persetujuan","Disetujui");
    await role(PROVIDER);await act("Serahkan hasil","Hasil tindakan","Dilaksanakan",true);
    await role(BALAI);await act("Verifikasi gagal","Alasan verifikasi gagal","Verifikasi Ulang",true);
    await role(PROVIDER);await act("Ajukan usulan","Usulan tindakan","Menunggu Persetujuan");
    await role(BALAI);await act("Setujui","Catatan persetujuan","Disetujui");
    await role(PROVIDER);await act("Serahkan hasil","Hasil tindakan","Dilaksanakan",true);
    await role(BALAI);await act("Verifikasi lulus","Hasil pemeriksaan","Verifikasi Ulang",true);
    await act("Tutup kasus","Catatan penutupan","Ditutup");
    await queue();assert.equal(await row().count(),0);
    await journey.goto(baseUrl+"/actions?testRoles=1&tab=Riwayat");await record().waitFor();
    await record().getByText("Riwayat tindakan",{exact:true}).click();
    assert.match(await record().innerText(),/Referensi: BUKTI-Verifikasi lulus/);
    await journey.reload();await record().waitFor();
    const saved=await ledger();assert.equal(saved.cases.length,1);assert.equal(saved.receipts.length,1);assert.equal(saved.cases[0].status,"Ditutup");assert.equal(saved.cases[0].history.length,11);
    const contamination=await journey.evaluate(()=>{
      const inbox=JSON.parse(localStorage.getItem("jala-notifications-v1")||'{"records":[]}');
      const packages=JSON.parse(localStorage.getItem("jala-mutu-package-store-v3")||'{"packages":{}}');
      return inbox.records.some((n:any)=>n.packageId.startsWith("PAKET-DEMO-"))||Object.values(packages.packages).some((p:any)=>p.corrections.some((c:any)=>String(c.id).startsWith("H0:")));
    });
    assert.equal(contamination,false,"Dummy H+0 must not enter operational ledger");
    await journey.screenshot({path:`${output}/screenshots/h0-riwayat.png`,fullPage:true});
    results.push({status:"pass",checks:"H+0 real inbox, read vs task, return, resubmit, evidence, failed verification, closure, reload, isolation"});
  } catch(error){
    errors.push(`H+0 journey: ${error instanceof Error?error.stack??error.message:String(error)}`);
    await journey.screenshot({path:`${output}/screenshots/h0-failure.png`,timeout:5000}).catch(()=>{});
  } finally {await journeyContext.close();}
  // Exercise both clarification response routes in the actual application.
  // The requests are established by the source workflow fixture, never fake inbox rows.
  const clarificationContext=await browser.newContext({viewport:{width:1440,height:960}});
  const clarificationPage=await clarificationContext.newPage();
  try {
    const fixture=notificationManualFixture();
    await clarificationContext.addInitScript(({data,key})=>{
      if(localStorage.getItem('clarification-browser-init'))return;
      localStorage.setItem(key,JSON.stringify(data.before));
      localStorage.setItem('jala-local-assignments-v1',JSON.stringify(data.assignments));
      localStorage.setItem('jala-notification-config-v1',JSON.stringify({revision:1,config:data.config}));
      localStorage.setItem('jala-mutu-demo-session-v1','active');
      localStorage.setItem('clarification-browser-init','1');
    },{data:fixture,key:PACKAGE_STORE_KEY});
    clarificationPage.on('pageerror',e=>errors.push(`Clarification: ${e.message}`));
    clarificationPage.setDefaultTimeout(15000);
    const go=async(path:string)=>clarificationPage.goto(baseUrl+path,{waitUntil:'domcontentloaded',timeout:60000});
    await go('/notifications?testRoles=1');
    await clarificationPage.locator('.notif-page').waitFor();
    await clarificationPage.evaluate(async data=>{
      const {packageRepository}=await import('/src/workflow/repository/packageRepository.ts' as string);
      const loaded=packageRepository.load();
      packageRepository.save({...loaded,packages:{...loaded.packages,...data.store.packages}});
    },fixture);
    const queue=async()=>{await go('/notifications?testRoles=1&tab=Tugas');await clarificationPage.locator('.notif-inbox').waitFor();};
    const switchRole=async(next:WorkflowRole)=>{
      await openAccountMenu(clarificationPage);await clarificationPage.getByTestId('button-switch-role').click();
      await go('/?testRoles=1');await clarificationPage.getByTestId(`button-enter-role-${next.toLowerCase().replace(/[^a-z0-9]+/g,'-')}`).click();await clarificationPage.locator('.topbar').waitFor();
    };
    for(const level of [2,3] as const){
      // Starts as Penyedia; after level 2 review switches to Balai, who responds to level 3.
      await queue();
      const title=`Tanggapi klarifikasi audit tingkat ${level}`;
      const replyRow=clarificationPage.locator('.notif-row').filter({has:clarificationPage.getByRole('heading',{name:title,exact:true})});
      await replyRow.getByRole('button',{name:'Lihat',exact:true}).click();
      const response=clarificationPage.getByLabel('Tanggapan klarifikasi',{exact:true});
      await response.waitFor();await response.fill(`Tanggapan audit ${level}`);
      await clarificationPage.getByLabel('Referensi bukti klarifikasi',{exact:true}).fill(`REF-AUDIT-${level}`);
      await clarificationPage.getByRole('button',{name:'Kirim tanggapan',exact:true}).click();
      const packageId=`NOTIF-UJI-KLARIFIKASI-${level}`;
      await clarificationPage.waitForFunction(({key,packageId,level})=>{
        const audit=JSON.parse(localStorage.getItem(key)||'{}').packages?.[packageId]?.audits?.[level-1];
        return audit?.status==='Klarifikasi'&&audit.clarifications?.at(-1)?.response?.reference===`REF-AUDIT-${level}`;
      },{key:PACKAGE_STORE_KEY,packageId,level});
      await queue();assert.equal(await replyRow.count(),0,'Respondent work completed');
      await switchRole(level===2?BALAI:CENTRE);await queue();
      const review=clarificationPage.locator('.notif-row').filter({has:clarificationPage.getByRole('heading',{name:`Tinjau klarifikasi audit tingkat ${level}`,exact:true})});
      await review.getByRole('button',{name:'Lihat',exact:true}).click();
      await clarificationPage.getByText(`REF-AUDIT-${level}`,{exact:true}).waitFor();
      await clarificationPage.getByRole('button',{name:'Tinjau keputusan audit',exact:true}).waitFor();
      assert.equal(await clarificationPage.getByRole('button',{name:'Kirim tanggapan',exact:true}).count(),0);
      await noOverflow(clarificationPage,`Klarifikasi Audit ${level}`);
      await clarificationPage.screenshot({path:`${output}/screenshots/clarification-${level}.png`,fullPage:true});
      results.push({status:'pass',checks:`Audit ${level}: response through queue, evidence persisted, review transferred to authorized auditor`});
    }
  }catch(error){
    errors.push(`Clarification journey: ${error instanceof Error?error.stack??error.message:String(error)}`);
    await clarificationPage.screenshot({path:`${output}/screenshots/clarification-failure.png`,timeout:5000}).catch(()=>{});
  }finally{await clarificationContext.close();}
  assert.deepEqual(errors, [], "runtime/console errors");
} finally {
  fs.writeFileSync(
    output + "/results.json",
    JSON.stringify({ results, errors, externalWarnings }, null, 2),
  );
  await browser.close();
  await server.close();
}
console.log(
  JSON.stringify(
    {
      passed: results.length,
      errors,
      externalFontFailures: externalWarnings.length,
    },
    null,
    2,
  ),
);
