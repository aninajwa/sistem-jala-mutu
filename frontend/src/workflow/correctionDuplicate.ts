import type { CorrectionCase } from "./model";

// Free-text references and shared records identify candidates for comparison.
// Source-specific guards enforce identities in their own workflows.
const normalized = (value?: string) => value?.trim().replace(/\s+/g, " ").toLowerCase() ?? "";

export function possibleCorrectionDuplicates(next: CorrectionCase, cases: readonly CorrectionCase[]): CorrectionCase[] {
  return cases.filter(c => c.id !== next.id && c.status !== 'Ditutup' &&
    c.source === next.source && c.blockedStage === next.blockedStage &&
    c.road === next.road && c.surveyType === next.surveyType &&
    c.cyclePeriod === next.cyclePeriod && c.originPciMethod === next.originPciMethod &&
    (next.calibrationFinding ? c.calibrationFinding?.subject === next.calibrationFinding.subject :
      next.stagedActivityFinding ? c.stagedActivityFinding?.activityRef === next.stagedActivityFinding.activityRef :
      (!!next.linkedRecordId && c.linkedRecordId === next.linkedRecordId) ||
      (!!normalized(next.originReference) && normalized(c.originReference) === normalized(next.originReference)) ||
      (!normalized(next.originReference) || !normalized(c.originReference)) ||
      (!!normalized(next.stationing) && normalized(c.stationing) === normalized(next.stationing))));
}
