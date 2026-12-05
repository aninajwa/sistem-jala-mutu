/** A revised correction must not inherit execution/retest evidence from a failed attempt.
 * Historical decisions remain in workflow events; these are only the current-attempt fields. */
export function resetCorrectionAttempt() {
  return {
    retest: "Belum Diuji" as const,
    executionReference: undefined,
    executionResult: undefined,
    retestReference: undefined,
    retestFailureReason: undefined,
  };
}

/** Stable scope of the submitted version, independent of the current case phase. Logged in, the server counts
 * the submissions (attempts); otherwise this browser's events do. */
export function correctionAttemptNumber(events: readonly {object: string; action: string}[], caseId: string, attempts?: Record<string, number>): number {
  if (attempts && caseId in attempts) return attempts[caseId];
  return events.filter(e => e.object === caseId && e.action === "Ajukan tindakan koreksi untuk persetujuan").length;
}
