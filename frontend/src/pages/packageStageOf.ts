import type { OperationalWorkflowState } from '../workflow/model';
import { derivePackageStage } from '../workflow/packageStore';
import type { ServerPackageStage } from './useServerPackageStages';

/** Server mode: the stage from GET /paket-tahap; otherwise the stage derived from local state. */
export function packageStageOf(state: OperationalWorkflowState, stages: Record<string, ServerPackageStage> | null | undefined): string {
  return stages?.[state.project.id]?.tahap ?? derivePackageStage(state);
}
