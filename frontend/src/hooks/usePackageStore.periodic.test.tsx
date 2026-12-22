// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, MutationOutcomeUnknown } from '../auth/client';
import { createDemoWorkflow } from '../workflow/demoScenario';
import { PERIODIC_FINDING_ACTION, PERIODIC_REVIEW_ACTION, reviewSurvey } from '../workflow/periodicReview';
import type { OperationalWorkflowState, SurveyType, VervalCycle } from '../workflow/model';
import { usePackageStore } from './usePackageStore';

const mocks = vi.hoisted(() => ({ packages: vi.fn(), load: vi.fn(), save: vi.fn() }));
vi.mock('../pages/serverPackages', async importOriginal => ({
  ...await importOriginal<typeof import('../pages/serverPackages')>(),
  loadServerPackages: mocks.packages,
}));
vi.mock('../pages/serverCorrections', async importOriginal => ({
  ...await importOriginal<typeof import('../pages/serverCorrections')>(),
  loadOpenCorrections: async (packages: unknown) => packages,
}));
vi.mock('../pages/serverWorkflow', async importOriginal => ({
  ...await importOriginal<typeof import('../pages/serverWorkflow')>(),
  loadServerWorkflowParts: mocks.load,
  runServerActions: mocks.save,
  serverActions: (current: OperationalWorkflowState, next: OperationalWorkflowState) =>
    ({ stage: 'verval', version: current.serverVerval?.versions[1], next }),
}));
vi.mock('../workflow/access/workflowMutationGuard', () => ({ workflowMutationError: () => undefined }));

const PIC = 'PIC Balai / Pengguna Jasa' as const;
const update = (type: SurveyType, patch: Partial<VervalCycle>) => (state: OperationalWorkflowState) => ({
  ...state,
  cycle: { ...state.cycle, ...reviewSurvey(state.cycle, type, patch, state.simulationDate) },
});

let stored: OperationalWorkflowState;
beforeEach(() => {
  vi.resetAllMocks();
  stored = { ...createDemoWorkflow('complete'), role: PIC, activeCyclePeriod: 1 };
  stored.project.id = '46';
  stored.cycle.selectedTypes = ['IRI', 'PCI'];
  stored.cycle.surveyReviews = {};
  stored.serverVerval = { scheduleVersion: 1, versions: { 1: 4 }, statuses: { 1: 'DIAJUKAN' }, answers: {}, fields: {} };
  mocks.packages.mockResolvedValue({ '46': stored });
  mocks.load.mockImplementation(async () => ({ state: stored, issues: [] }));
  mocks.save.mockImplementation(async (_id, action) => {
    stored = { ...action.next, serverVerval: { ...stored.serverVerval!, versions: { 1: action.version + 1 } } };
  });
});
afterEach(cleanup);

async function boot() {
  const { result } = renderHook(() => usePackageStore(PIC));
  await waitFor(() => expect(result.current.workflow.project.id).toBe('46'));
  await waitFor(() => expect(result.current.serverLoading).toBe(false));
  return result;
}

describe('authenticated PIC periodic save queue', () => {
  it('waits for server reread before building the decision and does not erase a sibling note', async () => {
    const result = await boot();
    let release!: () => void;
    const previous = mocks.save.getMockImplementation()!;
    mocks.save.mockImplementationOnce(async (...args) => {
      await new Promise<void>(resolve => { release = resolve; });
      return previous(...args);
    });
    act(() => {
      result.current.updateWorkflow(update('IRI', { userReviewNote: 'Catatan dari Balai' }), PERIODIC_REVIEW_ACTION, '46');
      result.current.updateWorkflow(current => {
        expect(current.cycle.surveyReviews?.IRI?.note).toBe('Catatan dari Balai');
        expect(current.serverVerval?.versions[1]).toBe(5);
        return update('IRI', { userReview: 'Temuan' })(current);
      }, PERIODIC_FINDING_ACTION, 'kasus');
      result.current.updateWorkflow(update('PCI', { userReviewNote: 'Catatan lain' }), PERIODIC_REVIEW_ACTION, '46');
    });
    expect(mocks.save).toHaveBeenCalledTimes(1);
    await act(async () => release());
    await waitFor(() => expect(stored.cycle.surveyReviews?.PCI?.note).toBe('Catatan lain'));
    expect(stored.cycle.surveyReviews?.IRI).toMatchObject({ note: 'Catatan dari Balai', decision: 'Temuan' });
    expect(mocks.save.mock.calls.map(call => call[1].version)).toEqual([4, 5, 6]);
  });

  for (const status of [409, 503, 'timeout'] as const) {
    it(`reloads without replaying dependent writes after ${status}`, async () => {
      const result = await boot();
      const initialLoads = mocks.load.mock.calls.length;
      let fail!: (error: unknown) => void;
      mocks.save.mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; }));
      const pending = vi.fn(update('PCI', { userReviewNote: 'Belum dikirim' }));
      act(() => {
        result.current.updateWorkflow(update('IRI', { userReviewNote: 'Belum dikonfirmasi' }), PERIODIC_REVIEW_ACTION, '46');
        result.current.updateWorkflow(pending, PERIODIC_REVIEW_ACTION, '46');
      });
      await act(async () => fail(status === 'timeout' ? new MutationOutcomeUnknown() : new ApiError(status, 'Penulisan ditolak')));
      await waitFor(() => expect(result.current.mutationError).toMatch(/berikutnya belum dikirim/));
      expect(mocks.load.mock.calls.length).toBeGreaterThan(initialLoads);
      expect(mocks.save).toHaveBeenCalledTimes(1);
      expect(pending).not.toHaveBeenCalled();
      expect(result.current.workflow.cycle.surveyReviews?.IRI).toBeUndefined();
    });
  }
});
