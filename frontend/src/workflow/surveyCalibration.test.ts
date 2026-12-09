import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoWorkflow } from './demoScenario';
import { calibrationSourceSignature, CALIBRATION_REVIEW_SUBJECTS } from './calibrationReview';
import { surveyCalibrationDone } from './productionReadiness';
import { workflowMutationError } from './workflowMutationPermissions';
import type { OperationalWorkflowState, SurveyType } from './model';

function memory() {
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => values.set(k, v), removeItem: (k: string) => values.delete(k) } });
}

/** Package IRI + PCI: both have valid equipment and a done checklist; only IRI has 4 current "Sesuai" PIC reviews. */
function irisDonePciNot(): OperationalWorkflowState {
  memory();
  const s = createDemoWorkflow('complete');
  s.project.surveyTypes = ['IRI', 'PCI'];
  s.corrections = [];
  const base = s.calibrations[0];
  s.calibrations = (['IRI', 'PCI'] as SurveyType[]).map(type => ({ ...base, id: `CAL-${type}`, surveyType: type, condition: 'Baik',
    qualificationValid: true, trainingVerified: true, dueDate: '2099-01-01' }));
  s.calibrationChecklist = { ...s.calibrationChecklist, IRI: true, PCI: true };
  const signature = calibrationSourceSignature(s, 'IRI');
  const entry = { result: 'Sesuai' as const, note: 'Diperiksa', evidenceReference: '', reviewedAt: s.simulationDate,
    reviewer: 'PIC Balai / Pengguna Jasa' as const, sourceSignature: signature };
  s.calibrationReviews = { IRI: { ...entry, subject: 'Hasil kalibrasi',
    sections: Object.fromEntries(CALIBRATION_REVIEW_SUBJECTS.map(subject => [subject, entry])) } };
  return s;
}

test('surveyCalibrationDone: IRI done, PCI without PIC review not done', () => {
  const s = irisDonePciNot();
  assert.equal(surveyCalibrationDone(s, 'IRI'), true);
  assert.equal(surveyCalibrationDone(s, 'PCI'), false);
});

test('surveyCalibrationDone: an open calibration case for IRI makes IRI not done', () => {
  const s = irisDonePciNot();
  s.corrections = [{ id: 'KOR-1', source: 'Temuan kalibrasi', blockedStage: 'Kalibrasi', surveyType: 'IRI', status: 'Terbuka' } as (typeof s.corrections)[number]];
  assert.equal(surveyCalibrationDone(s, 'IRI'), false);
});

test('surveyCalibrationDone: expired equipment makes the survey not done', () => {
  const s = irisDonePciNot();
  s.calibrations = s.calibrations.map(r => r.surveyType === 'IRI' ? { ...r, dueDate: '2000-01-01' } : r);
  assert.equal(surveyCalibrationDone(s, 'IRI'), false);
});

test('Tahap 2 guard: PCI production change rejected until its Tahap 1 is done, IRI accepted', () => {
  const s = irisDonePciNot();
  s.role = 'Penyedia Jasa / Ketua Tim';
  const pci = { ...s, productionTests: { ...s.productionTests, PCI: { ...s.productionTests.PCI, trialKm: 7 } } };
  assert.equal(workflowMutationError(s, pci, '/entry:Validasi produksi'), 'Tahap 1 PCI belum selesai.');
  const iri = { ...s, productionTests: { ...s.productionTests, IRI: { ...s.productionTests.IRI, trialKm: 7 } } };
  assert.equal(workflowMutationError(s, iri, '/entry:Validasi produksi'), undefined);
});
