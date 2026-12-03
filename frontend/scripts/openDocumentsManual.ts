import { chromium } from "playwright";
import { createServer } from "vite";
import { fileURLToPath } from "node:url";
import { createDemoWorkflow } from "../src/workflow/demoScenario";
import { PACKAGE_STORE_KEY } from "../src/workflow/packageStore";
import { BA_TEMPLATES, fieldsFor } from "../src/workflow/ba/docxEngine";
import { baKey, type BaIdentity } from "../src/workflow/ba/documentRepository";
import type { WorkflowRole } from "../src/workflow/model";

const origin = "http://127.0.0.1:5174";
const PROVIDER: WorkflowRole = "Penyedia Jasa / Ketua Tim";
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
const seededRecords = Object.fromEntries([
  [baKey(internal), record(internal, "local-draft")],
  [baKey(joint), record(joint, "submitted-local")],
  [baKey(audit3), record(audit3, "submitted-local")],
]);
process.env.VITE_API_PROXY_TARGET="http://127.0.0.1:1";
const server=await createServer({configFile:fileURLToPath(new URL('../vite.config.ts',import.meta.url)),server:{host:'127.0.0.1',port:5174,strictPort:true}});
let browser:Awaited<ReturnType<typeof chromium.launch>>|undefined;
try {await server.listen();browser=await chromium.launch({headless:false});const context=await browser.newContext({viewport:null,acceptDownloads:true});
await context.addInitScript(({state,key,records,origin})=>{if(location.origin!==origin||sessionStorage.getItem('dm05-manual'))return;sessionStorage.setItem('dm05-manual','1');localStorage.setItem(key,JSON.stringify({activePackageId:state.project.id,activeRole:state.role,packages:{[state.project.id]:state}}));localStorage.setItem('jala-mutu-demo-session-v1','active');for(const [k,v] of Object.entries(records))localStorage.setItem(k,JSON.stringify(v));},{state,key:PACKAGE_STORE_KEY,records:seededRecords,origin});
const page=await context.newPage();await page.goto(origin+'/documents?testRoles=1',{waitUntil:'domcontentloaded'});await page.locator('main.documents-page').waitFor({timeout:60000});console.log('DM05: browser terisolasi, data UJI, port 5174. Pilih role melalui menu akun. Tutup Chromium untuk selesai.');await new Promise<void>(resolve=>{if(!browser!.isConnected())resolve();else{browser!.once('disconnected',()=>resolve());context.once('close',()=>resolve());page.once('close',()=>resolve());}});
}finally{await browser?.close();await server.close();}
