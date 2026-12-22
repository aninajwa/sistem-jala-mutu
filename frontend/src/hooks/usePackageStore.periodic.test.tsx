// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, MutationOutcomeUnknown } from '../auth/client';
import { applyServerCorrections, correctionActions } from '../pages/serverCorrections';
import { defaultCase } from '../workflow/correctionDefaults';
import { createDemoWorkflow } from '../workflow/demoScenario';
import { PERIODIC_FINDING_ACTION, PERIODIC_REVIEW_ACTION, reviewSurvey } from '../workflow/periodicReview';
import type { OperationalWorkflowState, SurveyType, VervalCycle } from '../workflow/model';
import { usePackageStore } from './usePackageStore';

const mocks = vi.hoisted(() => ({ packages: vi.fn(), load: vi.fn(), save: vi.fn(), actions: vi.fn(), saveCases: vi.fn(), readCases: vi.fn() }));
vi.mock('../pages/serverPackages', async importOriginal => ({
  ...await importOriginal<typeof import('../pages/serverPackages')>(),
  loadServerPackages: mocks.packages,
}));
vi.mock('../pages/serverCorrections', async importOriginal => ({
  ...await importOriginal<typeof import('../pages/serverCorrections')>(),
  loadOpenCorrections: async (packages: unknown) => packages,
  runCorrectionActions: mocks.saveCases,
  readServerCases: mocks.readCases,
}));
vi.mock('../pages/serverWorkflow', async importOriginal => ({
  ...await importOriginal<typeof import('../pages/serverWorkflow')>(),
  loadServerWorkflowParts: mocks.load,
  runServerActions: mocks.save,
  serverActions: mocks.actions,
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
  stored.cycle.selectedTypes = ['IRI', 'PCI', 'RNI', 'Lereng'];
  stored.cycle.surveyReviews = {};
  stored.serverVerval = { scheduleVersion: 1, versions: { 1: 4 }, statuses: { 1: 'DIAJUKAN' }, answers: {}, fields: {} };
  mocks.packages.mockResolvedValue({ '46': stored });
  mocks.load.mockImplementation(async state => ({ state: state.project.id === '46' ? stored : state, issues: [] }));
  mocks.actions.mockImplementation((current, next) =>
    ({ stage: 'verval', version: current.serverVerval?.versions[1], next }));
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


  for (const outcome of ['ditolak', 'tanpa perubahan', 'adaptor kosong'] as const) {
    it(`drains the next survey after a middle item is ${outcome}`, async () => {
      const result = await boot();
      let release!: () => void;
      const save = mocks.save.getMockImplementation()!;
      mocks.save.mockImplementationOnce(async (...args) => {
        await new Promise<void>(resolve => { release = resolve; });
        return save(...args);
      });
      const validation = vi.fn();
      const skipped = vi.fn((current: OperationalWorkflowState) => {
        if (outcome === 'ditolak') validation('Uraian temuan wajib diisi sebelum meminta perbaikan.');
        return outcome === 'adaptor kosong' ? { ...current } : current;
      });
      if (outcome === 'adaptor kosong') {
        const plan = mocks.actions.getMockImplementation()!;
        mocks.actions.mockImplementation((before, after) =>
          before.cycle === after.cycle ? null : plan(before, after));
      }
      act(() => {
        result.current.updateWorkflow(update('PCI', { userReviewNote: 'Catatan PCI' }), PERIODIC_REVIEW_ACTION, '46');
        result.current.updateWorkflow(skipped, PERIODIC_FINDING_ACTION, 'RNI');
        result.current.updateWorkflow(update('Lereng', { userReviewNote: 'Catatan Lereng' }), PERIODIC_REVIEW_ACTION, '46');
      });
      await act(async () => release());
      await waitFor(() => expect(stored.cycle.surveyReviews?.Lereng?.note).toBe('Catatan Lereng'));
      expect(stored.cycle.surveyReviews?.PCI?.note).toBe('Catatan PCI');
      expect(stored.cycle.surveyReviews?.RNI).toBeUndefined();
      expect(skipped).toHaveBeenCalledTimes(1);
      if (outcome === 'ditolak') expect(validation).toHaveBeenCalledWith(expect.stringMatching(/Uraian temuan/));
      expect(result.current.mutationError).toBe('');
      expect(mocks.save.mock.calls.map(call => call[1].version)).toEqual([4, 5]);
    });
  }

  it('suppresses an adapter no-op with only a correction journal entry but reports unsupported changes', async () => {
    const result = await boot();
    mocks.actions.mockReturnValue(null);
    act(() => result.current.updateWorkflow(current => ({
      ...current,
      events: [{id:'repeat', date:current.simulationDate, actor:current.role,
        action:'Catat rencana tindakan', object:'kasus', oldValue:'', newValue:''}, ...current.events],
    }), 'Catat rencana tindakan', 'kasus'));
    expect(result.current.mutationError).toBe('');
    expect(mocks.save).not.toHaveBeenCalled();
    act(() => result.current.updateWorkflow(current => ({
      ...current, project:{...current.project, packageName:'Perubahan yang berbeda'},
    }), 'Perubahan tidak didukung', '46'));
    expect(result.current.mutationError).toMatch(/belum tersambung/);
  });

  it('does not dispatch an old-package edit after switching package while a write is pending', async () => {
    const other = { ...stored, project: { ...stored.project, id: '52' } };
    mocks.packages.mockResolvedValue({ '46': stored, '52': other });
    const result = await boot();
    let release!: () => void;
    const save = mocks.save.getMockImplementation()!;
    mocks.save.mockImplementationOnce(async (...args) => {
      await new Promise<void>(resolve => { release = resolve; });
      return save(...args);
    });
    const pending = vi.fn(update('PCI', { userReviewNote: 'Antrean paket lama' }));
    act(() => {
      result.current.updateWorkflow(update('IRI', { userReviewNote: 'Paket 46' }), PERIODIC_REVIEW_ACTION, '46');
      result.current.updateWorkflow(pending, PERIODIC_REVIEW_ACTION, '46');
      result.current.openPackage('52');
    });
    await act(async () => release());
    await waitFor(() => expect(result.current.mutationError).toMatch(/paket atau peran berubah/));
    expect(result.current.workflow.project.id).toBe('52');
    expect(pending).not.toHaveBeenCalled();
    expect(mocks.save.mock.calls.map(call => call[0])).toEqual(['46']);
  });

  it('stops edits received during an uncertain write reconciliation if the version could not be read', async () => {
    const result = await boot();
    let finishRead!: () => void;
    mocks.save.mockRejectedValueOnce(new MutationOutcomeUnknown());
    mocks.load.mockImplementationOnce(() => new Promise(resolve => {
      finishRead = () => resolve({ state: stored, issues: ['Verval berkala: gagal dimuat'] });
    }));
    act(() => result.current.updateWorkflow(update('IRI', { userReviewNote: 'Perubahan pertama' }), PERIODIC_REVIEW_ACTION, '46'));
    await waitFor(() => expect(finishRead).toBeTypeOf('function'));
    const waiting = vi.fn(update('Lereng', { userReviewNote: 'Diketik saat baca ulang' }));
    act(() => result.current.updateWorkflow(waiting, PERIODIC_REVIEW_ACTION, '46'));
    await act(async () => finishRead());
    expect(result.current.mutationError).toMatch(/berikutnya belum dikirim/);
    expect(waiting).not.toHaveBeenCalled();
    expect(mocks.save).toHaveBeenCalledTimes(1);
  });

  it('saves rapid correction drafts once and shows no false error for the duplicate value', async () => {
    const role = 'Penyedia Jasa / Ketua Tim' as const;
    const initial = { ...defaultCase(stored, 'K1'), status: 'Terbuka' as const, approval: 'Draft' as const };
    let rows = [{ kasus_id: 'K1', data: initial, versi: 1, ajuan: 0 }];
    stored = applyServerCorrections({ ...stored, role }, rows);
    mocks.packages.mockResolvedValue({ '46': stored });
    mocks.actions.mockImplementation((current, next) => {
      const changes = correctionActions(current, next);
      return changes ? { stage: 'corrections', actions: [], corrections: changes } : null;
    });
    mocks.saveCases.mockImplementation(async (_id, actions) => {
      rows = [{ kasus_id: 'K1', data: actions[0].data, versi: 2, ajuan: 0 }];
    });
    mocks.readCases.mockImplementation(async () => rows);
    const { result } = renderHook(() => usePackageStore(role));
    await waitFor(() => expect(result.current.workflow.project.id).toBe('46'));
    const edit = (owner: string) => act(() => result.current.updateWorkflow(current => ({
      ...current, corrections: current.corrections.map(item => ({ ...item, owner })),
    }), 'Tetapkan penanggung jawab tindakan', 'K1'));
    edit('Surveyor');
    edit('Surveyor');
    expect(result.current.mutationError).toBe('');
    edit('Ketua Tim');
    await waitFor(() => expect(result.current.workflow.serverCorrections?.versions.K1).toBe(2), { timeout: 2000 });
    expect(result.current.workflow.corrections[0].owner).toBe('Ketua Tim');
    expect(mocks.saveCases).toHaveBeenCalledTimes(1);
    expect(mocks.saveCases.mock.calls[0][1][0].expected_version).toBe(1);
    expect(result.current.mutationError).toBe('');
  });

  for (const status of [400, 403, 409, 422, 503, 'timeout', 'jaringan'] as const) {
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
      await act(async () => fail(status === 'timeout' ? new MutationOutcomeUnknown() : status === 'jaringan' ? new TypeError('fetch gagal') : new ApiError(status, 'Penulisan ditolak')));
      await waitFor(() => expect(result.current.mutationError).toMatch(/berikutnya belum dikirim/));
      expect(mocks.load.mock.calls.length).toBeGreaterThan(initialLoads);
      expect(mocks.save).toHaveBeenCalledTimes(1);
      expect(pending).not.toHaveBeenCalled();
      expect(result.current.workflow.cycle.surveyReviews?.IRI).toBeUndefined();
    });
  }
});
