import type { OperationalWorkflowState, SurveyType, WorkflowRole } from "../workflow/model";
import { documentQuestions, sourceDocument, sourceDocumentKey, sourceQuestionSelection, type SourceDocument } from "../workflow/sourceDocumentModel";
import { sourceQuestionConcern } from "../workflow/sourceConcernEvaluation";
import { sourceFieldRules, sourcePolicy, sourceRuleActive, validateSourceDocument } from "../workflow/sourceFormValidation";
import { submittedPciMethod } from "../workflow/pciCalibrationMethod";
import { readLocal } from "../workflow/repository/localPersistence";
import { stagedSurveyReviewMode } from "../workflow/stagedReviewPolicy";
import { canAnalyze, validScope, type QualityScope } from "./qualityAnalysis";

export type CriterionStatus = "Terpenuhi" | "Tidak terpenuhi" | "Tidak berlaku" | "Belum dinilai";
export type Criterion = {
  id: string; packageId: string; balai: string; provider: string; survey: SurveyType;
  stage: string; period?: number; auditLevel?: 1 | 2 | 3; documentId: string; questionId: string;
  label: string; status: CriterionStatus; answer: string; source: string;
};

const explicitNA = /^(?:N\/?A|Tidak berlaku|Tidak relevan|Tidak diperlukan|Tidak ada data (?:historis|sebelumnya))$/i;
const explicitPass = /^(?:Ya|Sesuai|Memenuhi(?: syarat)?|Lulus)$/i;

export function checklistIndicators(document: SourceDocument, answers: Record<string, string>, project: OperationalWorkflowState["project"]) {
  const policy = sourcePolicy(document);
  if (!policy || policy.sha256 !== document.sha256) return [];
  const rules = sourceFieldRules(document);
  const byId = new Map(rules.map(rule => [rule.id, rule]));
  const issues = new Set(validateSourceDocument(document, answers, project).issues.map(issue => issue.id));
  return documentQuestions(document).flatMap(question => {
    const rule = byId.get(question.id);
    if (!rule) return [];
    const answer = answers[question.id] ?? "";
    const selections = sourceQuestionSelection(question, answer);
    const active = sourceRuleActive(rule, answers, rules, project);
    const excluded = rule.conditions?.some(condition => condition.key && answers[condition.key] === "no"
      || condition.answer && !!answers[condition.answer] && !condition.values?.includes(answers[condition.answer]));
    let status: CriterionStatus = "Belum dinilai";
    if (!active && excluded) status = "Tidak berlaku";
    else if (active && !issues.has(question.id) && selections.length) {
      if (selections.every(value => explicitNA.test(value))) status = "Tidak berlaku";
      else if (sourceQuestionConcern(question, answer, true, policy.concernValues?.[question.id])) status = "Tidak terpenuhi";
      else if (selections.every(value => explicitPass.test(value)) &&
        question.options.some(value => sourceQuestionConcern(question, value, true, policy.concernValues?.[question.id]))) status = "Terpenuhi";
    }
    return [{questionId: question.id, label: `${question.number} ${question.label}`.trim(), answer: selections.join(", "), status}];
  });
}

export function criteriaRows(input: QualityScope, role: WorkflowRole, server: boolean, surveyFilter = ""): Criterion[] {
  if (!canAnalyze(role)) return [];
  const result: Criterion[] = [];
  for (const state of Object.values(validScope(input))) {
    const {project} = state;
    const method = submittedPciMethod(state.serverStage1Review?.submittedAnswers?.PCI);
    function append(survey: SurveyType, phase: string, stage: string, data?: Record<string, string>, period?: number, level?: 1 | 2 | 3) {
      // On the server, missing snapshots and unknown PCI methods are not replaced with browser-local inputs.
      if (server && (!data || survey === "PCI" && !method)) return;
      const document = sourceDocument(survey, phase, method ? method === "manual" : state.productionTests.PCI.pciManual !== false, level);
      if (!document) return;
      const scope = level ? `${project.id}::audit-${level}` : period && period !== 1 ? `${project.id}::period-${period}` : project.id;
      const answers = data ?? readLocal<Record<string, string>>(sourceDocumentKey(scope, document.id),
        document.derivedFrom ? readLocal(sourceDocumentKey(scope, document.derivedFrom), {}) : {});
      // No instantiated form in this period.
      if (!Object.keys(answers).length) return;
      for (const item of checklistIndicators(document, answers, project)) {
        result.push({...item, packageId: project.id, balai: project.balai || "Belum ditentukan", provider: project.contractor || "Belum dicatat",
          survey, stage, period, auditLevel: level, documentId: document.id, source: document.source,
          id: JSON.stringify([project.id, document.id, survey, stage, period, level, item.questionId])});
      }
    }
    const periods = new Set(Object.keys({...state.cycleHistory, [String(state.activeCyclePeriod ?? 1)]: state.cycle}).map(Number));
    for (const survey of new Set(project.surveyTypes)) {
      if (surveyFilter && surveyFilter !== survey) continue;
      append(survey, "calibration", "Tahap 1", state.serverStage1Review?.submittedAnswers?.[survey]);
      for (const period of periods) {
        if (!Number.isSafeInteger(period) || period < 1) continue;
        for (const phase of ["consistency", "internal", "periodic14"]) {
          append(survey, phase, "Tahap 3B", state.serverVerval?.answers[period]?.[`${survey}:${phase}`], period);
        }
      }
      if (stagedSurveyReviewMode(survey, method ? method === "manual" : state.productionTests.PCI.pciManual !== false) === "source-form") {
        append(survey, "staged", "Tahap 4", state.serverSubmission?.answers[`${survey}:staged`]);
      }
      for (const level of [1, 2, 3] as const) {
        if (level === 3 && role !== "Direktorat / Pusat") continue;
        append(survey, "audit", "Tahap 5", state.serverAudit?.answers[level]?.[`${survey}:audit`], undefined, level);
      }
    }
  }
  return result;
}

export function summarizeCriteria(rows: readonly Pick<Criterion, "status">[]) {
  const counts = {met: 0, failed: 0, excluded: 0, pending: 0};
  for (const {status} of rows) {
    if (status === "Terpenuhi") counts.met++;
    else if (status === "Tidak terpenuhi") counts.failed++;
    else if (status === "Tidak berlaku") counts.excluded++;
    else counts.pending++;
  }
  return {...counts, assessed: counts.met + counts.failed};
}
