import type { AuditLevel } from './model';

/** Resolve by business identity, not transport array order. Ambiguous levels are not actionable. */
export function uniqueAuditLevel(audits: readonly AuditLevel[], level: 1 | 2 | 3): AuditLevel | undefined {
  const matches = audits.filter(audit => audit.level === level);
  return matches.length === 1 ? matches[0] : undefined;
}

/** One current passing decision for each required audit level; missing or duplicate levels are not valid. */
export function validAuditLevels(audits: readonly AuditLevel[]): number[] {
  return ([1, 2, 3] as const).filter(level => {
    const audit = uniqueAuditLevel(audits, level);
    return audit?.status === 'Lulus' && !audit.requiresReview;
  });
}
export function auditsComplete(audits: readonly AuditLevel[]): boolean {
  return audits.length === 3 && validAuditLevels(audits).length === 3;
}

/** KAK 2026 §11.10.5: internal audit precedes delivery to Balai. */
export function auditLevelPassed(audits: readonly AuditLevel[], level: 1 | 2 | 3): boolean {
  return validAuditLevels(audits).includes(level);
}
/** Termin III explicitly includes BA verval Direktorat in the KAK output table. */
export function directorateVervalRecorded(audits: readonly AuditLevel[]): boolean {
  return auditLevelPassed(audits, 3) && !!audits.find(a => a.level === 3)?.baNumber.trim();
}
