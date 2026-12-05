/** Test helper for journey scripts: fills an R28 source form until validateSourceDocument says it is complete. */
import type { ChecklistProjectInfo } from '../src/workflow/checklistProjectValues';
import { sourceQuestionAnswered, type SourceDocument } from '../src/workflow/sourceDocumentModel';
import { sourceFieldRules, validateSourceDocument, type SourceFieldRule } from '../src/workflow/sourceFormValidation';

function sample(rule: SourceFieldRule): string | undefined {
  if (rule.computed) return undefined;
  if (rule.kind === 'choice') {
    const options = rule.question?.options.filter(option => !/^Lainnya/i.test(option)) ?? [];
    const option = options.find(o => /^(Ya|Sesuai|Baik|Lengkap|Memenuhi)/i.test(o)) ?? options[0];
    if (!option) return undefined;
    return rule.question?.multiple ? JSON.stringify([option]) : option;
  }
  if (rule.kind === 'date') return '2026-11-01';
  if (rule.kind === 'number') {
    const n = rule.min !== undefined ? Math.max(rule.min, Math.min(rule.max ?? rule.min + 1, rule.min + 1)) : rule.max !== undefined ? Math.min(1, rule.max) : 1;
    return String(rule.integer ? Math.ceil(n) : n);
  }
  return 'UJIAN otomatis';
}

export function fillSourceForm(document: SourceDocument, project?: ChecklistProjectInfo, start: Record<string, string> = {}) {
  const answers = { ...start };
  const all = sourceFieldRules(document);
  for (let pass = 0; pass < 30; pass++) {
    const result = validateSourceDocument(document, answers, project);
    if (result.complete) return answers;
    let changed = false;
    for (const issue of result.issues) {
      const tableMatch = /^table:(\d+)$/.exec(issue.id);
      const candidates = tableMatch ? all.filter(r => r.table === Number(tableMatch[1]) && r.required && !answers[r.id]) : all.filter(r => r.id === issue.id);
      for (const rule of candidates.slice(0, tableMatch ? 50 : 1)) {
        const value = sample(rule);
        if (value !== undefined && answers[rule.id] !== value && !(rule.question && sourceQuestionAnswered(rule.question, answers[rule.id] ?? ''))) { answers[rule.id] = value; changed = true; }
      }
    }
    if (!changed) break;
  }
  const left = validateSourceDocument(document, answers, project).issues.slice(0, 5).map(i => `${i.id} (${i.reason})`).join('; ');
  throw new Error(`Form sumber ${document.id} tidak dapat dilengkapi otomatis: ${left}`);
}
