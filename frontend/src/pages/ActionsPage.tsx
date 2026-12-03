import type { Principal } from "../workflow/repository/contracts";
import type { PageProps } from "../types";
import CorrectionDashboard from "./corrections/CorrectionDashboard";

export type CorrectionPageProps = PageProps & {
  principal: Principal;
  onOpenCorrection: (
    packageId: string,
    correctionId: string
  ) => void;
};

export default function ActionsPage(props: CorrectionPageProps) {
  return <CorrectionDashboard {...props} />;
}