/** One entry point for the wired R28 stages: read all of them, map one commit to the calls of its stage. */
import type { OperationalWorkflowState } from '../workflow/model';
import { calibrationActions, loadServerCalibration, loadServerScope, runCalibrationActions, type CalibrationAction } from './serverCalibration';
import { loadServerPreparation, preparationActions, runPreparationActions, type ApiRequest, type PreparationAction } from './serverPreparation';
import {
  browserAnswerStore, loadServerStage1Review, runStage1ReviewActions, stage1ReviewActions,
  type AnswerStore, type Stage1ReviewAction,
} from './serverStage1Review';

export type ServerActions =
  | { stage: 'preparation'; actions: PreparationAction[] }
  | { stage: 'calibration'; actions: CalibrationAction[] }
  | { stage: 'calibrationReview'; actions: Stage1ReviewAction[] };

export async function loadServerWorkflow(state: OperationalWorkflowState, signal?: AbortSignal, request?: ApiRequest, answers: AnswerStore = browserAnswerStore) {
  const scoped = await loadServerScope(state, signal, request);
  const prepared = await loadServerPreparation(scoped, signal, request);
  const calibrated = await loadServerCalibration(prepared, signal, request);
  return loadServerStage1Review(calibrated, signal, request, answers);
}

/** Null when the commit touches nothing that is wired to the server. */
export function serverActions(prev: OperationalWorkflowState, next: OperationalWorkflowState, answers: AnswerStore = browserAnswerStore): ServerActions | null {
  const preparation = preparationActions(prev, next);
  if (preparation) return { stage: 'preparation', actions: preparation };
  const calibration = calibrationActions(prev, next);
  if (calibration) return { stage: 'calibration', actions: calibration };
  const review = stage1ReviewActions(prev, next, answers);
  if (review) return { stage: 'calibrationReview', actions: review };
  return null;
}

export function runServerActions(packageId: string, actions: ServerActions, request?: ApiRequest) {
  if (actions.stage === 'preparation') return runPreparationActions(packageId, actions.actions, request);
  if (actions.stage === 'calibration') return runCalibrationActions(packageId, actions.actions, request);
  return runStage1ReviewActions(packageId, actions.actions, request);
}
