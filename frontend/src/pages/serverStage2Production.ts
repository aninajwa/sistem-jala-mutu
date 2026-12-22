import {PCI_AI_MEASUREMENTS} from '../workflow/surveyStandards';
import {submittedPciMethod} from '../workflow/pciCalibrationMethod';
/**
 * Server adapter for R28 Tahap 2 "Validasi produksi": production test per survey (values, test date, failed attempts),
 * the package submission, the PIC decision with BA reference and the PIC note. The server only stores and guards
 * the values; R28's evaluateProductionTest still judges them on screen and the PIC decides.
 */
import { apiRequest } from '../auth/client';
import { SURVEY_TYPES, type OperationalWorkflowState, type ProductionTest, type SurveyType } from '../workflow/model';
import { surveyKode } from './serverCalibration';
import type { ApiRequest } from './serverPreparation';

type Failure = { reference: string; methodReview: string; date: string };
type Status = 'DRAFT' | 'DIAJUKAN' | 'PERLU_REVISI' | 'DISETUJUI';
export type ServerStage2Production = {
  paket_id: number;
  produksi: Array<{ kode: string; hasil: Partial<ProductionTest>; tanggal_uji: string | null; kegagalan: Record<string, Failure[]>; versi: number }>;
  pengajuan: {
    status: Status; versi: number; catatan_penyedia: string; catatan_pic: string; nomor_ba: string;
    diajukan_pada: string | null; direview_pada: string | null; efektif: boolean;
  };
};
export type Stage2ProductionAction =
  | { kind: 'save'; kode: string; expected_version: number; hasil: Partial<ProductionTest>; tanggal_uji: string | null; kegagalan: Record<string, Failure[]> }
  | { kind: 'submit'; expected_version: number; catatan: string }
  | { kind: 'review'; expected_version: number; keputusan: 'DISETUJUI' | 'PERLU_REVISI'; catatan: string; nomor_ba: string }
  | { kind: 'note'; expected_version: number; catatan: string };

const TYPE_BY_KODE = Object.fromEntries(SURVEY_TYPES.map(type => [surveyKode(type), type])) as Record<string, SurveyType>;
const APPROVAL: Record<Status, OperationalWorkflowState['productionApproval']> = {
  DRAFT: 'Draft', DIAJUKAN: 'Diajukan', PERLU_REVISI: 'Perlu Revisi', DISETUJUI: 'Disetujui',
};
/** Failed attempts of one survey: "PCI" keeps them per method ("PCI Manual", "PCI AI"). */
const failureKeyOf = (key: string, type: SurveyType) => key === type || key.startsWith(`${type} `);

/** No server test yet: empty values (the local baseline holds sample numbers that must not look like real data). */
function blankTest(base: ProductionTest): ProductionTest {
  const empty = Object.fromEntries(Object.entries(base).map(([key, value]) =>
    [key, typeof value === 'number' ? 0 : typeof value === 'boolean' ? false : typeof value === 'string' ? '' : undefined]));
  return { ...empty, pciManual: base.pciManual, referenceChecks: {}, productionDetails: {} } as ProductionTest;
}

export function applyServerStage2Production(state: OperationalWorkflowState, data: ServerStage2Production): OperationalWorkflowState {
  const rows = new Map(data.produksi.filter(row => TYPE_BY_KODE[row.kode]).map(row => [TYPE_BY_KODE[row.kode], row]));
  const versions: Record<string, number> = {};
  const productionTestDates: Partial<Record<SurveyType, string>> = {};
  const productionFailures: Record<string, Failure[]> = {};
  const productionTests = Object.fromEntries(SURVEY_TYPES.map(type => {
    const row = rows.get(type);
    const blank = blankTest(state.productionTests[type]);
    if (type === 'PCI') {
      for (const key of ['trialKm', ...PCI_AI_MEASUREMENTS.map(field => field.key)] as const) blank[key] = NaN;
    }
    if (!row) {
      const method=type==='PCI'?submittedPciMethod(state.serverStage1Review?.submittedAnswers?.PCI):undefined;
      return [type, method?{...blank,pciManual:method==='manual'}:blank];
    }
    versions[type] = row.versi;
    if (row.tanggal_uji) productionTestDates[type] = row.tanggal_uji;
    for (const [key, list] of Object.entries(row.kegagalan)) if (failureKeyOf(key, type)) productionFailures[key] = list;
    return [type, { ...blank, ...row.hasil }];
  })) as OperationalWorkflowState['productionTests'];
  const sub = data.pengajuan;
  return {
    ...state, productionTests, productionTestDates, productionFailures,
    productionApproval: APPROVAL[sub.status] ?? 'Draft',
    productionSubmissionNote: sub.catatan_penyedia,
    productionApprovalNote: sub.catatan_pic,
    productionApprovalBa: sub.nomor_ba,
    bridgeInspectionPermit: sub.efektif && state.project.surveyTypes.includes('Jembatan'),
    serverStage2Production: { versions, submissionVersion: sub.versi, status: sub.status, efektif: sub.efektif },
  };
}

const failuresOf = (state: OperationalWorkflowState, type: SurveyType) =>
  Object.fromEntries(Object.entries(state.productionFailures ?? {}).filter(([key, list]) => failureKeyOf(key, type) && list?.length)) as Record<string, Failure[]>;
const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** R28 Tahap 2 commits as server calls; null when nothing of Tahap 2 changed. */
export function stage2ProductionActions(prev: OperationalWorkflowState, next: OperationalWorkflowState): Stage2ProductionAction[] | null {
  const meta = prev.serverStage2Production;
  if (!meta) return null;
  const actions: Stage2ProductionAction[] = [];
  for (const type of SURVEY_TYPES) {
    const failures = failuresOf(next, type);
    if (prev.productionTests[type] === next.productionTests[type]
      && prev.productionTestDates?.[type] === next.productionTestDates?.[type]
      && sameJson(failuresOf(prev, type), failures)) continue;
    if(type==='PCI' && prev.serverStage1Review){const method=submittedPciMethod(prev.serverStage1Review.submittedAnswers?.PCI);if(!method||(method==='manual')!==(next.productionTests.PCI.pciManual!==false))throw new Error('Metode PCI harus sesuai hasil kalibrasi yang tercatat.');}
    if (!next.project.surveyTypes.includes(type)) throw new Error(`Survei ${type} di luar lingkup paket.`);
    actions.push({ kind: 'save', kode: surveyKode(type), expected_version: meta.versions[type] ?? 0,
      hasil: JSON.parse(JSON.stringify(next.productionTests[type])), tanggal_uji: next.productionTestDates?.[type] || null, kegagalan: failures });
  }
  // A test change resets the decision on the server itself (R28's invalidateDependentStages).
  if (actions.length) return actions;
  const expected_version = meta.submissionVersion;
  if (prev.productionApproval !== next.productionApproval) {
    if ((next.productionApproval==='Diajukan'||next.productionApproval==='Disetujui')&&next.project.surveyTypes.includes('PCI')&&prev.serverStage1Review){const method=submittedPciMethod(prev.serverStage1Review.submittedAnswers?.PCI);if(!method||(method==='manual')!==(next.productionTests.PCI.pciManual!==false))throw new Error('Metode PCI belum sesuai dengan kalibrasi.');}
    if (next.productionApproval === 'Diajukan') return [{ kind: 'submit', expected_version, catatan: (next.productionSubmissionNote ?? '').trim() }];
    if (next.productionApproval === 'Disetujui' || next.productionApproval === 'Perlu Revisi') {
      return [{ kind: 'review', expected_version, keputusan: next.productionApproval === 'Disetujui' ? 'DISETUJUI' : 'PERLU_REVISI',
        catatan: next.productionApprovalNote.trim(), nomor_ba: next.productionApproval === 'Disetujui' ? next.productionApprovalBa.trim() : '' }];
    }
    return null;
  }
  if (prev.productionApprovalNote !== next.productionApprovalNote) return [{ kind: 'note', expected_version, catatan: next.productionApprovalNote.trim() }];
  return null;
}

const browserRequest: ApiRequest = (path, init) => apiRequest(path, init);

export async function loadServerStage2Production(state: OperationalWorkflowState, signal?: AbortSignal, request: ApiRequest = browserRequest) {
  const result = await request<{ data: ServerStage2Production }>(`/paket/${state.project.id}/tahap2-r28`, { signal });
  if (!Array.isArray(result.data?.produksi) || !result.data.pengajuan?.status) {
    throw new Error('Respons validasi produksi dari server tidak sesuai kontrak.');
  }
  return applyServerStage2Production(state, result.data);
}

export async function runStage2ProductionActions(packageId: string, actions: Stage2ProductionAction[], request: ApiRequest = browserRequest) {
  const base = `/paket/${packageId}/tahap2-r28`;
  for (const action of actions) {
    const { kind, ...body } = action;
    if (action.kind === 'save') {
      const { kode, ...rest } = body as Omit<Extract<Stage2ProductionAction, { kind: 'save' }>, 'kind'>;
      await request(`${base}/produksi/${kode}`, { method: 'PUT', body: JSON.stringify(rest) });
    } else if (kind === 'submit') {
      await request(`${base}/pengajuan`, { method: 'POST', body: JSON.stringify(body) });
    } else if (kind === 'review') {
      await request(`${base}/review`, { method: 'POST', body: JSON.stringify(body) });
    } else {
      await request(`${base}/catatan`, { method: 'PUT', body: JSON.stringify(body) });
    }
  }
}
