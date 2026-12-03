import { openFilterPanels } from "./filterInteractions";
import { chromium } from "playwright";
import { createServer } from "vite";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { createDemoWorkflow } from "../src/workflow/demoScenario";
import { PACKAGE_STORE_KEY } from "../src/workflow/packageStore";

const server = await createServer({
  configFile: fileURLToPath(new URL("../vite.config.ts", import.meta.url)),
  server: { host: "127.0.0.1", port: 5187, strictPort: true },
});
await server.listen();
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_EXECUTABLE,
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
});
const results: string[] = [];
const errors: string[] = [];
try {
  const context = await browser.newContext({
    viewport: { width: 1365, height: 850 },
    acceptDownloads: true,
  });
  const workflow = createDemoWorkflow("complete");
  workflow.role = "Admin";
  await context.addInitScript(
    ({ key, workflow }) => {
      if (sessionStorage.getItem("jala-admin-e2e-seed")) return;
      sessionStorage.setItem("jala-admin-e2e-seed", "1");
      sessionStorage.removeItem("jala-admin-account-proposals-session-v1");
      localStorage.setItem(
        key,
        JSON.stringify({
          activePackageId: workflow.project.id,
          activeRole: "Admin",
          packages: { [workflow.project.id]: workflow },
        }),
      );
      localStorage.setItem("jala-mutu-demo-session-v1", "active");
    },
    { key: PACKAGE_STORE_KEY, workflow },
  );
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://127.0.0.1:5187/audit?testRoles=1",{waitUntil:"domcontentloaded",timeout:60000});
  await openFilterPanels(page);
  await page.getByTestId("admin-access-workspace").waitFor();
  assert.equal(await page.getByTestId("admin-users-empty").count(), 1);
  assert.equal(await page.getByTestId("select-global-balai").count(), 0);
  assert.equal(await page.getByTestId("select-global-periode").count(), 0);
  assert.equal(await page.getByText("42", { exact: true }).count(), 0);
  await page.getByTestId("admin-add-proposal").click();
  await page.getByLabel("Username *").fill("pengguna.e2e");
  await page.getByLabel("Email *").fill("test@example.org");
  await page.getByLabel("Instansi/organisasi *").fill("Balai Jawa Barat");
  await page
    .getByLabel("Peran", { exact: true })
    .selectOption("PIC Balai / Pengguna Jasa");
  await page.getByLabel("Cakupan penugasan").selectOption("balai");
  await page
    .getByLabel("Balai penugasan *")
    .selectOption({ label: "Balai Jawa Barat" });
  // Saving a selected assignment without the extra append click must retain it.
  await page.getByTestId("admin-save-proposal").click();
  assert.equal(
    await page.getByTestId("admin-proposal-detail").count(),
    0,
    "Detail tidak tampil otomatis",
  );
  await page
    .getByTestId("admin-proposals-table")
    .getByRole("button", { name: "Detail" })
    .click();
  await page
    .getByTestId("admin-proposal-detail")
    .getByText("Balai Jawa Barat", { exact: true })
    .waitFor();
  await page.getByRole("button", { name: "Tutup Detail Usulan" }).click();
  assert.equal(await page.getByTestId("admin-proposal-count").innerText(), "1");
  results.push(
    "Usulan akun dan penugasan Balai tersimpan tanpa mengaktifkan akses",
  );
  await page.reload();
  await page.getByTestId("admin-proposal-count").getByText("1").waitFor();
  await page
    .getByTestId("admin-proposals-table")
    .getByText("pengguna.e2e")
    .waitFor();
  assert.equal(
    await page
      .getByTestId("admin-proposals-table")
      .getByText("Belum aktif")
      .count(),
    1,
  );
  await page.getByLabel("Cari pengguna").fill("tidak-cocok");
  await page.getByTestId("admin-users-empty").waitFor();
  await page.getByLabel("Cari pengguna").fill("");
  await page.getByTestId("admin-proposals-table").getByRole("button",{name:"Ubah",exact:true}).click();
  await page.getByLabel("Username *").fill("pengguna.e2e.revisi");
  await page.getByLabel("Email *").fill("updated@example.org");
  await page.getByTestId("admin-save-proposal").click();
  await page.getByTestId("admin-proposals-table").getByText("updated@example.org").waitFor();
  assert.equal(await page.getByTestId("admin-proposal-count").innerText(),"1");
  results.push("Usulan persisten, dapat dicari dan diubah tanpa membuat akun aktif");
  await page.getByRole("button", { name: "Hak Akses" }).click();
  await page.getByLabel("Pilih peran untuk hak akses").selectOption("Admin");
  const permission = await page
    .getByTestId("admin-permission-table")
    .innerText();
  assert.ok(permission.includes("Kalibrasi"));
  assert.ok(permission.includes("Setujui"));
  const permissionRows = page.getByTestId("admin-permission-table").locator("tbody tr");
  assert.equal(await permissionRows.count(), 10);
  for (const row of await permissionRows.all()) assert.equal(await row.locator("td").nth(3).innerText(), "—");
  await page.getByRole("button", { name: "Keamanan Akun", exact: true }).click();
  await page.getByTestId("admin-login-unavailable").waitFor();
  await page.getByRole("button", { name: "Riwayat Backup", exact: true }).click();
  await page.getByTestId("admin-backup-unavailable").waitFor();
  results.push("Matriks 10 modul tanpa persetujuan Admin; status keamanan dan backup tidak dipalsukan");
  await page.getByRole("button", { name: "Jejak Aktivitas" }).click();
  await page.getByTestId("admin-trail-table").waitFor();
  assert.equal(
    await page.getByText("14 Jun 2027 14:32", { exact: true }).count(),
    0,
  );
  assert.equal(
    await page.getByRole("button", { name: "Data contoh" }).count(),
    0,
    "Tab contoh tidak boleh terlihat",
  );
  assert.equal(
    await page.getByTestId("admin-trail-detail").count(),
    0,
    "Detail aktivitas tidak tampil sebelum diklik",
  );
  const trailRows = page.getByTestId("admin-trail-table").locator("tbody tr");
  await trailRows.filter({hasText:"Tambah usulan akun"}).waitFor();
  await trailRows.filter({hasText:"Ubah usulan akun"}).waitFor();
  await trailRows.filter({hasText:"Tambah usulan akun"}).getByRole("button",{name:"Detail"}).click();
  await page.getByTestId("trail-after").getByText("pengguna.e2e",{exact:true}).waitFor();
  await page.getByRole("button",{name:"Tutup Detail Aktivitas"}).click();
  await trailRows.filter({hasText:"Ubah usulan akun"}).getByRole("button",{name:"Detail"}).click();
  await page.getByTestId("trail-before").getByText("pengguna.e2e",{exact:true}).waitFor();
  await page.getByTestId("trail-after").getByText("pengguna.e2e.revisi",{exact:true}).waitFor();
  assert.ok(!(await page.getByTestId("admin-trail-detail").innerText()).includes('"username":'));
  await page.getByRole("button",{name:"Tutup Detail Aktivitas"}).click();
  assert.equal(await trailRows.filter({hasText:"Tambah usulan akun"}).count(),1);
  assert.equal(await trailRows.filter({hasText:"Ubah usulan akun"}).count(),1);
  // Rekaman fixture hanya berada pada browser pengujian terisolasi dan tidak masuk aplikasi pengguna.
  // Gunakan penyimpanan demo yang memang dibaca UI agar popup Detail diuji secara nyata.
  await page.evaluate(() => {
    const key = "road-qaqc-local-v1";
    const raw = localStorage.getItem(key);
    let stored: Record<string, unknown> = {};
    if (raw) {
      try {
        stored = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        stored = {};
      }
    }
    const existing = Array.isArray(stored.logs) ? stored.logs : [];
    localStorage.setItem(
      key,
      JSON.stringify({
        ...stored,
        logs: [
          ...existing,
          {
            id: "LOG-E2E-ADMIN-001",
            waktu: "12 Nov 2026 10:00",
            pengguna: "Penguji E2E",
            aktivitas: "Pemeriksaan tampilan detail",
            objek: "Objek E2E",
            hasil: "Berhasil",
          },
        ],
      }),
    );
  });
  await page.reload();
  await page.getByRole("button", { name: "Jejak Aktivitas" }).click();
  const fixtureRow = page
    .getByTestId("admin-trail-table")
    .locator("tbody tr")
    .filter({ hasText: "Objek E2E" });
  await fixtureRow.waitFor();
  assert.equal(
    await fixtureRow.count(),
    1,
    "Rekaman fixture perlu tampil tepat satu kali",
  );
  assert.equal(
    await page.getByTestId("admin-trail-detail").count(),
    0,
    "Detail tidak otomatis terbuka",
  );
  await page.getByLabel("Hasil aktivitas").selectOption("Berhasil");
  assert.equal(await fixtureRow.count(), 1);
  await page.getByLabel("Hasil aktivitas").selectOption("");
  await fixtureRow.getByRole("button", { name: "Detail" }).click();
  await page
    .getByTestId("admin-trail-detail")
    .getByText("LOG-E2E-ADMIN-001", { exact: true })
    .waitFor();
  await page.getByRole("button", { name: "Tutup Detail Aktivitas" }).click();
  const promise = page.waitForEvent("download");
  await page.getByTestId("admin-export-trail").click();
  const download = await promise;
  assert.ok(download.suggestedFilename().endsWith(".csv"));
  results.push(
    "Matriks Admin benar; aktivitas usulan nyata, popup Detail, dan ekspor CSV teruji",
  );
  await page.getByRole("button", { name: "Pengguna & Penugasan" }).click();
  await page.getByRole("button", { name: "Hapus usulan pengguna.e2e.revisi" }).click();
  assert.equal(await page.getByTestId("admin-proposal-count").innerText(), "0");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2,
    ),
    false,
  );
  results.push("Usulan dapat dihapus; halaman 390px tidak meluber horizontal");
  // Direct URL must not expose Admin workspace to the three technical roles.
  for(const role of ["Penyedia Jasa / Ketua Tim","PIC Balai / Pengguna Jasa","Direktorat / Pusat"] as const){
    const isolated=await browser.newContext();
    try {
      await isolated.addInitScript(({key,workflow,role})=>{localStorage.setItem(key,JSON.stringify({activePackageId:workflow.project.id,activeRole:role,packages:{[workflow.project.id]:{...workflow,role}}}));localStorage.setItem("jala-mutu-demo-session-v1","active");},{key:PACKAGE_STORE_KEY,workflow,role});
      const denied=await isolated.newPage();
      await denied.goto("http://127.0.0.1:5187/audit?testRoles=1",{waitUntil:"domcontentloaded",timeout:60000});
      await denied.getByText("Halaman ini di luar kewenangan Anda",{exact:true}).waitFor({timeout:60000});
      assert.equal(await denied.getByTestId("admin-access-workspace").count(),0);
    } finally {await isolated.close();}
  }
  results.push("Tiga role teknis ditolak ketika membuka URL Administrasi langsung");
  assert.deepEqual(errors, []);
  console.log(`ADMIN ACCESS E2E: PASS (${results.length} scenario groups)`);
  for (let i = 0; i < results.length; i++)
    console.log(`  PASS ${i + 1}. ${results[i]}`);
  await context.close();
} finally {
  await browser.close();
  await server.close();
}
