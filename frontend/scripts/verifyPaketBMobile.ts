import { chromium } from "playwright";
import { createServer } from "vite";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { createDemoWorkflow } from "../src/workflow/demoScenario";
import { PACKAGE_STORE_KEY } from "../src/workflow/packageStore";
import { WORKFLOW_ROLE_OPTIONS } from "../src/workflow/workflowConfig";
import { aggregateDashboard } from "../src/pages/dashboardMetrics";
import { projectBI } from "../src/pages/biProjection";
import { balaiReviewQueue } from "../src/workflow/balaiReviewQueue";
import { DEMO_STORE_KEY, demoStoreSeed } from "../src/lib/demoData";
import { ACCOUNT_DRAFT_KEY } from "../src/admin/accountDrafts";
const out = process.env.TEST_ARTIFACTS || "test-artifacts/paket-b-mobile";
fs.mkdirSync(out, { recursive: true });
const server = await createServer({
  server: { host: "127.0.0.1", port: 5204, strictPort: true },
});
await server.listen();
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const results: any[] = [],
  errors: string[] = [];
async function check(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    results.push({ name, passed: true });
  } catch (e) {
    results.push({ name, passed: false, error: String(e) });
    console.log("FAIL", name, String(e));
  }
}
try {
  for (const [i, role] of WORKFLOW_ROLE_OPTIONS.entries()) {
    const state = createDemoWorkflow("complete");
    state.role = role;
    const context = await browser.newContext();
    await context.addInitScript(
      ({ key, state, role }) => {
        if (sessionStorage.getItem("b-mobile-seed")) return;
        sessionStorage.setItem("b-mobile-seed", "1");
        localStorage.setItem(
          key,
          JSON.stringify({
            activeRole: role,
            activePackageId: state.project.id,
            packages: { [state.project.id]: state },
          }),
        );
        localStorage.setItem("jala-mutu-demo-session-v1", "active");
      },
      { key: PACKAGE_STORE_KEY, state, role },
    );
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(15000);
    for (const width of [360, 390, 768, 1440]) {
      await page.setViewportSize({
        width,
        height: width === 1440 ? 1000 : 844,
      });
      await page.goto("http://127.0.0.1:5204/?testRoles=1");
      await page.locator("[data-testid=dashboard-work-queue]").waitFor();
      await page.locator(".b-metrics>.b-metric").last().waitFor();
      const store = await page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)!),
        PACKAGE_STORE_KEY,
      );
      const expected = aggregateDashboard(store.packages, role);
      await check(
        `${role}/${width}: four current KPI values remain accessible`,
        async () => {
          assert.equal(await page.locator(".b-metrics>.b-metric").count(), 4);
          const values = await page
            .locator(".b-metrics>.b-metric strong")
            .allTextContents();
          const data = projectBI(store.packages);
          const open = data.cases.filter(c => c.status !== "Ditutup").length;
          const wanted = i === 0 ? [expected.packages, data.sessions.length, open, expected.accepted]
            : i === 1 ? [expected.packages, balaiReviewQueue(store.packages).filter(r=>r.status === "Perlu Review").length, open, data.sessions.length]
            : i === 2 ? [expected.balai, expected.packages, open, Object.values(store.packages as Record<string, ReturnType<typeof createDemoWorkflow>>).filter(s=>s.audits.some(a=>a.level===3 && (a.requiresReview || a.status==='Dalam Review' || a.status==='Klarifikasi'))).length]
            : [expected.packages, expected.balai, ...await page.evaluate(({storeKey,draftKey,seedIds})=>{
                const logs=JSON.parse(localStorage.getItem(storeKey)||'{}').logs||[];
                const drafts=JSON.parse(sessionStorage.getItem(draftKey)||'[]');
                return [logs.filter((r:{id:string})=>!seedIds.includes(r.id)).length, Array.isArray(drafts)?drafts.reduce((n:number,d:{assignments?:unknown[]})=>n+(d.assignments?.length||0),0):0];
              },{storeKey:DEMO_STORE_KEY,draftKey:ACCOUNT_DRAFT_KEY,seedIds:demoStoreSeed.logs.map(r=>r.id)})];
          assert.deepEqual(values, wanted.map(String));
          if (width <= 780) {
            const boxes = await Promise.all(
              (await page.locator(".b-metrics>.b-metric").all()).map((el) =>
                el.boundingBox(),
              ),
            );
            assert.ok(Math.abs(boxes[0]!.y - boxes[1]!.y) < 2);
            assert.ok(Math.abs(boxes[2]!.y - boxes[3]!.y) < 2);
            assert.ok(boxes[2]!.y > boxes[0]!.y);
          }
        },
      );
      await check(
        `${role}/${width}: compact account and available logout`,
        async () => {
          const menu = page.locator(".b-account-menu");
          if (width <= 780) {
            assert.equal(await menu.getAttribute("open"), null);
            assert.ok(
              (await page.locator(".topbar").boundingBox())!.height <= 100,
            );
            await menu.locator("summary").focus();
            await page.keyboard.press("Enter");
            await page.getByTestId("button-logout").waitFor();
            assert.ok(
              (await page.getByTestId("button-logout").boundingBox())!.height >=
                44,
            );
            await page.keyboard.press("Escape");
            assert.equal(await menu.getAttribute("open"), null);
          } else {
            await menu.locator("summary").click();
            assert.equal(
              await page.getByTestId("button-logout").isVisible(),
              true,
            );
          }
        },
      );
      if (i !== 3)
        await check(`${role}/${width}: scoped dashboard filters, count and reset`, async () => {
          const panel = page.locator('.bi-filter-toolbar');
          await panel.waitFor();
          const selector = panel.getByLabel(i === 0 ? 'Paket' : 'Wilayah Balai', {exact:true});
          const baseline = await selector.inputValue();
          const value = await selector.locator('option').nth(1).getAttribute('value');
          // Option without explicit value uses its displayed text.
          const chosen = value ?? await selector.locator('option').nth(1).innerText();
          assert.ok(chosen && chosen !== baseline);
          await selector.selectOption(chosen);
          assert.equal(await selector.inputValue(), chosen);
          const reset = panel.getByRole('button',{name:'Reset filter (1)',exact:true});
          await reset.waitFor();
          const scoped = Object.fromEntries(Object.entries(store.packages as Record<string,ReturnType<typeof createDemoWorkflow>>).filter(([id,s])=>i===0?id===chosen:s.project.balai===chosen));
          const tileIndex=i===2?1:0;
          assert.equal(await page.locator('.b-metrics>.b-metric strong').nth(tileIndex).innerText(),String(Object.keys(scoped).length));
          await reset.click();
          assert.equal(await selector.inputValue(),baseline);
          assert.equal(await page.locator('.b-metrics>.b-metric strong').nth(tileIndex).innerText(),String(expected.packages));
          assert.equal(await page.evaluate(key=>localStorage.getItem(key),PACKAGE_STORE_KEY),JSON.stringify(store));
        });
      if (i === 2)
        await check(
          `Direktorat/${width}: real basemap, no fabricated markers, geographic selection filters data`,
          async () => {
            const map = page.getByTestId("directorate-map");
            await map
              .locator(".leaflet-overlay-pane path")
              .first()
              .waitFor({ state: "attached" });
            assert.match(await map.innerText(), /Lokasi Balai belum tersedia/);
            assert.equal(await map.locator(".leaflet-interactive").count(), 0);
            const geometry = map.locator(".leaflet-overlay-pane path").first(),
              before = await geometry.getAttribute("d");
            await map
              .getByRole("button", { name: "Perbesar peta", exact: true })
              .click();
            await page.waitForTimeout(400);
            assert.notEqual(await geometry.getAttribute("d"), before);
            await map
              .getByRole("button", {
                name: "Tampilkan seluruh Indonesia",
                exact: true,
              })
              .click();
            const region = map
              .getByLabel("Balai pada peta / cakupan")
              .or(map.getByLabel("Pilih Balai pada peta"));
            const option = await region
              .locator("option")
              .nth(1)
              .getAttribute("value");
            assert.ok(option);
            await region.selectOption(option!);
            const filtered = aggregateDashboard(store.packages, role, option!);
            assert.equal(
              await page
                .locator(".b-metrics>.b-metric")
                .nth(1)
                .locator("strong")
                .innerText(),
              String(filtered.packages),
            );
            assert.equal(
              await page.evaluate(
                (key) => localStorage.getItem(key),
                PACKAGE_STORE_KEY,
              ),
              JSON.stringify(store),
            );
            await page.screenshot({
              path: path.join(out, `map-selected-${width}.png`),
              fullPage: false,
            });
            await region.selectOption("Semua Balai");
          },
        );
      await check(
        `${role}/${width}: no horizontal overflow and keyboard navigation remains available`,
        async () => {
          assert.equal(
            await page.evaluate(
              () => document.documentElement.scrollWidth > innerWidth + 2,
            ),
            false,
          );
          if (width <= 780) {
            await page.getByTestId("button-open-navigation").click();
            await page
              .getByRole("button", { name: "Tutup navigasi" })
              .waitFor();
            await page.keyboard.press("Escape");
            assert.equal(await page.locator(".sidebar.open").count(), 0);
          }
        },
      );
      await page.screenshot({
        path: path.join(out, `dashboard-r${i}-${width}.png`),
        fullPage: true,
        animations: "disabled",
      });
    }
    await context.close();
  }
} finally {
  await browser.close();
  await server.close();
  fs.writeFileSync(
    path.join(out, "summary.json"),
    JSON.stringify(
      {
        results,
        errors,
        passed: results.every((r) => r.passed) && errors.length === 0,
      },
      null,
      2,
    ),
  );
}
console.log(
  JSON.stringify(
    {
      checks: results.length,
      failed: results.filter((r) => !r.passed),
      errors,
    },
    null,
    2,
  ),
);
if (results.some((r) => !r.passed) || errors.length) process.exitCode = 1;
