import type { PageProps } from "../../types";
import type { ServerPackageStage } from "../useServerPackageStages";

export type DashboardProps = PageProps & {
  /** Server mode: active stage per package from GET /paket-tahap (never derived from local demo state). */
  serverStages?: Record<string, ServerPackageStage> | null;
  canCreatePackage?: boolean;
  dashboardAuthenticated?: boolean;
  onCreatePackage?: () => void;
  onOpenCorrection?: (packageId: string, correctionId: string) => void;
};
