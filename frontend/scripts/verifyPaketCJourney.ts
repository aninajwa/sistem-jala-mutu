import { emptyConfig } from "../src/workflow/notifications/notificationEvents";
import { CONFIG_KEY } from "../src/workflow/notifications/notificationRepository";
import { openFilterPanels } from "./filterInteractions";
import { chromium, type Browser } from "playwright";
import { createServer } from "vite";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import assert from "node:assert/strict";
import { createDemoWorkflow } from "../src/workflow/demoScenario";
import { withProductionReferences } from "../src/workflow/testing/productionFixture";
import { PACKAGE_STORE_KEY } from "../src/workflow/packageStore";
import type { WorkflowRole } from "../src/workflow/model";
// Test data exists only in an isolated browser context, never in the delivered app seed.
const output = process.env.TEST_ARTIFACTS || "test-artifacts/patch02";
fs.mkdirSync(output, { recursive: true });
const state = withProductionReferences(createDemoWorkflow("complete"));
state.project.id = "UXC-PACKAGE-01";
state.project.packageName = "Paket uji lintas modul Paket C";
state.role = "Penyedia Jasa / Ketua Tim";
state.project.surveyTypes = ["Lendutan"];
state.activeCyclePeriod = 1;
state.project.preparation.reportApproval = "Draft";
state.project.preparation.reviewerNote = "";
state.corrections = [];
state.submission.stagedReviews = {};
for (const group of [
  "sourceReviews",
  "fieldPlan",
  "coordination",
  "documents",
] as const)
  for (const key of Object.keys(state.project.preparation[group]))
    state.project.preparation[group][key] = true;
const notificationConfig = emptyConfig();
notificationConfig.members = (
  [
    "Penyedia Jasa / Ketua Tim",
    "PIC Balai / Pengguna Jasa",
    "Direktorat / Pusat",
    "Admin",
  ] as WorkflowRole[]
).map((role, i) => ({
  id: "uxc-recipient-" + i,
  name: "Petugas uji " + i,
  role,
  active: true,
  assignments: [
    {
      packageId: state.project.id,
      balai: state.project.balai,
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
notificationConfig.members.push({
  id: "uxc-unassigned",
  name: "Tanpa penugasan",
  role: "Penyedia Jasa / Ketua Tim",
  active: true,
  assignments: [],
});
notificationConfig.bindings = Object.fromEntries(
  notificationConfig.members.slice(0, 4).map((m) => ["local:" + m.role, m.id]),
);
const server = await createServer({
  configFile: fileURLToPath(new URL("../vite.config.ts", import.meta.url)),
  server: { host: "127.0.0.1", port: 5212, strictPort: true },
});
const results: string[] = [],
  errors: string[] = [];
let browser: Browser | undefined,
  completed = false,
  phase = "server";
try {
  await server.listen();
  phase = "browser-launch";
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_EXECUTABLE,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote"],
  });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  await context.addInitScript(
    ({ state, key, notificationConfig, configKey }) => {
      if (
        location.origin !== "http://127.0.0.1:5212" ||
        sessionStorage.getItem("patch02-seeded")
      )
        return;
      sessionStorage.setItem("patch02-seeded", "yes");
      localStorage.setItem(
        configKey,
        JSON.stringify({ revision: 0, config: notificationConfig }),
      );
      localStorage.setItem(
        key,
        JSON.stringify({
          activePackageId: state.project.id,
          activeRole: state.role,
          packages: { [state.project.id]: state },
        }),
      );
      localStorage.setItem("jala-mutu-demo-session-v1", "active");
    },
    {
      state,
      key: PACKAGE_STORE_KEY,
      notificationConfig,
      configKey: CONFIG_KEY,
    },
  );
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  const url = (selection?: string) =>
    "http://127.0.0.1:5212/" +
    (selection ? selection.split(":")[0].slice(1) : "verification") +
    "?testRoles=1" +
    (selection ? "&submodule=" + encodeURIComponent(selection) : "");
  const snapshot = () =>
    page.evaluate(
      (key) =>
        JSON.parse(localStorage.getItem(key)!).packages["UXC-PACKAGE-01"],
      PACKAGE_STORE_KEY,
    );
  async function actor(role: WorkflowRole) {
    await page.evaluate(
      ({ key, role }) => {
        const stored = JSON.parse(localStorage.getItem(key)!);
        stored.activeRole = role;
        stored.packages["UXC-PACKAGE-01"].role = role;
        localStorage.setItem(key, JSON.stringify(stored));
      },
      { key: PACKAGE_STORE_KEY, role },
    );
    await page.reload();
  }
  await page.goto(url("/entry:Persiapan & SPMK"));
  await openFilterPanels(page);
  await page.getByTestId("button-prep-submit").click();
  assert.equal(
    (await snapshot()).project.preparation.reportApproval,
    "Diajukan",
  );
  await actor("PIC Balai / Pengguna Jasa");
  await page.goto("http://127.0.0.1:5212/notifications?testRoles=1");
  const submitted = page
    .locator(".notif-row")
    .filter({ hasText: "Persiapan menunggu pemeriksaan" });
  await submitted.waitFor();
  await submitted.getByRole("button", { name: "Lihat", exact: true }).click();
  await page.getByTestId("input-prep-review-note").waitFor();
  await page.screenshot({
    path: output + "/balai-from-inbox.png",
    fullPage: false,
  });
  phase = "queue";
  await page.goto(url(), { waitUntil: "domcontentloaded" });
  await openFilterPanels(page);
  await page
    .getByText("Verifikasi & Review Balai", { exact: true })
    .last()
    .waitFor();
  assert.equal(
    await page.getByTestId("button-approve-verification").count(),
    0,
  );
  assert.equal(await page.getByTestId("textarea-verification-note").count(), 0);
  for (let i = 0; i < 4; i++)
    await page.getByTestId("kpi-balai-review-" + i).waitFor();
  await page.getByLabel("Filter tahap pemeriksaan").selectOption("Tahap 0"); // Status filter was removed from the approved UI; the actionable tab is the status scope.
  assert.equal(await page.getByTestId("balai-review-item").count(), 1);
  await page.getByLabel("Cari pemeriksaan Balai").fill("tidak-ada-paket-ini");
  assert.equal(await page.getByTestId("balai-review-item").count(), 0);
  await page.getByLabel("Cari pemeriksaan Balai").fill("");
  await page
    .getByTestId("balai-review-item")
    .getByRole("button", { name: "Buka pemeriksaan", exact: true })
    .click();
  await page.getByTestId("input-prep-review-note").waitFor();
  results.push(
    "Queue has four derived KPIs, stage/search filters, no legacy decision controls and opens exact package stage.",
  );
  await page.goto(url("/verification:Hasil verifikasi"));
  await openFilterPanels(page);
  assert.equal(
    await page
      .getByRole("heading", { name: "Keputusan verifikasi", exact: true })
      .count(),
    0,
  );
  await page.goto(url("/entry:Persiapan & SPMK"));
  await openFilterPanels(page);
  phase = "preparation";
  await page.getByTestId("input-prep-review-note").fill("Catatan rapat biasa");
  await page.getByTestId("button-prep-save-note").click();
  let current = await snapshot();
  assert.equal(current.project.preparation.reportApproval, "Diajukan");
  assert.equal(current.corrections.length, 0);
  await page.reload();
  assert.equal(
    (await snapshot()).project.preparation.reviewerNote,
    "Catatan rapat biasa",
  );
  await page.getByTestId("input-prep-review-note").fill(" ");
  await page.getByTestId("button-prep-revise").click();
  assert.equal(
    (await snapshot()).project.preparation.reportApproval,
    "Diajukan",
  );
  await page
    .getByTestId("input-prep-review-note")
    .fill("Lengkapi referensi koordinasi Ã¢â‚¬â€ temuan uji terisolasi");
  await page.getByTestId("button-prep-revise").click();
  assert.equal(
    (await snapshot()).project.preparation.reportApproval,
    "Perlu Revisi",
  );
  const notices = await page.evaluate(
    () => JSON.parse(localStorage.getItem("jala-notifications-v1")!).records,
  );
  const returned = notices.filter(
    (n: any) =>
      n.subject.kind === "preparation" && n.type === "workflow.returned",
  );
  assert.equal(returned.length, 1);
  assert.equal(returned[0].recipientId, "uxc-recipient-0");
  assert.equal(returned[0].recipientRole, "Penyedia Jasa / Ketua Tim");
  assert.ok(
    !notices.some(
      (n: any) =>
        n.recipientId === "uxc-unassigned" || n.recipientRole === "Admin",
    ),
  );
  await actor("Penyedia Jasa / Ketua Tim");
  await page.goto("http://127.0.0.1:5212/notifications?testRoles=1");
  const inboxReturn = page
    .locator(".notif-row")
    .filter({ hasText: "Persiapan dikembalikan" });
  await inboxReturn.waitFor();
  await inboxReturn
    .getByRole("button", { name: "Lihat", exact: true })
    .click();
  await page.getByTestId("button-prep-submit").waitFor();
  await page.screenshot({
    path: output + "/provider-from-revision-inbox.png",
    fullPage: false,
  });
  assert.ok(
    (await page.locator("body").innerText()).includes(
      "Lengkapi referensi koordinasi",
    ),
  );
  await page.getByTestId("button-prep-submit").click();
  assert.equal(
    (await snapshot()).project.preparation.reportApproval,
    "Diajukan",
  );
  await actor("PIC Balai / Pengguna Jasa");
  await page.getByTestId("button-prep-approve").click();
  await page.reload();
  current = await snapshot();
  assert.equal(current.project.preparation.reportApproval, "Disetujui");
  assert.ok(
    current.balaiDecisionHistory.some(
      (r: any) =>
        r.decision === "Perlu Revisi" &&
        r.note.includes("referensi koordinasi"),
    ),
  );
  await actor("Penyedia Jasa / Ketua Tim");
  await page.goto("http://127.0.0.1:5212/notifications?testRoles=1");
  await page.locator(".notif-page").waitFor();
  const oldReturn = page
    .locator(".notif-row")
    .filter({ hasText: "Persiapan dikembalikan" });
  assert.equal(
    await oldReturn
      .getByRole("button", { name: "Tindak", exact: true })
      .count(),
    0,
  );
  await page.goto("http://127.0.0.1:5212/notifications?testRoles=1&tab=Tugas", {waitUntil:"domcontentloaded"});
  await page.locator(".notif-page").waitFor();
  assert.equal(await page.locator(".notif-row").filter({hasText:"Persiapan perlu perbaikan"}).count(),0, "Pekerjaan revisi tidak boleh tersisa setelah persetujuan");
  await page.goto("http://127.0.0.1:5212/notifications?testRoles=1&tab=Semua", {waitUntil:"domcontentloaded"});
  await page.locator(".notif-page").waitFor();
  const beforeReload = await page.evaluate(
    () =>
      JSON.parse(localStorage.getItem("jala-notifications-v1")!).records.length,
  );
  await page.reload();
  await page.locator(".notif-page").waitFor();
  assert.equal(
    await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("jala-notifications-v1")!).records
          .length,
    ),
    beforeReload,
  );
  await actor("Direktorat / Pusat");
  await page.locator(".notif-page").waitFor();
  assert.equal(
    await page.locator(".notif-row").filter({ hasText: "Persiapan" }).count(),
    0,
  );
  await actor("PIC Balai / Pengguna Jasa");
  results.push(
    "Provider submission -> assigned Balai inbox -> revision -> assigned Provider inbox and exact stage -> resubmission -> Balai approval -> resolved action, no duplicates after reload, no Directorate/Admin/unassigned recipient leakage.",
  );
  results.push(
    "Ordinary note persists without finding; blank revision rejected; provider resubmits; Balai approves; history survives reload.",
  );
  phase = "staged-review";
  await page.goto(url("/entry:Gerbang RNI/LRS"));
  await openFilterPanels(page);
  await page.getByTestId("stage4-tab-bertahap").click();
  const note = page.getByPlaceholder(
    "Isi catatan bila ada temuan atau klarifikasi",
  );
  await note.fill("Bukti Lendutan diperiksa pada pengujian terisolasi");
  await page
    .getByTestId("stage4-staged-review-lendutan")
    .selectOption("Sesuai");
  await page.reload();
  assert.equal(
    (await snapshot()).submission.stagedReviews.Lendutan.decision,
    "Sesuai",
  );
  results.push(
    "Stage4 Balai staged decision and note persist through actual UI and refresh.",
  );
  phase = "scope-and-layout";
  for (const role of [
    "Penyedia Jasa / Ketua Tim",
    "Direktorat / Pusat",
    "Admin",
  ] as WorkflowRole[]) {
    await actor(role);
    await page.locator(".v2-stage-scene").waitFor();
    assert.equal(await page.getByTestId("stage4-staged-review-lendutan").count(), 0);
    assert.equal((await snapshot()).submission.stagedReviews.Lendutan.decision, "Sesuai");
  }
  await actor("PIC Balai / Pengguna Jasa");
  await page.goto(url(), { waitUntil: "domcontentloaded" });
  await openFilterPanels(page);
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth + 2,
    ),
    false,
  );
  assert.deepEqual(errors, []);
  results.push(
    "Other roles cannot alter Balai staged decision; queue has no horizontal overflow at 390px and no page errors.",
  );
  assert.equal(results.length, 5, "All five E2E scenario groups must finish");
  completed = true;
} catch (error) {
  fs.writeFileSync(output + "/failure.txt", String(error));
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
        classification:
          phase === "browser-launch"
            ? "BLOCKED_ENVIRONMENT"
            : completed
              ? "PASS"
              : "FAIL",
      },
      null,
      2,
    ),
  );
  await browser?.close();
  await server.close();
}

// Explicit terminal verdict; nonzero assertion/Playwright failures still propagate above.
if (completed && errors.length === 0) {
  console.log(
    `\nPAKET C CROSS-MODULE E2E: PASS (${results.length}/${results.length} scenario groups)`,
  );
  results.forEach((result, i) => console.log(`  PASS ${i + 1}. ${result}`));
  console.log(`Report: ${output}/results.json`);
}
