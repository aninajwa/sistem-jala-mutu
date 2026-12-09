import type { OperationalWorkflowState } from "../model";
import { baKey, type BaIdentity } from "../ba/documentIdentity";
import { scopedEvidenceFor } from "../ba/scopedEvidence";

/** Never invent activities or termin identifiers from a counter. Preserve stored legacy identities. */
export function documentScopeChoices(state: OperationalWorkflowState, base: BaIdentity, baseExists: boolean, requested?: BaIdentity): BaIdentity[] {
  const same = (id: BaIdentity) => id.packageId === state.project.id && id.packageId === base.packageId && id.kind === base.kind && id.survey === base.survey && id.period === base.period && id.auditLevel === base.auditLevel;
  const result = [...new Map((state.baScopedEvidence ?? [])
    .filter(e => same(e.identity) && !!(e.identity.activityRef || e.identity.acceptanceScope))
    .map(e => [baKey(e.identity),e.identity] as const)).values()].sort((a,b) => Number(!!scopedEvidenceFor(state,b)) - Number(!!scopedEvidenceFor(state,a)));
  if (!result.length || baseExists) result.push(base);
  // An archived document may outlive its source; allow its explicit identity to be read, not replaced.
  if (requested && same(requested) && !result.some(id=>baKey(id)===baKey(requested))) result.push(requested);
  return result;
}
export function documentScopeLabel(id: BaIdentity) {
  return id.activityRef ? `Kegiatan ${id.activityRef}` : id.acceptanceScope === "final" ? "Penerimaan akhir" : id.acceptanceScope ? `Penerimaan ${id.acceptanceScope}` : "Dokumen tanpa cakupan khusus";
}
