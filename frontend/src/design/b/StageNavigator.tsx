import { useEffect, useState } from "react";
import { Layers3, ChevronDown } from "lucide-react";
import { useCompact } from "./useCompact";
import { PACKAGE_WORKFLOW_ITEMS } from "../../workflow/roleNavigation";
import { stageProgress } from "../../workflow/stageProgress";
export function StageNavigator({
  selection,
  process,
  onNavigate,
  surveyProgress,
}: {
  selection?: string;
  process: string;
  onNavigate?: (selection: string) => void;
  /** Surveys that finished Tahap 1 (done) of the package scope (total). */
  surveyProgress?: { done: number; total: number };
}) {
  const compact = useCompact(),
    [open, setOpen] = useState(!compact);
  useEffect(() => setOpen(!compact), [compact]);
  const active = PACKAGE_WORKFLOW_ITEMS.find(
    (item) => item.selection === selection,
  );
  return (
    <details
      className="b-stage-menu"
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>
        <Layers3 size={16} />
        <span>
          {active
            ? `${active.code} · ${active.selection.split(":")[1]}`
            : "Pilih tahap paket"}
        </span>
        <ChevronDown size={16} />
      </summary>
      <nav className="jm-stage-stepper" aria-label="Tahapan paket">
        {PACKAGE_WORKFLOW_ITEMS.map((item) => {
          const progress = stageProgress(process, item.code, surveyProgress);
          const label =
            progress === "partial" && surveyProgress
              ? `${surveyProgress.done}/${surveyProgress.total} survei`
              : item.selection.split(":")[1];
          return (
            <button
              type="button"
              key={item.code}
              className={progress ? `is-${progress}` : undefined}
              aria-current={item.selection === selection ? "step" : undefined}
              aria-label={`${item.code} · ${label}${progress === "done" ? " · selesai" : progress === "running" ? " · sedang berjalan" : progress === "partial" ? " · sebagian survei selesai" : ""}`}
              title={item.actorHint}
              onClick={() => onNavigate?.(item.selection)}
              data-testid={`stage-nav-${item.code.replace("Tahap ", "")}`}
            >
              <span>{item.code.replace("Tahap ", "")}</span>
              <strong>{label}</strong>
            </button>
          );
        })}
      </nav>
    </details>
  );
}
