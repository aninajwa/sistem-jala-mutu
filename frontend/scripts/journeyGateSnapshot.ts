import { evaluateStageGate, type WorkflowStage } from '../src/workflow/workflowGate';
import type { OperationalWorkflowState } from '../src/workflow/model';

/** Evaluate against the captured browser evidence, without writing to browser storage. */
export function journeyGateSnapshot(state: OperationalWorkflowState, stage: WorkflowStage, entries: Record<string,string>) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const snapshot = new Map(Object.entries(entries));
  const storage: Storage = {
    get length() { return snapshot.size; },
    key: index => [...snapshot.keys()][index] ?? null,
    getItem: key => snapshot.get(key) ?? null,
    setItem: () => { throw new Error('Journey evidence snapshot is read-only'); },
    removeItem: () => { throw new Error('Journey evidence snapshot is read-only'); },
    clear: () => { throw new Error('Journey evidence snapshot is read-only'); },
  };
  Object.defineProperty(globalThis, 'localStorage', {configurable:true, value:storage});
  try { return evaluateStageGate(state, stage); }
  finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
}
