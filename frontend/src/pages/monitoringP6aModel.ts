import type { Principal } from "../workflow/repository/contracts";
import { derivePackageStage } from "../workflow/packageStore";
import { evaluateStageGate, type WorkflowStage } from "../workflow/workflowGate";
import { canAnalyze, qualityHistory, qualityReviewScope, qualityRows, validScope, type QualityScope } from "./qualityAnalysis";
import type { LocationRow } from "./serverPackageLocations";
import type { WorkObjectsSnapshot } from "./serverWorkObjects";

const stages = new Set<WorkflowStage>(["Tahap 0", "Tahap 1", "Tahap 2", "Tahap 3A", "Tahap 3B", "Tahap 4", "Tahap 5", "Tahap 6"]);

export function monitoringScope(packages: QualityScope, principal: Principal) {
  const assigned = new Set(principal.packageIds);
  return Object.fromEntries(Object.entries(validScope(packages)).filter(([id]) => assigned.has(id)));
}

export function monitoringSnapshot(packages: QualityScope, principal: Principal) {
  const scope = monitoringScope(packages, principal);
  const rows = Object.values(scope).map(state => {
    const stage = derivePackageStage(state);
    const gate = stages.has(stage as WorkflowStage) && principal.role !== "Admin"
      ? evaluateStageGate(state, stage as WorkflowStage, principal.role)
      : undefined;
    return {
      id: state.project.id,
      name: state.project.packageName,
      balai: state.project.balai || "Belum ditentukan",
      provider: state.project.contractor || "Belum dicatat",
      surveys: state.project.surveyTypes,
      stage,
      waiting: gate?.waitingFor,
      blockers: gate?.canWork ? gate.blockers : [],
    };
  });
  const decisions = canAnalyze(principal.role)
    ? qualityReviewScope(qualityRows(scope, principal.role), "stage")
    : [];
  const history = canAnalyze(principal.role) ? qualityHistory(scope, principal.role) : [];
  return { scope, rows, decisions, history };
}

export function mapLocationRows(locations: LocationRow[], objects: WorkObjectsSnapshot | undefined) {
  return locations.map(location => ({
    ...location,
    objects: objects?.enabled && objects.data.paket_id === location.paket_id
      ? objects.data.objects.filter(object => object.lokasi_id === location.lokasi_id)
      : [],
  }));
}
