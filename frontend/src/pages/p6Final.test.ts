import test from "node:test";
import assert from "node:assert/strict";
import { createDemoWorkflow } from "../workflow/demoScenario";
import { documentQuestions, sourceDocument } from "../workflow/sourceDocumentModel";
import { checklistIndicators, criteriaRows, summarizeCriteria } from "./criteriaMonitoring";
import { readPackageGeography } from "./packageGeographyRead";
import { ApiError } from "../auth/client";
import { createReportCsv } from "../reports/export";
import { EMPTY_FILTER } from "../reports/model";
import { readLocalReports } from "../reports/adapter";
import type { Principal } from "../workflow/repository/contracts";

const role = "Direktorat / Pusat";
const state = createDemoWorkflow("start");
state.project.id = "32";
state.project.surveyTypes = ["IRI", "PCI"];
const principal: Principal = {id:"tester", role, source:"server", packageIds:["32"], balaiIds:[]};
const document = sourceDocument("IRI", "staged")!;
const question = documentQuestions(document).find(q => q.options.includes("Ya") && q.options.includes("Tidak") && !q.multiple);
assert.ok(question, "requires a verified binary question from the IRI source");

test("criteria distinguish positive, adverse and unknown states with explicit denominator", () => {
  const projection = (answer: string) => checklistIndicators(document, {[question.id]: answer}, state.project).find(row => row.questionId === question.id)!;
  assert.equal(projection("Ya").status, "Terpenuhi");
  assert.equal(projection("Tidak").status, "Tidak terpenuhi");
  assert.equal(projection("").status, "Belum dinilai");
  assert.equal(projection("Arbitrary").status, "Belum dinilai");
  assert.deepEqual(summarizeCriteria([projection("Ya"), projection("Tidak"), projection(""), {status:"Tidak berlaku"}]),
    {met:1, failed:1, pending:1, excluded:1, assessed:2});
  assert.deepEqual(checklistIndicators({...document, sha256:"different"}, {[question.id]:"Ya"}, state.project), []);
});

test("criteria and CSV use authoritative snapshots with scope, survey and stage filters", () => {
  const record = {...state, serverSubmission:{version:4,fields:[],answers:{"IRI:staged":{[question.id]:"Tidak"},"PCI:staged":{[question.id]:"Ya"}}}};
  const data = {"32":record, "90":{...record, project:{...record.project,id:"90"}}};
  const rows = criteriaRows({"32":record}, role, true);
  assert.ok(rows.some(row => row.questionId === question.id && row.status === "Tidak terpenuhi"));
  assert.ok(rows.every(row => row.survey === "IRI"), "unknown PCI method is never inferred");
  assert.equal(criteriaRows({"32":state}, role, true).length, 0);
  assert.equal(criteriaRows({"32":record}, "Admin", true).length, 0);
  const file = createReportCsv(data, principal, "criteria", {...EMPTY_FILTER, stage:"Tahap 4", status:"Tidak terpenuhi"});
  assert.equal(file.count, 1);
  assert.match(file.content, /Tidak terpenuhi/);
  assert.doesNotMatch(file.content, /"90"/);
  assert.match(file.content, /dimuat dari server/);
  assert.throws(() => createReportCsv(data, principal, "criteria", {...EMPTY_FILTER, stage:"Tahap 5"}), /Tidak ada rekaman/);
  assert.equal(readLocalReports(data,{...principal,role:"Admin"},"history").denied, true);
});

test("503 location fallback returns assigned roads without inventing survey or geometry", async () => {
  const calls: string[] = [];
  const road = {ruas_id:4, nomor_ruas:"001", nama_ruas:"Ruas uji"};
  const request = async <T,>(path:string) => {
    calls.push(path);
    if (calls.length === 1) throw new ApiError(503,"Unavailable");
    return {data:[road]} as T;
  };
  const signal = new AbortController().signal;
  const result = await readPackageGeography("32", signal, request);
  assert.deepEqual(calls, ["/paket/32/lokasi-pekerjaan","/paket/32/ruas-jalan"]);
  assert.deepEqual(result.roadOnly,[road]);
  assert.equal(result.locations,undefined);
  await assert.rejects(readPackageGeography("32", signal, async () => { throw new ApiError(403,"Denied"); }),
    (error: unknown) => error instanceof ApiError && error.status === 403);
});
