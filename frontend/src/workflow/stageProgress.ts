import { PACKAGE_WORKFLOW_ITEMS } from './roleNavigation';

/**
 * Colour of one stage in the package stepper, from the package position (derivePackageStage):
 * done = green (stage passed), running = yellow (Verval 14 hari is in its period),
 * partial = yellow (package at Tahap 1 and some, not all, surveys finished it), undefined = no mark.
 */
export function stageProgress(
  process: string,
  code: string,
  surveys?: { done: number; total: number },
): 'done' | 'running' | 'partial' | undefined {
  if (process === 'Selesai') return 'done';
  const order = PACKAGE_WORKFLOW_ITEMS.map(item => item.code as string);
  const at = order.indexOf(process), index = order.indexOf(code);
  if (at < 0 || index < 0) return undefined;
  if (index < at) return 'done';
  if (code === 'Tahap 3B' && process === 'Tahap 3B') return 'running';
  if (code === 'Tahap 1' && process === 'Tahap 1' && surveys && surveys.done > 0 && surveys.done < surveys.total) return 'partial';
  return undefined;
}
