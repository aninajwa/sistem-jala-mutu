import test from "node:test";
import assert from "node:assert/strict";
import { INITIAL_WORKFLOW } from "../workflow/model";
import type { Principal } from "../workflow/repository/contracts";
import type { LocationRow } from "./serverPackageLocations";
import { mapLocationRows, monitoringScope, monitoringSnapshot } from "./monitoringP6aModel";

const packageById = (id: string) => ({
  ...structuredClone(INITIAL_WORKFLOW),
  project: {...structuredClone(INITIAL_WORKFLOW.project), id},
});
const roles: Principal["role"][] = ["Penyedia Jasa / Ketua Tim", "PIC Balai / Pengguna Jasa", "Direktorat / Pusat", "Admin"];
test("monitoring trusts scope from the principal and rejects mismatched package objects", () => {
  const packages = { ours: packageById("ours"), foreign: packageById("foreign"), mismatch: packageById("ours") };
  for (const role of roles) {
    const principal: Principal = {id:"actor", role, source:"server", packageIds:["ours","mismatch"], balaiIds:[]};
    assert.deepEqual(Object.keys(monitoringScope(packages, principal)), ["ours"]);
    assert.deepEqual(monitoringSnapshot(packages, {...principal, packageIds:[]}).rows, []);
  }
});
test("Admin and Penyedia do not receive comparative reviewer data", () => {
  for (const role of [roles[0], roles[3]]) {
    const principal: Principal = {id:"actor", role, source:"server", packageIds:["ours"], balaiIds:[]};
    const result = monitoringSnapshot({ours:packageById("ours")}, principal);
    assert.equal(result.rows.length, 1);
    assert.deepEqual(result.decisions, []);
    assert.deepEqual(result.history, []);
  }
});
test("official object references join only on the same package and location", () => {
  const location: LocationRow = {lokasi_id: 201, paket_id: 10, ruas_id: 11, jenis_survei_id: 7, semester: 1,
    jembatan_id: 8, lereng_id: null, nomor_ruas: "001", nama_ruas: "Ruas uji", kode_survei: "JEMBATAN", nama_survei: "Jembatan"};
  const object = {objek_id: 301, lokasi_id: 201, versi: 2, linked: true, referensi_objek: "J-01", referensi_sumber: "Master", varian: null, aktif: true};
  const objects = {paket_id: 10, locations: [], scope_version: 1, objects: [object, {...object, objek_id: 302, lokasi_id: 202}]};
  assert.deepEqual(mapLocationRows([location], {enabled:true, data:objects})[0].objects, [object]);
  assert.deepEqual(mapLocationRows([location], {enabled:true, data:{...objects,paket_id:12}})[0].objects, []);
  assert.deepEqual(mapLocationRows([location], {enabled:false, data:null})[0].objects, []);
});

test("filter Balai tanpa referensi cocok dengan baris laporan", async () => {
  const { readLocalReports } = await import("../reports/adapter");
  const { EMPTY_FILTER } = await import("../reports/model");
  const { filterReport } = await import("../reports/query");
  const state = packageById("ours");
  state.project.balai = "";
  const principal: Principal = {id:"actor",role:roles[1],source:"local-test",packageIds:["ours"],balaiIds:[]};
  const packages = {ours:state};
  const group = monitoringSnapshot(packages, principal).rows[0].balai;
  assert.ok(filterReport(readLocalReports(packages,principal,"stages").rows.stages,{...EMPTY_FILTER,balai:group}).length > 0);
});
