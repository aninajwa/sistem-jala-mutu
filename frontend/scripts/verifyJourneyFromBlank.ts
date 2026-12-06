import { openFilterPanels } from "./filterInteractions";
import {
  fillSourceForm,
  fillPreparationChecklist,
  selectPeriodicTask,
} from "./sourceFormInteractions";
import { chromium } from "playwright";
import { createServer } from "vite";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import assert from "node:assert/strict";
import { createDemoWorkflow } from "../src/workflow/demoScenario";
import { PACKAGE_STORE_KEY } from "../src/workflow/packageStore";
import { WORKFLOW_STAGES, type WorkflowStage } from "../src/workflow/workflowGate";
import { journeyGateSnapshot } from "./journeyGateSnapshot";
import { stage6HandoverKey } from "../src/workflow/stage6Handover";
// Explicit diagnostic replay only; normal test:journey always starts from blank.
const replayPath = process.env.JALA_JOURNEY_STAGE6_REPLAY;
const resumeStorage: Record<string, string> | null = replayPath
  ? JSON.parse(fs.readFileSync(replayPath, "utf8")) : null;
if (resumeStorage) {
  assert.ok(Object.values(resumeStorage).every(value => typeof value === "string"), "Invalid replay storage");
  const saved = JSON.parse(resumeStorage[PACKAGE_STORE_KEY]);
  // The application may populate other demo packages during a browser session.
  // Permit only the known demo fixture IDs, then isolate the target in the replay copy.
  const targetId = "PAKET-DEMO-001";
  const allowedIds = new Set([targetId, "PAKET-DEMO-003", "PAKET-DEMO-004"]);
  assert.ok(Object.keys(saved.packages).every(id => allowedIds.has(id)), "Unexpected package in replay fixture");
  assert.equal(saved.activePackageId, targetId, "Unexpected active package in replay fixture");
  const fixture = saved.packages[targetId];
  assert.ok(fixture && fixture.project.id === targetId, "Missing or invalid replay target");
  saved.packages = { [targetId]: fixture };
  resumeStorage[PACKAGE_STORE_KEY] = JSON.stringify(saved);
  assert.deepEqual(Object.keys(JSON.parse(resumeStorage[PACKAGE_STORE_KEY]).packages), [targetId]);
  assert.deepEqual(fixture.project.surveyTypes, ["RNI"]);
  assert.equal(fixture.audits.length, 3);
  assert.ok(fixture.audits.every((a: any) => a.status === "Lulus" && !a.requiresReview));
  assert.equal(fixture.submission.validationStatus, "VALID");
  assert.equal(fixture.acceptance.finalAcceptance, false);
  assert.equal(fixture.acceptance.partialReceipts.length, 0);
  assert.ok(fixture.acceptance.terms.every((t: any) => !t.complete));
  assert.ok(!resumeStorage[stage6HandoverKey(fixture.project.id)], "Replay must start before handover");
}
const output = process.env.TEST_ARTIFACTS || "test-artifacts/blank-journey";
fs.mkdirSync(output, { recursive: true });
const state = createDemoWorkflow("start");
state.project.id = "PAKET-DEMO-001";
state.project.surveyTypes = ["RNI"];
state.project.surveyStartDate = "2027-05-01";
state.project.surveyEndDate = "2027-05-28";
for (const test of Object.values(state.productionTests)) {
  for (const [key, value] of Object.entries(test))
    if (typeof value === "number" || typeof value === "boolean")
      (test as any)[key] = typeof value === "number" ? 0 : false;
  test.referenceChecks = {};
  test.productionDetails = {};
  test.evidenceReference = "";
  test.sourceMode = "Pencatatan manual";
}
state.productionTests.PCI.pciManual = true;
state.cycle = {
  ...state.cycle,
  lastCompletedDate: "",
  selectedTypes: ["RNI"],
  checkedProtocols: {},
  iriCoefficientVariation: null,
  pciAiStandardDeviation: null,
  reRatingStatus: "Belum Diperiksa",
  consistency: "Belum Diperiksa",
  bridgeFieldValidation: false,
  finalPeriodValidation: false,
  certificateId: "",
  userReview: "Belum Diperiksa",
  surveyReviews: {},
  periodCompleted: false,
};
state.submission = {
  ...state.submission,
  coordinatesBoundToLrs: false,
  formatGlossaryCompliant: false,
  stationingConsistent: false,
  rawSeparated: false,
  cleanedSeparated: false,
  rniValidatedDate: "",
  requiredDocuments: {},
  internalAudit: {},
  rawFileName: "",
  cleanedFileName: "",
  validationStatus: "Draft",
};
state.acceptance = {
  ...state.acceptance,
  terms: state.acceptance.terms.map((term) => ({
    ...term,
    complete: false,
    progress: 0,
    note: "",
  })),
  acceptanceCriteria: {},
  partialReceipts: [],
  acceptanceDecision: "Belum Diperiksa",
  finalAcceptance: false,
  finalAcceptanceBa: "",
  finalReport: false,
  semesterTwoRevalidation: false,
};
assert.equal(state.calibrations.length, 0);
assert.equal(state.dailyRecords.length, 0);
const server = await createServer({
  configFile: fileURLToPath(new URL("../vite.config.ts", import.meta.url)),
  server: { host: "127.0.0.1", port: 5174, strictPort: true, watch: { ignored: ["**/test-artifacts/**"] } },
});
await server.listen();
const executablePath = process.env.CHROMIUM_EXECUTABLE;
const browser = await chromium.launch({
  ...(executablePath ? { executablePath } : {}),
  headless: true,
  args: executablePath
    ? [
        "--no-sandbox",
        "--disable-dev-shm-usage",
        "--disable-gpu",
        "--no-zygote",
      ]
    : [],
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
});
await context.addInitScript(
  ({ key, state, resumeStorage }) => {
    if (
      location.origin !== "http://127.0.0.1:5174" ||
      sessionStorage.getItem("initialized")
    )
      return;
    sessionStorage.setItem("initialized", "yes");
    if (resumeStorage) {
      for (const [name, value] of Object.entries(resumeStorage)) localStorage.setItem(name, value);
      return;
    }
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
  { key: PACKAGE_STORE_KEY, state, resumeStorage },
);
const page = await context.newPage(),
  steps: any[] = [];
let complete = false;
page.setDefaultTimeout(15000);
page.setDefaultNavigationTimeout(60_000);
const url = (s: string) =>
  "http://127.0.0.1:5174" +
  s.split(":")[0] +
  "?testRoles=1&submodule=" +
  encodeURIComponent(s);
async function snapshot() {
  return page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!).packages["PAKET-DEMO-001"],
    PACKAGE_STORE_KEY,
  );
}
async function actor(role: string) {
  await page.evaluate(
    ({ key, role }) => {
      const store = JSON.parse(localStorage.getItem(key)!);
      store.activeRole = role;
      store.packages["PAKET-DEMO-001"].role = role;
      localStorage.setItem(key, JSON.stringify(store));
    },
    { key: PACKAGE_STORE_KEY, role },
  );
  await page.reload();
}
function field(label: string) {
  return page
    .getByLabel(
      new RegExp(
        "^" + label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?:$|\\s)",
      ),
    )
    .or(
      page
        .locator(".wf-field")
        .filter({
          has: page
            .locator("label")
            .filter({ hasText: new RegExp("^" + label + "$") }),
        })
        .locator("input,select,textarea"),
    )
    .first();
}
async function record(stage: string) {
  // Capture the package and its source evidence from one browser evaluation.
  const {current, entries} = await page.evaluate(key => ({
    current: JSON.parse(localStorage.getItem(key)!).packages["PAKET-DEMO-001"],
    entries: Object.fromEntries(Object.entries(localStorage)),
  }), PACKAGE_STORE_KEY);
  const gateStage = stage.split(" — ")[0] as WorkflowStage;
  assert.ok(WORKFLOW_STAGES.includes(gateStage), `Unknown checkpoint: ${stage}`);
  const gate = journeyGateSnapshot(current, gateStage, entries);
  steps.push({ stage, events: current.events.length, gate });
  if (gateStage === "Tahap 6") {
    assert.equal(gate.readyToComplete, true, `Final gate blocked: ${gate.blockers.join("; ")}`);
  }
  console.log(`${stage} selesai (${new Date().toISOString()})`);
  await page.screenshot({
    path: output + "/" + stage.replaceAll(" ", "-") + ".png",
  });
}
try {
  if (!resumeStorage) {
  await page.goto(url("/entry:Persiapan & SPMK"));
  await openFilterPanels(page);
  await fillPreparationChecklist(page);
  await page.getByTestId("button-prep-submit").click();
  assert.equal(
    (await snapshot()).project.preparation.reportApproval,
    "Diajukan",
  );
  await actor("PIC Balai / Pengguna Jasa");
  await page
    .getByTestId("input-prep-review-note")
    .fill("Perbaiki referensi uji");
  await page.getByTestId("button-prep-revise").click();
  await actor("Penyedia Jasa / Ketua Tim");
  await page.getByTestId("button-prep-submit").click();
  await actor("PIC Balai / Pengguna Jasa");
  await page.getByTestId("button-prep-approve").click();
  await record("Tahap 0");
  await actor("Penyedia Jasa / Ketua Tim");
  await page.goto(url("/documents:Kalibrasi & personel"));
  await openFilterPanels(page);
  await page.getByTestId("button-open-calibration-form").click();
  for (const [label, value] of [
    ["Nomor seri", "RNI-UJI-001"],
    ["Tahun alat", "2027"],
    ["PIC / personel", "Personel uji terisolasi"],
    ["Kalibrasi terakhir", "2027-05-01"],
    ["Berlaku sampai", "2027-12-31"],
    ["Metode / standar kalibrasi", "Prosedur uji RNI"],
    ["Nomor / referensi sertifikat", "SERT-UJI-001"],
  ])
    await field(label).fill(value);
  await page
    .getByLabel("Kualifikasi personel tercatat", { exact: true })
    .check();
  await page
    .getByLabel("Pelatihan / kompetensi tercatat", { exact: true })
    .check();
  await page.getByLabel("Kondisi", {exact:true}).selectOption("Baik");
  await page.getByTestId("button-save-calibration").click();
  assert.ok((await snapshot()).calibrations.some((r:any)=>r.serialNumber==="RNI-UJI-001" && r.condition==="Baik"), "Penugasan RNI wajib tersimpan sebelum review");
  const form = page.locator(".source-exact-checklist");
  await fillSourceForm(form);
  await page.getByTestId("button-save-source-calibration").click();
  await actor("PIC Balai / Pengguna Jasa");
  for (let section = 0; section < 4; section++) {
    await page.getByTestId(`calibration-section-${section}`)
      .getByRole("button", { name: "Catat hasil pemeriksaan", exact: true }).click();
    await page.getByLabel("Hasil pemeriksaan kalibrasi", { exact: true }).selectOption("Sesuai");
    await page.getByLabel("Catatan pemeriksaan kalibrasi", { exact: true })
      .fill("Bukti RNI diperiksa Balai");
    await page.getByTestId("button-save-calibration-review").click();
  }
  assert.equal(Object.keys((await snapshot()).calibrationReviews.RNI.sections).length, 4);
  await record("Tahap 1");
  await actor("Penyedia Jasa / Ketua Tim");
  await page.goto(url("/entry:Validasi produksi"));
  await openFilterPanels(page);
  for (const d of await page.locator(".role-work-details").all())
    if ((await d.getAttribute("open")) === null)
      await d.locator(":scope > summary").click();
  const productionPanel = page
    .locator("section.wf-panel")
    .filter({
      has: page.getByRole("heading", {
        name: "Data Uji Coba RNI",
        exact: true,
      }),
    });
  await productionPanel
    .getByLabel("Panjang uji (km)", { exact: true })
    .fill("5");
  for (const label of [
    "Ruas",
    "STA awal",
    "STA akhir",
    "Link description",
    "LRP / referensi lokasi",
    "Inventori penampang melintang",
    "Atribut inventori",
    "Referensi GPS/GNSS",
    "RAW GPS / data inventori",
  ])
    await productionPanel
      .getByLabel(label, { exact: true })
      .fill(
        label === "STA akhir"
          ? "STA 5+000"
          : label === "STA awal"
            ? "STA 0+000"
            : "Data uji RNI terisolasi",
      );
  for (const input of await productionPanel
    .locator("input[type=checkbox]:enabled")
    .all())
    await input.check();
  await page
    .getByLabel(/^Referensi hasil uji(?! gagal)/)
    .fill("REF-UJI-RNI-001");
  await field("Alasan pencatatan manual").fill(
    "Integrasi belum tersedia, data pengujian dicatat manual",
  );
  await page.getByTestId("button-production-submit-review").click();
  assert.equal((await snapshot()).productionApproval, "Diajukan");
  await actor("PIC Balai / Pengguna Jasa");
  await page
    .getByTestId("input-production-approval-ba")
    .fill("BA-UJI-METODE-RNI-001");
  await page.getByTestId("button-production-approve-method").click();
  assert.equal((await snapshot()).productionApproval, "Disetujui");
  await record("Tahap 2");
  await actor("Penyedia Jasa / Ketua Tim");
  await page.goto(url("/entry:Survei harian"));
  await openFilterPanels(page);
  for (const [recordIndex, date] of Array.from({ length: 20 }, (_, index) =>
    index < 10 ? "2027-05-01" : "2027-05-15",
  ).entries()) {
    await page.getByRole("button", { name: "Catat kegiatan", exact: true }).click();
    await page.getByTestId("input-daily-date").fill(date);
    await page.getByTestId("input-daily-time").fill("08:00");
    await page.getByTestId("input-daily-length").fill("0.25");
    await page.getByTestId("input-daily-lane").fill("L1");
    await page.getByTestId("input-daily-operator").fill("Operator uji");
    await page.getByTestId("input-daily-driver").fill("Pengemudi uji");
    await page.getByRole("button", { name: "Lanjut ke data survei" }).click();
    await page.getByTestId("input-daily-raw").fill("RAW-RNI-UJI-" + date);
    for (const [key, value] of Object.entries({
      assetId: "RNI-" + date + "-" + recordIndex,
      longitude: "98.6",
      latitude: "3.5",
      evidence: "REF-RNI-UJI",
      fromSta: String(recordIndex * 25),
      toSta: String((recordIndex + 1) * 25),
      laneCode: "L1",
      surfaceType: "ASPAL",
      surfaceYear: "2026",
      laneWidth: "3.5",
      surfaceWidth: "7",
      inventoryForm: "FORM-RNI-UJI-42",
    }))
      await page.getByTestId("input-daily-technical-" + key).fill(value);
    await page.getByRole("button", { name: "Lanjut ke pemeriksaan" }).click();
    for (const input of await page
      .locator(".stage3a-checks .wf-check input[type=checkbox]:enabled")
      .all())
      await input.check();
    await page.getByTestId("button-daily-save").click();
  }
  assert.equal((await snapshot()).dailyRecords.length, 20);
  await page.reload();
  assert.equal((await snapshot()).dailyRecords.length, 20);
  await record("Tahap 3A");
  await page.goto(url("/verification:Verval 14 hari"));
  await openFilterPanels(page);
  async function fillPeriodForm(activity: string) {
    await selectPeriodicTask(page, activity);
    await fillSourceForm(page.locator(".source-exact-checklist"));
  }
  async function openNestedDetails(control: any) {
    const ancestors = await control.locator("xpath=ancestor::details").all();
    for (const detail of ancestors.reverse()) {
      if ((await detail.getAttribute("open")) === null)
        await detail.locator(":scope > summary").click();
    }
  }
  for (const period of ["1", "2"]) {
    await actor("Penyedia Jasa / Ketua Tim");
    await page
      .getByLabel("Periode pemeriksaan", { exact: true })
      .selectOption(period);
    await fillPeriodForm("Konsistensi");
    await fillPeriodForm("V&V Internal");
    await selectPeriodicTask(page, "Penyerahan ke Balai");
    const protocols = page
      .locator(".stage3b-workspace details")
      .filter({
        has: page.getByTestId("check-cycle-protocol-rni-minimal-panjang-5-km"),
      });
    assert.equal(
      await protocols.count(),
      1,
      "Expected RNI period execution checklist",
    );
    if ((await protocols.getAttribute("open")) === null)
      await protocols.locator(":scope > summary").click();
    for (const detail of await page.locator(".role-work-details").all())
      if ((await detail.getAttribute("open")) === null)
        await detail.locator(":scope > summary").click();
    for (const input of await page
      .locator(".wf-check input[type=checkbox]:enabled")
      .all()) {
      assert.equal(
        await input.isVisible(),
        true,
        `Enabled V&V checkbox hidden: ${await input.getAttribute("data-testid")}`,
      );
      await input.check();
    }
    await selectPeriodicTask(page, "Konsistensi");
    await openNestedDetails(page.getByTestId("select-cycle-rerating"));
    await page.getByTestId("select-cycle-rerating").selectOption("Sesuai");
    await selectPeriodicTask(page, "Penyerahan ke Balai");
    await page.getByTestId("button-cycle-submit").click();
    assert.equal((await snapshot()).cycle.periodCompleted, true);
    await actor("PIC Balai / Pengguna Jasa");
    await fillPeriodForm("Pemeriksaan Bersama");
    await selectPeriodicTask(page, "Keputusan & Tindak Lanjut");
    await page
      .getByTestId("input-cycle-user-review-note")
      .fill("Hasil uji RNI periode " + period + " diperiksa");
    await page.getByTestId("select-cycle-user-review").selectOption("Sesuai");
    await openNestedDetails(
      page.getByTestId("check-cycle-final-period-validation"),
    );
    await page.getByTestId("check-cycle-final-period-validation").check();
    await openNestedDetails(page.getByTestId("input-cycle-final-location"));
    await page
      .getByTestId("input-cycle-final-location")
      .fill("Lokasi uji RNI awal");
    await openNestedDetails(page.getByTestId("check-cycle-tool-unchanged"));
    await page.getByTestId("check-cycle-tool-unchanged").check();
    await selectPeriodicTask(page, "BA");
    await page.getByTestId("input-cycle-ba").fill("BA-UJI-RNI-P" + period);
    await page.getByTestId("button-cycle-complete").click();
    assert.equal(
      (await snapshot()).cycle.certificateId,
      "BA-UJI-RNI-P" + period,
    );
  }
  await page.reload();
  assert.equal(
    (await snapshot()).cycleHistory["1"].certificateId,
    "BA-UJI-RNI-P1",
  );
  await record("Tahap 3B");
  await actor("Penyedia Jasa / Ketua Tim");
  await page.goto(url("/entry:Gerbang RNI/LRS"));
  await openFilterPanels(page);
  await page.getByTestId("stage4-tab-paket").click();
  for (const input of await page
    .locator(".wf-check input[type=checkbox]:enabled")
    .all()) {
    if (
      (await input.getAttribute("data-testid")) !==
      "check-submission-route-changed"
    )
      await input.check();
  }
  await page.getByTestId("input-submission-deviation").fill("0");
  await page.getByTestId("select-submission-geometry").selectOption("SHP");
  await page.getByTestId("input-submission-topology").fill("0");
  await page.getByTestId("input-submission-rni-date").fill("2027-05-20");
  await page.getByTestId("input-submission-raw-file").fill("RAW-RNI-UJI");
  await page.getByTestId("input-submission-clean-file").fill("CLEAN-RNI-UJI");
  await page.getByTestId("input-submission-video").fill("VIDEO-RNI-UJI");
  await page.getByTestId("stage4-tab-mutu").click();
  await page.getByTestId("stage4-tab-dokumen").click();
  await page.locator(".stage4-document-verification > summary").click();
  for (const input of await page.locator(".stage4-document-verification .wf-check input[type=checkbox]:enabled").all()) await input.check();
  await page.getByTestId("stage4-tab-penyerahan").click();
  await page.getByTestId("button-go-audit-one").click();
  async function fillSourceQuestions() {
    for (const d of await page.locator(".role-work-details").all())
      if ((await d.getAttribute("open")) === null)
        await d.locator(":scope > summary").click();
    await fillSourceForm(page.locator(".source-exact-checklist"));
  }
  async function audit(level: number, role: string) {
    await actor(role);
    await page.goto(url("/verification:Audit tingkat 1–3"));
    await openFilterPanels(page);
    await page.getByTestId("button-audit-level-" + level).click();
    await page.getByTestId("stage5-tab-sampel").click();
    if (level === 3) {
      const scope = page.getByTestId("stage5-level3-manual-scope");
      await scope.getByLabel("Referensi penetapan cakupan", { exact: true }).fill("SURAT-UJI-CAKUPAN-RNI-03");
      const count = scope.getByLabel("Jumlah sampel RNI", { exact: true });
      assert.ok(Number(await count.getAttribute("max")) >= 1, "RNI fixture must have eligible audit units");
      await count.fill("1");
    }
    await page.getByTestId("button-create-samples-" + level).click();
    const sampleAudit = (await snapshot()).audits[level - 1];
    assert.ok(sampleAudit.sampleUnits?.length, `Audit ${level}: sample plan was not persisted`);
    if (level === 3) {
      assert.equal(sampleAudit.samplingBasisReference, "SURAT-UJI-CAKUPAN-RNI-03");
      assert.equal(sampleAudit.samplingCoverage.RNI.sampledUnits, 1);
    }
    // Source form is on the Formulir Audit tab; fill it after switching there.
    for (const input of await page
      .locator(".wf-check input[type=checkbox]:enabled")
      .all())
      await input.check();
    if (level > 1) {
      const units = page.getByTestId("table-sample-units-" + level);
      for (const detail of (
        await units.locator("xpath=ancestor::details").all()
      ).reverse())
        if ((await detail.getAttribute("open")) === null)
          await detail.locator(":scope > summary").click();
      for (const row of await units.locator("tbody tr").all()) {
        await row.getByRole("combobox").selectOption("Valid");
        await row.getByRole("textbox").fill("REF-UJI-RNI-SAMPEL-" + level);
      }
    }
    await page.getByTestId("stage5-tab-formulir").click();
    await fillSourceQuestions();
    await page.getByTestId("stage5-tab-keputusan").click();
    for (const input of await page.locator(".wf-check input[type=checkbox]:enabled").all()) await input.check();
    await page
      .getByTestId("input-audit-note-" + level)
      .fill("Pemeriksaan data RNI uji terisolasi selesai");
    await page
      .getByTestId("input-audit-ba-" + level)
      .fill("BA-UJI-AUDIT-" + level);
    // Selecting Lulus only changes the draft. Persist the selected decision
    // after choosing it; clicking Save before selection recorded Dalam Review.
    await page
      .getByTestId("select-audit-status-" + level)
      .selectOption("Lulus");
    await page.getByTestId("button-save-audit-" + level).click();
    const savedAudit = (await snapshot()).audits[level - 1];
    if (savedAudit.status !== "Lulus") {
      const visibleNotice = (await page.locator('[role="status"], [role="alert"]').allInnerTexts()).join(' | ');
      throw new Error(`Audit Tingkat ${level} tetap ${savedAudit.status}; alasan UI: ${visibleNotice || '(tidak ada pesan)'}. Pemeriksaan source, sampel, dan gate tidak boleh dilewati.`);
    }
    assert.equal(savedAudit.status, "Lulus");
  }
  await audit(1, "Penyedia Jasa / Ketua Tim");
  await actor("PIC Balai / Pengguna Jasa");
  await page.goto(url("/entry:Gerbang RNI/LRS"));
  await openFilterPanels(page);
  await page.getByTestId("stage4-tab-bertahap").click();
  await fillSourceQuestions();
  await actor("Penyedia Jasa / Ketua Tim");
  await page.goto(url("/entry:Gerbang RNI/LRS"));
  await openFilterPanels(page);
  await page.getByTestId("stage4-tab-penyerahan").click();
  await page.getByTestId("button-submission-validate").click();
  const locallyPrepared = (await snapshot()).submission;
  assert.equal(locallyPrepared.localReadinessConfirmed, true, "Local readiness must be persisted");
  assert.equal(locallyPrepared.validationStatus, "Draft", "Frontend must not fabricate source VALID");
  await page.getByTestId("input-stage4-review-handover").fill("SERAH-UJI-RNI-BALAI");
  assert.equal((await snapshot()).submission.reviewHandoverReference, "SERAH-UJI-RNI-BALAI");
  assert.equal((await snapshot()).submission.localReadinessConfirmed, false, "Changing handover invalidates prior readiness");
  await page.getByTestId("button-submission-validate").click();
  assert.equal((await snapshot()).submission.localReadinessConfirmed, true, "Readiness must be reconfirmed after handover");
  assert.equal((await snapshot()).submission.reviewHandoverReference, "SERAH-UJI-RNI-BALAI");
  await record("Tahap 4 — kesiapan lokal dan serah pemeriksaan");
  await audit(2, "PIC Balai / Pengguna Jasa");
  assert.equal((await snapshot()).submission.validationStatus, "Draft", "Audit 2 is not source-system validation");
  // Backend/source-system integration is not available. Inject the external result
  // only into this isolated Playwright fixture, not through an application action.
  await page.evaluate(key => {
    const store = JSON.parse(localStorage.getItem(key)!);
    const fixture = store.packages["PAKET-DEMO-001"];
    if (!fixture?.submission.localReadinessConfirmed || !fixture.submission.reviewHandoverReference?.trim() || fixture.submission.validationStatus !== "Draft" || fixture.audits[1].status !== "Lulus" || fixture.audits[1].requiresReview) throw new Error("Invalid test fixture boundary");
    fixture.submission.validationStatus = "VALID";
    fixture.submission.validationMessage = "VALID — hasil sistem sumber simulasi pengujian terisolasi";
    localStorage.setItem(key, JSON.stringify(store));
  }, PACKAGE_STORE_KEY);
  await page.reload();
  assert.equal((await snapshot()).submission.validationStatus, "VALID");
  await record("Tahap 4 — fixture hasil sistem sumber (bukan integrasi nyata)");
  await audit(3, "Direktorat / Pusat");
  await record("Tahap 5");
  } else {
    await page.goto(url("/reports:Penerimaan & termin"));
    await openFilterPanels(page);
    assert.ok((await snapshot()).audits.every((a: any) => a.status === "Lulus" && !a.requiresReview));
    console.log("Replay Tahap 6 dari snapshot diagnosis R2-FOCUS-01; bukan pengujian dari awal.");
  }
  // Stage 6 uses role-specific tabs and a real local handover lifecycle.
  async function acceptanceTab(role: string, tab: string) {
    await actor(role);
    await page.goto(url("/reports:Penerimaan & termin"));
    await openFilterPanels(page);
    await page.getByTestId("stage6-tab-" + tab).click();
  }
  const provider = "Penyedia Jasa / Ketua Tim", balai = "PIC Balai / Pengguna Jasa";
  await acceptanceTab(provider, "documents");
  const handover = page.locator('section.stage6-handover[aria-label="Penyerahan data Tahap 6"]');
  await handover.waitFor({state: "visible"});
  // Nested <select> label includes its option text, so exact getByLabel is not stable.
  const surveySelect = handover.locator(".stage6-handover-form select");
  await surveySelect.waitFor({state: "visible"});
  assert.equal(await surveySelect.count(), 1);
  await surveySelect.selectOption("RNI");
  assert.equal(await surveySelect.inputValue(), "RNI");
  await handover.getByPlaceholder("Ruas, segmen, atau periode hasil survei", { exact: true }).fill((await snapshot()).project.routes.join(", "));
  await handover.getByPlaceholder("Nomor dokumen, lokasi berkas, BA audit", { exact: true }).fill("RAW-RNI-UJI; CLEAN-RNI-UJI; BA-UJI-AUDIT-3");
  const submitHandover = handover.getByRole("button", { name: "Ajukan penyerahan", exact: true });
  assert.equal(await submitHandover.isEnabled(), true, `Penyerahan tertahan: ${await handover.innerText()}`);
  await submitHandover.click();
  await handover.getByText("RNI · Diajukan", { exact: true }).waitFor();
  await acceptanceTab(balai, "overview");
  await handover.getByRole("button", { name: "Tandai telah diperiksa", exact: true }).click();
  await handover.getByText("RNI · Diperiksa", { exact: true }).waitFor();
  const reviewedHandover = await page.evaluate(key => JSON.parse(localStorage.getItem(key) || "[]"), stage6HandoverKey("PAKET-DEMO-001"));
  assert.equal(reviewedHandover.length, 1);
  assert.equal(reviewedHandover[0].survey, "RNI");
  assert.equal(reviewedHandover[0].status, "Diperiksa");
  assert.deepEqual(reviewedHandover[0].events.map((item: any) => item.action), ["Ajukan", "Periksa"]);
  console.log("Tahap 6: penyerahan dan pemeriksaan tercatat.");
  assert.equal((await snapshot()).acceptance.finalAcceptance, false, "Handover review must not finalize acceptance");
  async function completeTerm(id: string) {
    await acceptanceTab(balai, "decision");
    await page.getByTestId(`check-receipt-ba-penerimaan-${id.toLowerCase()}`).check();
    assert.ok((await snapshot()).acceptance.partialReceipts.includes(`BA penerimaan ${id}`), `Receipt ${id} was not recorded`);
    await acceptanceTab(provider, "terms");
    await page.getByTestId("input-term-progress-" + id).fill("100");
    await page.getByTestId("button-save-term-" + id).click();
    assert.equal((await snapshot()).acceptance.terms.find((term: any) => term.id === id).complete, true, `Term ${id} not completed: ${(await page.locator('[role="status"], [role="alert"]').allInnerTexts()).join(' | ')}`);
    console.log(`Tahap 6: ${id} selesai.`);
  }
  for (const id of ["T1", "T2", "T3"]) await completeTerm(id);
  await page.getByTestId("input-semester-two-finalReportReference").fill("LAPORAN-AKHIR-UJI-RNI");
  await page.getByTestId("check-acceptance-final-report").check();
  assert.equal((await snapshot()).acceptance.finalReport, true);
  console.log("Tahap 6: laporan akhir tercatat.");
  await completeTerm("T4");
  await acceptanceTab(balai, "criteria");
  const criteria = page.locator(".stage6-criteria-list input[type=checkbox]");
  assert.equal(await criteria.count(), 5);
  for (const input of await criteria.all()) await input.check();
  assert.equal(Object.values((await snapshot()).acceptance.acceptanceCriteria).filter(Boolean).length, 5);
  await acceptanceTab(balai, "decision");
  await page.getByTestId("select-acceptance-decision").selectOption("Diterima");
  await page.getByTestId("input-final-acceptance-ba").fill("BA-PENERIMAAN-UJI-RNI");
  await page.getByTestId("button-final-acceptance").click();
  if (!(await snapshot()).acceptance.finalAcceptance) {
    throw new Error(`Penerimaan akhir tertahan: ${(await page.locator('[role="status"], [role="alert"]').allInnerTexts()).join(' | ')}`);
  }
  await page.reload();
  const accepted = await snapshot();
  assert.equal(accepted.acceptance.finalAcceptance, true);
  assert.equal(accepted.acceptance.acceptanceDecision, "Diterima");
  assert.equal(accepted.acceptance.finalAcceptanceBa, "BA-PENERIMAAN-UJI-RNI");
  assert.ok(accepted.acceptance.terms.every((t: any) => t.complete));
  assert.equal(accepted.acceptance.partialReceipts.length, 4);
  assert.ok(accepted.audits.every((a: any) => a.status === "Lulus" && !a.requiresReview));
  await record("Tahap 6");
  complete = true;
} catch (error) {
  fs.writeFileSync(
    output + "/journey-error.txt",
    error instanceof Error ? error.stack || String(error) : String(error),
  );
  const diagnostics = [
    [
      "journey-state.json",
      async () => JSON.stringify(await snapshot(), null, 2),
    ],
    ["journey-dom.txt", async () => await page.locator("body").innerText()],
    [
      "journey-storage.json",
      async () =>
        JSON.stringify(
          await page.evaluate(() =>
            Object.fromEntries(Object.entries(localStorage)),
          ),
          null,
          2,
        ),
    ],
  ] as const;
  for (const [filename, read] of diagnostics) {
    try {
      fs.writeFileSync(output + "/" + filename, await read());
    } catch (diagnosticError) {
      fs.writeFileSync(
        output + "/" + filename + ".diagnostic-error.txt",
        String(diagnosticError),
      );
    }
  }
  try {
    await page.screenshot({
      path: output + "/journey-error.png",
      fullPage: true,
      timeout: 5000,
    });
  } catch (diagnosticError) {
    fs.writeFileSync(
      output + "/journey-screenshot-error.txt",
      String(diagnosticError),
    );
  }
  throw error;
} finally {
  fs.writeFileSync(
    output + "/journey-progress.json",
    JSON.stringify(
      { startedFromBlank: !resumeStorage, completeJourneyFromBlank: complete && !resumeStorage,
        completeStage6Replay: complete && !!resumeStorage, replayedStage6Only: !!resumeStorage, steps },
      null,
      2,
    ),
  );
  await browser.close();
  await server.close();
}
