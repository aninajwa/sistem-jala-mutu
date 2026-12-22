import assert from 'node:assert/strict';
import test from 'node:test';
import catalog from './sourceChecklistCatalog.json';
import { documentQuestions, type SourceDocument } from './sourceDocumentModel';
import { sourceFieldRules, validateSourceDocument } from './sourceFormValidation';
import { sourceFormLayout } from './formSections';
import { sourceFormFixture } from './testing/sourceFormFixture';
import { withProductionReferences } from './testing/productionFixture';
import { createDemoWorkflow } from './demoScenario';
import { evaluateProductionTest } from './model';
import { PCI_AI_MEASUREMENTS } from './surveyStandards';
import { acceptedStageInputsLocked, finalAcceptanceBlockers } from './acceptanceReadiness';
import { switchPciMethod } from './pciMethods';
import { applyServerStage2Production, stage2ProductionActions } from '../pages/serverStage2Production';

for (const document of catalog as SourceDocument[]) {
  test(`${document.survey} ${document.phase} ${document.id}: required table and paragraph groups remain reachable`, () => {
    const blocks = document.blocks ?? document.tables.map(table => ({ kind: 'table', table: table.table }));
    const layout = sourceFormLayout(blocks, documentQuestions(document));
    for (const rule of sourceFieldRules(document).filter(field => field.required)) {
      if (rule.table !== undefined && rule.table >= 0) {
        assert.ok(layout.formBlocks.some(block => block.kind === 'table' && block.table === rule.table), rule.id);
      } else {
        const id = rule.question?.paragraph ?? documentQuestions(document).find(question => question.id === rule.detailFor)?.paragraph ?? rule.source;
        assert.ok(layout.formBlocks.some(block => block.kind === 'paragraph' && block.id === id), rule.id);
      }
    }
  });
}

test('PCI AI visual sampling is still required and the official conclusion keeps its answer ID', () => {
  const document = (catalog as SourceDocument[]).find(doc => doc.id === 'c9001994803ff66a')!;
  const answers = sourceFormFixture(document);
  const without = Object.fromEntries(Object.entries(answers).filter(([key]) => !key.startsWith('value:t22:')));
  assert.ok(validateSourceDocument(document, without).issues.some(issue => issue.id === 'table:22' || issue.id.includes('t22:')));
  assert.equal(validateSourceDocument(document, answers).complete, true);
  assert.ok(answers['paragraph:p62']);
});

test('PCI AI boundary, cleared values and method separation survive the R28 payload round trip', () => {
  const base = withProductionReferences(createDemoWorkflow('complete'));
  base.role = 'Penyedia Jasa / Ketua Tim';
  base.project.surveyTypes = ['PCI'];
  const pengajuan = { status: 'DRAFT' as const, versi: 2, catatan_penyedia: '', catatan_pic: '', nomor_ba: '', diajukan_pada: null, direview_pada: null, efektif: false };
  const empty = applyServerStage2Production(base, { paket_id: 1, produksi: [], pengajuan });
  for (const { key } of PCI_AI_MEASUREMENTS) assert.ok(Number.isNaN(empty.productionTests.PCI[key]));
  const pci = { ...base.productionTests.PCI, pciManual: false, segmentsWithinFive: 50.01, segmentsAtLeastFifteen: 12, f1Before: .8, f1After: .9, standardDeviation: 8 };
  assert.equal(evaluateProductionTest('PCI', pci).passed, true);
  for (const patch of [{ segmentsWithinFive: 50 }, { segmentsAtLeastFifteen: 12.01 }, { sections: 6.1 }, { pciBenchmarkBalanced: false }, { repeats: 4 }, { standardDeviation: 8.01 }, { f1Before: .79 }, { f1After: .89 }]) {
    assert.equal(evaluateProductionTest('PCI', { ...pci, ...patch }).passed, false, JSON.stringify(patch));
  }
  const next = { ...empty, productionTests: { ...empty.productionTests, PCI: pci } };
  const [action] = stage2ProductionActions(empty, next)!;
  assert.equal(action.kind, 'save');
  if (action.kind !== 'save') return;
  assert.equal(action.expected_version, 0);
  const reload = applyServerStage2Production(base, { paket_id: 1, pengajuan,
    produksi: [{ kode: action.kode, hasil: action.hasil, kegagalan: {}, tanggal_uji: null, versi: 1 }] });
  assert.equal(evaluateProductionTest('PCI', reload.productionTests.PCI).passed, true);
  const cleared = { ...reload, productionTests: { ...reload.productionTests, PCI: { ...pci, standardDeviation: NaN } } };
  const [clearAction] = stage2ProductionActions(reload, cleared)!;
  assert.equal(clearAction.kind, 'save');
  if (clearAction.kind !== 'save') return;
  assert.equal(clearAction.hasil.standardDeviation, null);
  assert.equal(evaluateProductionTest('PCI', { ...pci, ...clearAction.hasil }).passed, false);
  const manual = switchPciMethod(next, true);
  assert.ok(Number.isNaN(manual.productionTests.PCI.trialKm));
  assert.equal(switchPciMethod(manual, false).productionTests.PCI.f1After, .9);
});

test('R28-13 follows official 3B statuses and reopens stages when acceptance is cleared', () => {
  const state = createDemoWorkflow('complete');
  state.serverAcceptance = { version: 1, fields: [] };
  state.serverVerval = { scheduleVersion: 1, versions: { 1: 2, 2: 1 }, statuses: { 1: 'DITERIMA', 2: 'DIAJUKAN' }, answers: {}, fields: {} };
  assert.match(finalAcceptanceBlockers(state).join(' '), /Seluruh periode Tahap 3B/);
  state.serverVerval.statuses[2] = 'DITERIMA';
  assert.doesNotMatch(finalAcceptanceBlockers(state).join(' '), /Seluruh periode Tahap 3B/);
  state.corrections = [];
  state.acceptance.finalAcceptance = true;
  assert.equal(acceptedStageInputsLocked(state), true);
  state.acceptance.finalAcceptance = false;
  assert.equal(acceptedStageInputsLocked(state), false);
});
