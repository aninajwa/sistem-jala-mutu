import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_WORKFLOW, type OperationalWorkflowState } from '../model';
import type { Principal } from '../repository/contracts';
import { PROVIDER, BALAI, emptyConfig } from './notificationEvents';
import { currentTasks } from './currentTasks';
import { obligationTasks } from './obligationTasks';
import { evaluateStageGate } from '../workflowGate';

function serverPackage(): OperationalWorkflowState {
  const s = structuredClone(INITIAL_WORKFLOW);
  s.project.id = '14'; s.project.balai = 'B'; s.project.surveyTypes = ['IRI'];
  s.project.surveyStartDate = '2026-11-01'; s.project.surveyEndDate = '2026-11-28'; // two periods
  s.serverVerval = { scheduleVersion: 3, versions: {}, statuses: {}, answers: {}, fields: {} };
  s.cycleHistory = {}; s.activeCyclePeriod = 1;
  return s;
}
const server = (role: Principal['role']): Principal => ({ id: 'server:7', role, source: 'server', packageIds: ['14'], balaiIds: [] });
const done = (s: OperationalWorkflowState) => ({ ...s.cycle, periodCompleted: true, consistency: 'Konsisten' as const, userReview: 'Sesuai' as const, certificateId: 'BA-1', heldRecordIds: [], requiresReview: false, reviewPendingTypes: [] });

test('logged in without local notification settings: package access on the server is the assignment', () => {
  const s = serverPackage();
  s.cycle.periodCompleted = true; s.cycle.userReview = 'Belum Diperiksa';
  const tasks = currentTasks({ '14': s }, emptyConfig(), server(BALAI), []);
  assert.ok(tasks.some(t => t.target.module === 'workflow' && t.target.period === 1), 'PIC sees the period to review');
  assert.equal(currentTasks({ '14': s }, emptyConfig(), { ...server(BALAI), packageIds: [] }, []).length, 0, 'not for packages outside access');
});

test('a period that ended unfilled is a Penyedia task when the schedule comes from the server', () => {
  const s = serverPackage();
  const work = obligationTasks({ '14': s }, emptyConfig(), server(PROVIDER), '2026-11-20');
  assert.ok(work.some(t => t.target.module === 'workflow' && t.target.period === 1 && t.status === 'Terlambat'), JSON.stringify(work.map(t => [t.title, t.status])));
  delete s.serverVerval;
  assert.equal(obligationTasks({ '14': s }, emptyConfig(), server(PROVIDER), '2026-11-20').length, 0, 'local schedules still need confirmation by Admin');
});

test('Tahap 3B is complete only when every scheduled period is reviewed', () => {
  const s = serverPackage();
  s.productionApproval = 'Disetujui';
  s.activeCyclePeriod = 2; s.cycle = done(s);
  const blocked = evaluateStageGate(s, 'Tahap 3B');
  assert.equal(blocked.readyToComplete, false, 'period 1 is not reviewed yet');
  assert.ok(blocked.blockers.some(b => /periode 1/.test(b)), blocked.blockers.join(' | '));
  s.cycleHistory = { '1': done(s) };
  assert.equal(evaluateStageGate(s, 'Tahap 3B').blockers.some(b => /periode/.test(b)), false);
});
