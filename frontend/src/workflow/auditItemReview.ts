import {documentQuestions,type SourceDocument,type SourceQuestion} from './sourceDocumentModel';
import {sourceCellEditable,sourceCellKey} from './sourceInputs';
/** Keep original note cells where writable; otherwise use a stable question-specific key. */
export function auditNoteKey(document:SourceDocument,q:SourceQuestion){
 const table=document.tables.find(t=>t.table===q.table), col=table?.rows[0]?.findIndex(v=>/keterangan|catatan/i.test(v))??-1;
 const cell=table?.rows[q.row-1]?.[col];
 return col>=0&&cell!==undefined&&sourceCellEditable(cell)&&documentQuestions(document).filter(x=>x.table===q.table&&x.row===q.row).length===1?sourceCellKey(q.table,q.row,col+1):`note:${q.id}`;
}
/** Only explicit document/photo checks, not all rows mentioning data, a camera, or a report format. */
const explicit:Record<string,string[]>={
 '2df92dd0d499c598':['t3:r2','t3:r3','t3:r4','t3:r5','t3:r6','t3:r7','t3:r9','t3:r10','t3:r12','t6:r10'],
 '25d94206136f9881':['t3:r2','t3:r3','t3:r4','t3:r5','t3:r6','t3:r7','t3:r8','t3:r10','t3:r11','t3:r13'],
 '5b3515182e477df4':['t3:r2','t3:r3','t3:r4','t3:r5','t3:r6','t3:r7','t3:r8','t3:r10','t3:r11','t3:r13','t6:r10','t6:r11'],
 'a5b8cce89e05d300':['t3:r11','t4:r9','t5:r11','t7:r6','t7:r7'],
 'fcc0301a672c83fe':['t3:r5:c3','t3:r10:c3','t10:r3:c3','t10:r4:c3','t10:r5:c3','t10:r7:c3','t10:r8:c3','t10:r9:c3'],
 '1714faa514bacfb4':['t13:r8'],
 'ba-audit-lendutan':['t13:r2','t13:r3','t13:r8'],
 'ba-audit-lereng':['t16:r4','t16:r8','t17:r6'],
 'ba-audit-lalu-lintas':['t22:r4'],
 '5e082f210ca6976a-audit-internal':['t24:r5:c3'],
 '5e082f210ca6976a-audit-balai':['t30:r2:c3','t30:r3:c3','t30:r4:c3','t30:r5:c3','t30:r6:c3'],
 '5e082f210ca6976a-audit-directorate':['t40:r2:c3','t40:r3:c3','t40:r4:c3','t40:r5:c3','t40:r6:c3'],
};
export function auditEvidenceTarget(document:SourceDocument,q:SourceQuestion){
 return document.phase==='audit'&&explicit[document.id]?.includes(q.id)?{id:`${document.id}:${q.id}`,label:q.label,category:q.label}:undefined;
}
export function missingAuditNotes(document:SourceDocument,answers:Record<string,string>,active:Set<string>){
 if(document.phase!=='audit')return [];
 return documentQuestions(document).filter(q=>active.has(q.id)&&
  auditAnswerNeedsNote(document.survey,q.id,answers[q.id]??'',answers)&&
  !answers[auditNoteKey(document,q)]?.trim()&&!answers[`note:${q.id}`]?.trim());
}


export function auditAnswerNeedsNote(survey:string,key:string,answer:string,answers:Record<string,string>){
 if(survey.startsWith('PCI')&&/^t11:r[2-7]:c4$/.test(key))return false;
 const [table,row]=key.split(':');
 if(answers[`applicable:${table}`]==='no'||row&&answers[`applicable:${table}:${row}`]==='no')return false;
 return /^(?:tidak(?! ada data| relevan| diperlukan)|belum|rusak|terlambat|perlu perbaikan|ditolak|ada & tidak sesuai)\b/i.test(answer.trim());
}
