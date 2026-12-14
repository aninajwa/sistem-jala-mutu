import { withCompleteDailyRecord } from '../src/workflow/testing/dailyRecordFixture';
import { lendutanOngoingResults } from '../src/workflow/sourceTechnicalEvaluation';
import { CALIBRATION_REVIEW_SUBJECTS, calibrationSourceSignature } from "../src/workflow/calibrationReview";
import { sourceFormFixture } from "../src/workflow/testing/sourceFormFixture";
import { selectPeriodicTask } from "./sourceFormInteractions";
import { openFilterPanels } from "./filterInteractions";
import { chromium } from "playwright";
import { createServer } from "vite";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import assert from "node:assert/strict";
import { createDemoWorkflow } from "../src/workflow/demoScenario";
import { withProductionReferences } from "../src/workflow/testing/productionFixture";
import { PACKAGE_STORE_KEY } from "../src/workflow/packageStore";
import {
  sourceDocument,
  sourceDocumentKey,
} from "../src/workflow/sourceDocumentModel";
import {
  INTERNAL_PARAMETERS,
  JOINT_PARAMETERS,
  lendutanPeriodKey,
} from "../src/workflow/repository/lendutanPeriod";
const output = process.env.TEST_ARTIFACTS || "test-artifacts/closure";
fs.mkdirSync(output, { recursive: true });
const state = withProductionReferences(createDemoWorkflow("complete"));
state.project.surveyTypes = ["Lendutan"];
state.project.surveyStartDate = "2027-05-01";
state.project.surveyEndDate = "2027-05-28";
state.role = "Penyedia Jasa / Ketua Tim";
state.cycle.selectedTypes = ["Lendutan"];
state.cycle.surveyReviews = {};
state.cycle.userReview = "Belum Diperiksa";
state.cycle.certificateId = "";
state.cycle.periodCompleted = false;
state.cycleHistory = {};
state.activeCyclePeriod = 1;
state.corrections = [];
state.calibrations = [
  {
    ...state.calibrations[0],
    surveyType: "Lendutan",
    condition: "Baik",
    qualificationValid: true,
    trainingVerified: true,
    dueDate: "2099-01-01",
  },
];
state.calibrationChecklist.Lendutan = true;
state.dailyRecords = state.dailyRecords
  .filter(record => record.surveyType === "Lendutan")
  .map(record => withCompleteDailyRecord({ ...record, date: "2027-05-07" }));
const sourceAnswers = Object.fromEntries(["calibration", "consistency"].map(phase => {
  const doc = sourceDocument("Lendutan", phase)!;
  const answers = sourceFormFixture(doc, state.project);
  for (const result of lendutanOngoingResults(doc, answers)) {
    answers[`value:t${result.table}:r${result.row}:c${result.column + 1}`] = result.reason.includes("pengulangan") ? "3" : "2";
  }
  return [sourceDocumentKey(state.project.id, doc.id), JSON.stringify(answers)];
}));
const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
  getItem: (key: string) => sourceAnswers[key] ?? null,
} });
const approvedSection = {
  result: "Sesuai" as const, note: "Kalibrasi Lendutan telah diperiksa.",
  evidenceReference: "BA-KAL-LENDUTAN-UJI", reviewedAt: state.simulationDate,
  reviewer: "PIC Balai / Pengguna Jasa" as const,
  sourceSignature: calibrationSourceSignature(state, "Lendutan"),
};
state.calibrationReviews = { Lendutan: { ...approvedSection, subject: "Hasil kalibrasi",
  sections: Object.fromEntries(CALIBRATION_REVIEW_SUBJECTS.map(subject => [subject, approvedSection])),
} };
if (originalStorage) Object.defineProperty(globalThis, "localStorage", originalStorage);
else Reflect.deleteProperty(globalThis, "localStorage");
const server = await createServer({
  configFile: fileURLToPath(new URL("../vite.config.ts", import.meta.url)),
  server: { host: "127.0.0.1", port: 5176, strictPort: true },
});
await server.listen();
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_EXECUTABLE,
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote"],
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
});
await context.addInitScript(
  ({ state, key, sourceAnswers }) => {
    if (
      location.origin !== "http://127.0.0.1:5176" ||
      sessionStorage.getItem("seeded")
    )
      return;
    sessionStorage.setItem("seeded", "yes");
    localStorage.setItem(
      key,
      JSON.stringify({
        activePackageId: state.project.id,
        activeRole: state.role,
        packages: { [state.project.id]: state },
      }),
    );
    localStorage.setItem("jala-mutu-demo-session-v1", "active");
    for (const [key, value] of Object.entries(sourceAnswers)) localStorage.setItem(key, value);
  },
  {
    state,
    key: PACKAGE_STORE_KEY,
    sourceAnswers,
  },
);
const page = await context.newPage(),
  results: string[] = [],
  errors: string[] = [];
page.setDefaultTimeout(25_000);
page.setDefaultNavigationTimeout(60_000);
page.on("pageerror", (e) => errors.push(e.message));
let completed = false;
const url =
  "http://127.0.0.1:5176/verification?testRoles=1&submodule=" +
  encodeURIComponent("/verification:Verval 14 hari");
async function role(name: string) {
  await page.evaluate(
    ({ key, name, id }) => {
      const store = JSON.parse(localStorage.getItem(key)!);
      store.activeRole = name;
      store.packages[id].role = name;
      localStorage.setItem(key, JSON.stringify(store));
    },
    { key: PACKAGE_STORE_KEY, name, id: state.project.id },
  );
  await page.reload();
}
async function expand() {
  for (const detail of await page
    .locator(".lendutan-period-review details")
    .all())
    if ((await detail.getAttribute("open")) === null)
      await detail.locator(":scope>summary").click();
}
try {
  await page.goto(url);
  await openFilterPanels(page);
  await page.locator(".source-exact-checklist").waitFor();
  await selectPeriodicTask(page, "V&V Internal");
  await page.locator(".lendutan-period-review").waitFor();
  await expand();
  for (const name of [
    ...INTERNAL_PARAMETERS,
    "Data valid",
    "Data tidak valid",
    "Tindakan perbaikan",
    "Kesimpulan",
    "Rekomendasi",
  ])
    await page
      .getByLabel(`Lendutan ${name}`, { exact: true })
      .fill("Hasil diperiksa: " + name);
  let stored = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!),
    lendutanPeriodKey(state.project.id, "internal"),
  );
  assert.ok(stored.history.length >= 10);
  results.push(
    "Lendutan internal manual results use all Draft PP parameters and save history",
  );
  const area = page.locator(".lendutan-period-review .documents-area");
  const upload = area.getByRole("button", {
    name: "Unggah berkas",
    exact: true,
  });
  const chooserPromise = page.waitForEvent("filechooser");
  await upload.click();
  const chooser = await chooserPromise;
  await chooser.setFiles({
    name: "lendutan-bukti.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("BUKTI UJI TERISOLASI"),
  });
  await area.getByText("lendutan-bukti.txt", { exact: true }).waitFor();
  assert.equal(
    await area
      .getByLabel("Tambah dokumen dan lampiran", { exact: true })
      .isVisible(),
    false,
  );
  await page.reload();
  await selectPeriodicTask(page, "V&V Internal");
  const restored = area.getByText("lendutan-bukti.txt", { exact: true });
  await restored.waitFor({ state: "attached" });
  const summary = restored.locator("xpath=ancestor::details[not(@open)][1]/summary");
  if (await summary.count()) await summary.click();
  await restored.waitFor({ state: "visible" });
  await area
    .getByRole("button", { name: "Unduh", exact: true })
    .waitFor({ state: "visible" });
  await area.screenshot({ path: output + "/upload-control.png" });
  results.push(
    "Single upload button opens real file picker; blob and filename recover after refresh",
  );
  await selectPeriodicTask(page, "Penyerahan ke Balai");
  await page.locator(".stage3b-workspace summary").filter({ hasText: /^Pemeriksaan pelaksanaan/ }).click();
  const check = page.locator('input[data-testid^="check-cycle-protocol-"]').first();
  const row = check.locator("..");
  const inputBox = await check.boundingBox(), labelBox = await row.locator("span").first().boundingBox();
  assert.ok(inputBox && labelBox && labelBox.x - inputBox.x - inputBox.width < 20);
  await row.screenshot({ path: output + "/checkbox-spacing.png" });
  const submit = page.getByTestId("button-cycle-submit");
  assert.equal(await submit.isEnabled(), true, await page.locator(".stage3b-workspace").innerText());
  await submit.click();
  await role("PIC Balai / Pengguna Jasa");
  await selectPeriodicTask(page, "Pemeriksaan Bersama");
  await page.locator(".lendutan-period-review").waitFor();
  await expand();
  for (const name of [...JOINT_PARAMETERS, "Kesimpulan", "Rekomendasi"])
    await page
      .getByLabel(`Lendutan ${name}`, { exact: true })
      .fill("Diperiksa bersama");
  await page
    .getByLabel("Lendutan Total titik dalam periode", { exact: true })
    .fill("100");
  await page
    .getByLabel("Lendutan Jumlah titik sampel", { exact: true })
    .fill("0");
  await page
    .getByLabel("Lendutan Daftar / referensi titik sampel", { exact: true })
    .fill("DAFTAR-100-TITIK; SAMPLE-1-4");
  await selectPeriodicTask(page, "Keputusan & Tindak Lanjut");
  const decision = page.getByTestId("select-cycle-user-review");
  assert.equal(
    await decision.locator('option[value="Sesuai"]').isDisabled(),
    true,
  );
  await selectPeriodicTask(page, "Pemeriksaan Bersama");
  await page.getByLabel("Lendutan Jumlah titik sampel", { exact: true }).fill("4");
  await selectPeriodicTask(page, "Keputusan & Tindak Lanjut");
  assert.equal(
    await decision.locator('option[value="Sesuai"]').isDisabled(),
    false,
  );
  await selectPeriodicTask(page, "Pemeriksaan Bersama");
  const jointPanel = page.locator(".lendutan-period-review");
  await jointPanel.getByText("Dokumen pendukung umum", { exact: true }).click();
  const jointArea = jointPanel.locator(".documents-area");
  await jointArea
    .getByRole("button", { name: "Gunakan berkas tersimpan", exact: true })
    .click();
  await jointArea
    .getByLabel("Pilih berkas tersimpan untuk kategori ini", { exact: true })
    .selectOption({ label: "lendutan-bukti.txt" });
  await jointArea.getByText("lendutan-bukti.txt", { exact: true }).waitFor();
  await page.reload();
  await selectPeriodicTask(page, "Pemeriksaan Bersama");
  const linkedEvidence = jointArea.getByText("lendutan-bukti.txt", { exact: true });
  await linkedEvidence.waitFor({ state: "attached" });
  const jointSummary = linkedEvidence.locator("xpath=ancestor::details[not(@open)][1]/summary");
  if (await jointSummary.count()) await jointSummary.click();
  await linkedEvidence.waitFor({ state: "visible" });
  assert.equal(
    await page
      .getByLabel("Lendutan Jumlah titik sampel", { exact: true })
      .inputValue(),
    "4",
  );
  results.push(
    "One stored blob is linked to internal and joint activities and survives refresh",
  );
  await selectPeriodicTask(page, "Keputusan & Tindak Lanjut");
  await decision.selectOption("Sesuai");
  await selectPeriodicTask(page, "Pemeriksaan Bersama");
  await page
    .locator(".lendutan-period-review")
    .screenshot({ path: output + "/lendutan-review-desktop.png" });
  results.push(
    "Zero sample blocks; recorded 4/100 sample unlocks explicit decision without an invented 5% minimum",
  );
  await page
    .getByLabel("Periode pemeriksaan", { exact: true })
    .selectOption("2");
  assert.equal(await page.getByLabel("Lendutan Jumlah titik sampel", { exact: true }).count(), 0);
  await page
    .getByLabel("Periode pemeriksaan", { exact: true })
    .selectOption("1");
  assert.equal(
    await page
      .getByLabel("Lendutan Jumlah titik sampel", { exact: true })
      .inputValue(),
    "4",
  );
  results.push(
    "Period switch preserves separate Lendutan results and evidence",
  );
  for (const name of [
    "Penyedia Jasa / Ketua Tim",
    "PIC Balai / Pengguna Jasa",
    "Direktorat / Pusat",
    "Admin",
  ]) {
    await role(name);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(250);
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 2,
      ),
      false,
    );
    await page.screenshot({
      path: output + "/role-" + name.split(" ")[0] + ".png",
    });
    if (["Admin", "Direktorat / Pusat"].includes(name))
      assert.equal(
        await page
          .locator(".lendutan-period-review input:not([disabled])")
          .count(),
        0,
      );
  }
  results.push(
    "Four roles keep responsive 390px layout and technical ownership",
  );
  assert.deepEqual(errors, []);
  completed = true;
} catch (e) {
  fs.writeFileSync(output + "/failure.txt", String(e));
  fs.writeFileSync(output + "/dom.txt", await page.locator("body").innerText());
  await page.screenshot({ path: output + "/failure.png", fullPage: true });
  throw e;
} finally {
  fs.writeFileSync(
    output + "/results.json",
    JSON.stringify({ completed, results, errors }, null, 2),
  );
  await browser.close();
  await server.close();
}
