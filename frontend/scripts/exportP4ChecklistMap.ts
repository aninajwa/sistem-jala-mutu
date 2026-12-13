/** Export traceability of original rows, inputs, and validation policies for Tahap 4–5. */
import { writeFileSync } from 'node:fs';
import catalog from '../src/workflow/sourceChecklistCatalog.json';
import { auditEvidenceTarget, auditNoteKey } from '../src/workflow/auditItemReview';
import { documentQuestions, type SourceDocument } from '../src/workflow/sourceDocumentModel';
import { sourceFieldRules, sourcePolicy } from '../src/workflow/sourceFormValidation';

const separator = ',';
const csv = (items: unknown[]) => items.map(value => `"${String(value ?? '').replaceAll('"','""')}"`).join(separator);
const result = [csv(['Fase','Survei','Tingkat khusus','Dokumen','SHA-256','Lokator','Teks sumber/isian','ID kontrol','Validasi','Cabang / opsi sumber','Catatan/Bukti','Path implementasi'])];
for (const doc of catalog as SourceDocument[]) {
  if (!['staged','audit'].includes(doc.phase)) continue;
  const fixed = [doc.phase,doc.survey,doc.auditLevel,doc.source,doc.sha256];
  const questions = documentQuestions(doc);
  const rules = sourceFieldRules(doc);
  const sourcePath = 'frontend/src/workflow/SourceDocumentChecklist.tsx';
  for (const table of doc.tables) {
    for (const [index, cells] of table.rows.entries()) {
      const row = index+1;
      const items = rules.filter(rule => rule.table === table.table && rule.row === row);
      if (!items.length) {
        result.push(csv([...fixed,`T${table.table}/R${row}`,cells.join(' | '),'','Teks / referensi sumber',sourcePolicy(doc)?.tables[String(table.table)]?.mode,'',sourcePath]));
      }
      for (const rule of items) {
        const question = questions.find(q=>q.id===rule.id);
        const evidence = question && auditEvidenceTarget(doc,question);
        const note = doc.phase==='audit' && question ? auditNoteKey(doc,question) : '';
        result.push(csv([...fixed,rule.source ?? `T${table.table}/R${row}`,rule.label,rule.id,
          rule.computed ? 'Otomatis' : rule.conditional ? 'Kondisional' : rule.required ? 'Wajib' : 'Opsional',
          [...(question?.options ?? []),...(rule.conditions ?? []).map(item=>item.label)].join(' | '),
          [note,evidence?.id].filter(Boolean).join(' | '),sourcePath]));
      }
    }
  }
  for(const rule of rules.filter(item=>!item.table||item.table===-1)){
    result.push(csv([...fixed,rule.question?.paragraph??rule.source,rule.label,rule.id,rule.required?'Wajib':'Opsional',
      rule.question?.options.join(' | '),'',sourcePath]));
  }
}
const target = process.argv[2];
if (!target) throw new Error('Pilih path keluaran CSV.');
writeFileSync(target,'\ufeff'+result.join('\r\n')+'\r\n');
console.log(`${result.length-1} baris pemetaan Tahap 4–5`);
