import type { OperationalWorkflowState, WorkflowEvent } from "../model";
import { workflowMutationError } from "../workflowMutationPermissions";
import { retainDecisionHistory } from "../workflowRevisions";
import { collectAuditChanges } from "./stageSupport";

/**
 * The pure part of useWorkflowStage's commit(): screen guard, decision history and the journal event.
 * Shared with the server journey script so it saves exactly what the screen saves.
 */
export function commitState(
  current: OperationalWorkflowState,
  updater: (current: OperationalWorkflowState) => OperationalWorkflowState,
  activity: string,
  object: string,
  eventId: string,
  selection: string,
): { state: OperationalWorkflowState; error?: undefined } | { state?: undefined; error: string } {
  const proposed = updater(current);
  if (proposed === current) return { state: current };
  const error = workflowMutationError(current, proposed, selection);
  if (error) return { error };
  const next = retainDecisionHistory(current, proposed);
  const changes = collectAuditChanges(current, next);
  const event: WorkflowEvent = {
    id: eventId,
    date: current.simulationDate,
    actor: current.role,
    action: activity,
    object,
    oldValue:
      changes
        .map((change) => `${change.path}: ${change.before}`)
        .join(" · ")
        .slice(0, 600) || "Tidak ada perubahan nilai",
    newValue:
      changes
        .map((change) => `${change.path}: ${change.after}`)
        .join(" · ")
        .slice(0, 600) || "Tidak ada perubahan nilai",
  };
  return { state: { ...next, events: [event, ...next.events] } };
}
