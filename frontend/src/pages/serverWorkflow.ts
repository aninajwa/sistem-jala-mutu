/** One entry point for the wired R28 stages: read all of them, map one commit to the calls of its stage. */
import type { OperationalWorkflowState } from '../workflow/model';
import { calibrationActions, loadServerCalibration, loadServerScope, runCalibrationActions, type CalibrationAction } from './serverCalibration';
import { loadServerPreparation, preparationActions, runPreparationActions, type ApiRequest, type PreparationAction } from './serverPreparation';

export type ServerActions = { stage: 'preparation'; actions: PreparationAction[] } | { stage: 'calibration'; actions: CalibrationAction[] };

export async function loadServerWorkflow(state: OperationalWorkflowState, signal?: AbortSignal, request?: ApiRequest) {
  const scoped = await loadServerScope(state, signal, request);
  const prepared = await loadServerPreparation(scoped, signal, request);
  return loadServerCalibration(prepared, signal, request);
}

/** Null when the commit touches nothing that is wired to the server. */
export function serverActions(prev: OperationalWorkflowState, next: OperationalWorkflowState): ServerActions | null {
  const preparation = preparationActions(prev, next);
  if (preparation) return { stage: 'preparation', actions: preparation };
  const calibration = calibrationActions(prev, next);
  if (calibration) return { stage: 'calibration', actions: calibration };
  return null;
}

export function runServerActions(packageId: string, actions: ServerActions, request?: ApiRequest) {
  return actions.stage === 'preparation'
    ? runPreparationActions(packageId, actions.actions, request)
    : runCalibrationActions(packageId, actions.actions, request);
}
