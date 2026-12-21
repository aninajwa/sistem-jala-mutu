import {LinkedChecklistEvidence} from './LinkedChecklistEvidence';
import {auditNoteKey,auditEvidenceTarget,missingAuditNotes,auditAnswerNeedsNote} from './auditItemReview';
import './p2CalibrationLayout.css';
import {pciCalibrationFormKey} from './pciCalibrationMethod';
import {periodicEvidenceTarget,periodicGeneralUploadCategories} from './p3PeriodicEvidence';
import {calibrationEvidenceTarget} from './calibrationItemEvidence';
import {InlineItemEvidence} from './InlineItemEvidence';
import {sourceParagraphSlots} from './sourceParagraphFields';
import {legacyPeriodFileKeys} from './repository/legacyPeriodArchive';
import {SOURCE_FORM_CHANGED} from './repository/workflowReconciliation';
import {formSections,questionsInBlocks} from './formSections';
import type {ChecklistProjectInfo} from './checklistProjectValues';
import {SourceResultTables,sourceCellEditable,sourceCellKey} from './SourceResultTables';
import {DocumentAttachments,documentAttachmentId} from './DocumentAttachments';
import {useEffect,useMemo,useRef,useState} from 'react';
import type {SurveyType,WorkflowRole} from './model';
import {documentQuestions,sourceQuestionSelection,sourceQuestionAnswered,sourceKeyValueTable,sourceDocument,sourceDocumentKey,type SourceQuestion,type SourceBlock,type SourceDocument} from './sourceDocumentModel';
import {validateSourceDocument,sourceConditions,sourcePolicy} from './sourceFormValidation';
import {sourceQuestionNeedsAttention} from './sourceConcernEvaluation';
import {stagedDecisionPanelQuestion} from './stagedConclusion';
import {readLocal,writeLocal} from './repository/localPersistence';
export function SourceDocumentChecklist({packageId,phase,surveyTypes,role,editableRoles,onCompletionChange,onAnswersChanged,onSurveyChange,additionalAttachmentCategories=[],legacyEvidenceIds=[],projectInfo,defaultSurvey,focusFieldId,documentOverride,hideSurveySelector=false,pciManual=true,compactPeriodic=false,readOnlyAnswers,serverCalibrationDraft=false}:{serverCalibrationDraft?:boolean;readOnlyAnswers?:Record<string,string>;compactPeriodic?:boolean;documentOverride?:SourceDocument;additionalAttachmentCategories?:string[];legacyEvidenceIds?:string[];projectInfo?:ChecklistProjectInfo;defaultSurvey?:SurveyType;focusFieldId?:string;hideSurveySelector?:boolean;pciManual?:boolean;packageId:string;phase:string;surveyTypes:SurveyType[];role:WorkflowRole;editableRoles:WorkflowRole[];onCompletionChange?:(survey:SurveyType,complete:boolean)=>void;onAnswersChanged?:()=>void;onSurveyChange?:(survey:SurveyType)=>void}){
 const [survey,setSurvey]=useState<SurveyType>(defaultSurvey??surveyTypes[0]??'IRI');
 useEffect(()=>{if(defaultSurvey&&surveyTypes.includes(defaultSurvey))setSurvey(defaultSurvey);else if(!surveyTypes.includes(survey)&&surveyTypes[0])setSurvey(surveyTypes[0]);},[defaultSurvey,surveyTypes,survey]);
 const document=surveyTypes.includes(survey)?(documentOverride&&documentOverride.phase===phase&&documentOverride.survey===(survey==='PCI'?(pciManual?'PCI Manual':'PCI AI'):survey)?documentOverride:sourceDocument(survey,phase,pciManual,Number(packageId.match(/::audit-(\d+)/)?.[1]??1))):undefined,key=serverCalibrationDraft&&survey==='PCI'&&phase==='calibration'?pciCalibrationFormKey(packageId,document?.id??'missing'):sourceDocumentKey(packageId,document?.id??'missing');
 const formRef=useRef<HTMLElement>(null);
 useEffect(() => {
  const root=formRef.current;
  if (!root || !focusFieldId || defaultSurvey !== survey) return;
  const target=root.querySelector<HTMLElement>(`[data-source-field="${CSS.escape(focusFieldId)}"]`);
  if (!target) return;
  for(let parent=target.parentElement;parent&&parent!==root;parent=parent.parentElement){
   if(parent instanceof HTMLDetailsElement)parent.open=true;
  }
  target.scrollIntoView({block:'center'});
  target.tabIndex=-1;
  target.focus({preventScroll:true});
 },[defaultSurvey,focusFieldId,survey]);
 const [revision,setRevision]=useState(0),[filter,setFilter]=useState('all'),[notice,setNotice]=useState('');
 const answers=useMemo(()=>readOnlyAnswers??readLocal<Record<string,string>>(key,document?.derivedFrom&&!(survey==='PCI'&&phase==='calibration')?readLocal(sourceDocumentKey(packageId,document.derivedFrom),{}):{}),[key,revision,readOnlyAnswers]);
 const questions=useMemo(()=>document?documentQuestions(document):[],[document]);
 const validation=document?validateSourceDocument(document,answers,projectInfo):undefined;
 const auditNotesMissing=document&&phase==='audit'?missingAuditNotes(document,answers,new Set(validation?.rules.map(r=>r.id)??[])):[];
 const complete=!!validation?.complete&&auditNotesMissing.length===0,canEdit=readOnlyAnswers===undefined&&editableRoles.includes(role)&&surveyTypes.includes(survey);
 useEffect(()=>{onCompletionChange?.(survey,complete);},[survey,complete,onCompletionChange]);
 function persist(id:string,value:string){if(!canEdit)return;try{writeLocal(key,{...readLocal<Record<string,string>>(key,document?.derivedFrom&&!(survey==='PCI'&&phase==='calibration')?readLocal(sourceDocumentKey(packageId,document.derivedFrom),{}):{}),[id]:value});setRevision(old=>old+1);onAnswersChanged?.();window.dispatchEvent(new CustomEvent(SOURCE_FORM_CHANGED,{detail:{scope:packageId,phase}}));setNotice(phase==='calibration'||compactPeriodic?'Draf tersimpan di perangkat ini.':'Isian tersimpan.');}catch{setNotice('Penyimpanan gagal; isian belum tersimpan.');}}
 function update(id:string,value:string){const question=questions.find(item=>item.id===id);if(!question)return;if(question.multiple){try{const selected=JSON.parse(value);if(!Array.isArray(selected)||!selected.every(option=>question.options.includes(option)))return;}catch{return;}}else if(!question.options.includes(value))return;persist(id,value);}
 function updateCell(id:string,value:string){if(!document)return;const valid=document.tables.some(table=>table.rows.some((row,i)=>row.some((cell,j)=>(i>0||sourceKeyValueTable(table.rows))&&sourceCellKey(table.table,i+1,j+1)===id&&sourceCellEditable(cell))));if(valid)persist(id,value);}
 const blocks:SourceBlock[]=document?.blocks??document?.tables.map(table=>({kind:'table',table:table.table,heading:table.heading,chapter:table.chapter}))??[];
 const attachmentStart=blocks.findIndex(block=>block.kind==='heading'&&/^(?:[A-Z]\.\s*)?LAMPIRAN$/i.test(block.text??''));
 const attachmentCategories=attachmentStart<0?[]:blocks.slice(attachmentStart+1).filter(block=>block.kind==='paragraph'&&!/^\[/.test(block.text??'')).map(block=>block.text!).filter(Boolean);
 const generalCategories=[...new Set([...attachmentCategories,...additionalAttachmentCategories])];
 const rowEvidenceLabels=new Set(document&&compactPeriodic?questions.filter(q=>periodicEvidenceTarget(document,q.table,q.row,q.label)).map(q=>q.label.trim().toLowerCase()):[]);
 const generalUploadCategories=document&&compactPeriodic?periodicGeneralUploadCategories(document,generalCategories,[...rowEvidenceLabels]):generalCategories;
 const decision=document?stagedDecisionPanelQuestion(document,questions):undefined;
 const chapters=formSections(blocks);
 const conditionalScopes=document?sourceConditions(document):[];
 const issues=validation?.issues??[];
 const activeQuestionIds=new Set(validation?.rules.map(rule=>rule.id)??[]);
 const questionPolicy=document?sourcePolicy(document):undefined;
 function goToIssue(){
  const root=formRef.current;
  if(!root)return;
  for(const issue of [...issues.filter(item=>item.kind==='invalid'),...issues.filter(item=>item.kind==='missing')]){
   const target=root.querySelector<HTMLElement>(`[data-source-field="${CSS.escape(issue.id)}"], [data-source-table="${CSS.escape(issue.id)}"]`);
   const input=target?.querySelector<HTMLElement>('input:not([disabled]),select:not([disabled]),textarea:not([disabled])');
   if(!input)continue;
   for(let parent=input.parentElement;parent&&parent!==root;parent=parent.parentElement){
    if(parent instanceof HTMLDetailsElement)parent.open=true;
   }
   input.focus();
   return;
  }
 }
 function progress(selected:SourceBlock[]){
  const fields=validation?.rules.filter(rule=>selected.some(block=>
   block.kind==='table'&&block.table===rule.table||block.kind==='paragraph'&&(
    !!block.id&&block.id===rule.question?.paragraph||sourceParagraphSlots(block).some(slot=>slot.id===rule.id))))??[];
  const missing=new Set(issues.map(issue=>issue.id));
  const emptyTables=selected.filter(block=>block.kind==='table'&&missing.has(`table:${block.table}`)).length;
  if(emptyTables)return `${fields.filter(rule=>!missing.has(rule.id)).length}/${fields.length} wajib · ${emptyTables} tabel kosong`;
  return fields.length?`${fields.filter(rule=>!missing.has(rule.id)).length}/${fields.length} wajib`:null;
 }
 function renderItemEvidence(table:number,row:number){
  if(!document)return null;
  if(compactPeriodic){const question=questions.find(q=>q.table===table&&q.row===row);const target=question&&periodicEvidenceTarget(document,table,row,question.label);return target?<InlineItemEvidence key={target.id} scope={`${packageId}:form-${document.id}`} target={target} editable={canEdit} onChanged={onAnswersChanged}/>:null;}
  if(phase!=='calibration')return null;
  const target=calibrationEvidenceTarget(document,table,row);if(!target)return null;
  return <InlineItemEvidence key={target.id} scope={`${packageId}:form-${document.id}`} target={target} editable={canEdit} uploadAllowed={target.uploadAllowed} onChanged={onAnswersChanged}/>;
 }
 function renderQuestion(item:SourceQuestion,alwaysVisible=false){
 const needsAttention=sourceQuestionNeedsAttention(item,answers[item.id]??'',activeQuestionIds.has(item.id),questionPolicy?.concernValues?.[item.id],questionPolicy?.attentionValues?.[item.id]);
 if(!alwaysVisible&&(filter==='missing'&&sourceQuestionAnswered(item,answers[item.id]??'')&&!auditNotesMissing.some(q=>q.id===item.id)||filter==='attention'&&!needsAttention))return null;
 const auditNote=phase==='audit'&&document?auditNoteKey(document,item):undefined,auditEvidence=phase==='audit'&&document?auditEvidenceTarget(document,item):undefined;
 const table=document?.tables.find(table=>table.table===item.table),noteColumn=table?.rows[0]?.findIndex(label=>/keterangan|catatan/i.test(label))??-1;
 return <div className={`structured-checklist-item${phase==='calibration'||compactPeriodic?' p2-calibration-row':''}`} key={item.id}><div className="structured-checklist-question"><span>{item.number}</span><strong>{item.label}</strong></div><fieldset data-source-field={item.id} className="structured-checklist-options" aria-label={item.label}>{compactPeriodic&&!canEdit ? <span>{sourceQuestionSelection(item,answers[item.id]??'').join(', ')||'Belum diisi'}</span> : item.options.map(option=><label className={`structured-choice ${sourceQuestionSelection(item,answers[item.id]??'').includes(option)?'selected':''}`} key={option}><input type={item.multiple?'checkbox':'radio'} name={`${key}:${item.id}`} disabled={!canEdit} checked={sourceQuestionSelection(item,answers[item.id]??'').includes(option)} onChange={()=>{const selected=sourceQuestionSelection(item,answers[item.id]??'');update(item.id,item.multiple?JSON.stringify(selected.includes(option)?selected.filter(value=>value!==option):[...selected,option]):option);}}/>{option}</label>)}</fieldset>{/^Lainnya\s*:/i.test(answers[item.id]??'')&&<label className="wf-field p2-other-detail">Uraian lainnya<input aria-label={`Uraian lainnya ${item.label}`} disabled={!canEdit} value={answers[`detail:${item.id}`]??''} onChange={e=>persist(`detail:${item.id}`,e.target.value)}/></label>}{auditNote?<label className="wf-field"><span>Catatan pemeriksaan{activeQuestionIds.has(item.id)&&auditAnswerNeedsNote(document?.survey??survey,item.id,answers[item.id]??'',answers)?' *':''}</span><textarea rows={1} aria-label={`Catatan ${item.number||item.label}`} disabled={!canEdit} value={answers[auditNote]??''} onChange={e=>persist(auditNote,e.target.value)}/></label>:phase==='calibration'||compactPeriodic?!canEdit?<div className="p2-calibration-note p3-note-readonly"><span className="wf-note">Catatan</span><div>{answers[noteColumn>=0?sourceCellKey(item.table,item.row,noteColumn+1):`note:${item.id}`]?.trim()||'—'}</div></div>:<label className="wf-field p2-calibration-note"><span>Catatan</span><textarea rows={1} placeholder="Tulis catatan..." aria-label={`Catatan ${item.number||item.label}`} disabled={!canEdit} value={answers[noteColumn>=0?sourceCellKey(item.table,item.row,noteColumn+1):`note:${item.id}`]??''} onChange={e=>{if(noteColumn>=0)updateCell(sourceCellKey(item.table,item.row,noteColumn+1),e.target.value);else persist(`note:${item.id}`,e.target.value);}}/></label>:noteColumn>=0&&<details open={needsAttention&&!answers[sourceCellKey(item.table,item.row,noteColumn+1)]?.trim()?true:undefined}><summary>{needsAttention?'Catatan tindak lanjut':'Catatan'}</summary><textarea rows={2} aria-label={`Catatan ${item.number||item.label}`} disabled={!canEdit} value={answers[sourceCellKey(item.table,item.row,noteColumn+1)]??''} onChange={e=>updateCell(sourceCellKey(item.table,item.row,noteColumn+1),e.target.value)}/></details>}{auditEvidence&&document?<InlineItemEvidence key={auditEvidence.id} scope={`${packageId}:form-${document.id}`} target={auditEvidence} editable={canEdit} onChanged={onAnswersChanged}/>:phase==='calibration'?<div className="p2-calibration-evidence">{renderItemEvidence(item.table,item.row)}</div>:compactPeriodic?<div className="p2-calibration-evidence">{questions.find(q=>q.table===item.table&&q.row===item.row)?.id===item.id?renderItemEvidence(item.table,item.row):null}</div>:renderItemEvidence(item.table,item.row)}{document&&<LinkedChecklistEvidence scope={`${packageId}:form-${document.id}`} itemId={`${document.id}:${item.id}`}/>}</div>;
 }
 function renderBlocks(selected:SourceBlock[]){return selected.map((block,index)=>{
 if(block.kind==='heading')return null;
 if(attachmentStart>=0&&blocks.indexOf(block)>attachmentStart)return null;
 if(block.kind==='paragraph'){
  const question=questions.find(item=>item.paragraph===block.id);if(question&&question.id===decision?.id)return null;if(question)return <div key={block.id}>{renderQuestion(question)}</div>;
  if(document?.phase==='staged'&&document.survey==='RNI'&&['p37','p38'].includes(block.id??'')&&questions.some(q=>q.id==='paragraph:p36'))return null;
  if(!block.text)return null;
  if(document?.phase==='staged'&&document.survey==='PCI AI'&&['p1','p2','p3'].includes(block.id??''))return null;
  const slots=sourceParagraphSlots(block);
  if(slots.length)return <div className="wf-fields" key={block.id}>{slots.map(slot=>{const rule=validation?.rules.find(r=>r.id===slot.id);return <label className="wf-field" data-source-field={slot.id} key={slot.id}>{slot.label}<input disabled={!canEdit} type={rule?.kind==='date'?'date':rule?.kind==='number'?'number':'text'} step="any" placeholder={slot.placeholder} value={answers[slot.id]??''} onChange={e=>persist(slot.id,e.target.value)}/></label>;})}</div>;
  return <p className="wf-note" key={block.id}>{block.text}</p>;
 }
 const table=document?.tables.find(item=>item.table===block.table);if(!table||!document)return null;
 if(table.rows[0]?.some(cell=>/KEMENTERIAN|DIREKTORAT JENDERAL/i.test(cell)))return null;
 if(phase==='staged'&&sourcePolicy(document)?.tables[String(table.table)]?.mode==='reference')return <div key={`reference:${table.table}`} className="wf-table-wrap"><small>Referensi teknis · bukan isian pemeriksaan</small><table className="wf-table"><thead><tr>{table.rows[0]?.map((cell,i)=><th key={i}>{cell}</th>)}</tr></thead><tbody>{table.rows.slice(1).map((row,i)=><tr key={i}>{row.map((cell,j)=><td key={j}>{cell}</td>)}</tr>)}</tbody></table></div>;
 const items=questions.filter(item=>item.table===table.table);
 return <div className="source-table-section" data-source-table={`table:${table.table}`} key={`table:${table.table}`}>{phase!=='calibration'&&!compactPeriodic&&/dokumentasi|lampiran/i.test(table.heading??'')&&<p><a href={`#${documentAttachmentId(`${packageId}:form-${document.id}`)}`}>Kelola berkas di Dokumen &amp; Lampiran</a></p>}{items.map(item=>renderQuestion(item))}{items.length?<details><summary>Rincian hasil</summary><SourceResultTables projectInfo={projectInfo} document={document} answers={answers} editable={canEdit} onChange={updateCell} onlyTable={table.table} renderRowEvidence={(tableNumber,row)=>questions.some(q=>q.table===tableNumber&&q.row===row)?null:renderItemEvidence(tableNumber,row)}/></details>:<SourceResultTables projectInfo={projectInfo} document={document} answers={answers} editable={canEdit} onChange={updateCell} onlyTable={table.table} renderRowEvidence={(tableNumber,row)=>questions.some(q=>q.table===tableNumber&&q.row===row)?null:renderItemEvidence(tableNumber,row)}/>}</div>;
 });}
 return <section ref={formRef} data-source-document-id={document?.id} className="wf-panel source-exact-checklist"><div className="wf-panel-head"><h3>Formulir pemeriksaan {survey==='PCI'?(pciManual?'PCI Manual':'PCI AI'):survey}{phase==='audit'?` · Tingkat ${Number(packageId.match(/::audit-(\d+)/)?.[1]??1)}`:''}</h3><span>{validation?`${validation.completed}/${validation.required} wajib`: `${questions.filter(item=>sourceQuestionAnswered(item,answers[item.id]??'')).length}/${questions.length} jawaban`}</span></div><div className="wf-body">{phase==='calibration'&&readOnlyAnswers===undefined&&<p className="wf-note">Isian pemeriksaan masih berupa draf pada perangkat ini.</p>}<div className="wf-toolbar">{!hideSurveySelector&&<label>Jenis survei<select aria-label="Jenis survei checklist sumber" disabled={!surveyTypes.length} value={survey} onChange={e=>{setSurvey(e.target.value as SurveyType);onSurveyChange?.(e.target.value as SurveyType);}}>{!surveyTypes.length&&<option value={survey}>Lingkup survei belum ditetapkan</option>}{surveyTypes.map(type=><option key={type}>{type}</option>)}</select></label>}{survey==='PCI'&&phase==='staged'&&<label>Metode survei <strong>{pciManual?'PCI Manual':'PCI berbasis AI'}</strong></label>}<label>Tampilkan<select aria-label="Filter checklist sumber" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Semua butir</option><option value="missing">Belum dijawab</option><option value="attention">Perlu pemeriksaan</option></select></label></div>
 {conditionalScopes.length>0&&<details className="structured-checklist-section"><summary>{compactPeriodic?'Kondisi pemeriksaan':'Keberlakuan butir kondisional'} ({conditionalScopes.length})</summary>{!compactPeriodic&&<p className="wf-note">Nyatakan sesuai kondisi survei. Jawaban yang sudah terisi mengaktifkan butir terkait kecuali dinyatakan tidak berlaku. Cabang jenis alat dan penggantian sensor mengikuti jawaban sumber.</p>}{conditionalScopes.map(scope=><label className="wf-field" key={scope.key}>{scope.label}<select aria-label={`Keberlakuan ${scope.label}`} disabled={!canEdit} value={answers[scope.key!]??''} onChange={e=>persist(scope.key!,e.target.value)}><option value="">Belum dinyatakan</option><option value="yes">Berlaku</option><option value="no">Tidak berlaku</option></select></label>)}</details>}
 {auditNotesMissing.length>0&&<div className="wf-callout warn">{auditNotesMissing.length} catatan pemeriksaan perlu dilengkapi.</div>}
 {issues.length>0&&<div className="wf-callout warn"><span role="status">{issues.length} isian perlu dilengkapi atau diperbaiki.</span>{compactPeriodic&&canEdit&&filter==='all'&&<button type="button" className="wf-button" onClick={goToIssue}>Ke isian yang perlu diperiksa</button>}</div>}
 {!canEdit&&!compactPeriodic&&<p className="stage-readonly-note">{phase==='audit'?`Lihat saja · Audit Tingkat ${Number(packageId.match(/::audit-(\d+)/)?.[1]??1)} dikerjakan oleh ${Number(packageId.match(/::audit-(\d+)/)?.[1]??1)===1?'Penyedia':Number(packageId.match(/::audit-(\d+)/)?.[1]??1)===2?'Balai':'Direktorat'}.`:'Formulir ini hanya dapat diubah oleh pemeriksa yang berwenang.'}</p>}
 {decision&&<section className="wf-panel" aria-label="Kesimpulan Verval bertahap"><div className="wf-panel-head"><h3>Kesimpulan Verval bertahap</h3></div><div className="wf-body"><p className="wf-note">Catat hasil untuk tahap pemeriksaan ini. Keputusan dibaca dalam analisis setelah pemeriksaan BA yang berlaku.</p>{renderQuestion(decision,true)}</div></section>}
 {!document?<p role="alert">{surveyTypes.length?'Formulir kegiatan ini belum tersedia. Kelengkapan belum dapat dinilai.':'Lingkup jenis survei paket belum ditetapkan. Tidak ada formulir yang dapat diisi.'}</p>:<>{chapters.map((chapter,index)=>{
 const groups=chapter.groups.filter(group=>group.blocks.some(block=>block.kind!=='heading'&&(attachmentStart<0||blocks.indexOf(block)<=attachmentStart)));
 if(!groups.length)return null;
 const content=groups.map((group,i)=>{const body=renderBlocks(group.blocks);if(!group.label||group.label===chapter.label)return <div key={i}>{body}</div>;
 const items=questionsInBlocks(questions,group.blocks);
 return <details className="structured-checklist-section" key={i} open={!compactPeriodic&&!chapter.label&&i===0}><summary><strong>{group.label}</strong>{compactPeriodic ? <span>{progress(group.blocks)}</span> : items.length>0&&<span>{items.filter(item=>sourceQuestionAnswered(item,answers[item.id]??'')).length}/{items.length} terjawab</span>}</summary>{body}</details>;});
 return chapter.label?<details className="structured-checklist-section operational-form-chapter" key={`${chapter.label}:${index}`} open={!compactPeriodic&&index===0}><summary><strong>{chapter.label}</strong>{compactPeriodic&&<span>{progress(groups.flatMap(group=>group.blocks))}</span>}</summary>{content}</details>:<div key={index}>{content}</div>;
 })}{phase==='calibration'||compactPeriodic?<details className="p2-general-documents structured-checklist-section"><summary>{compactPeriodic?'Dokumen umum pemeriksaan':'Dokumen umum survei'}</summary><DocumentAttachments namedCategoriesOnly title={compactPeriodic?'Dokumen umum pemeriksaan':'Dokumen umum survei'} compactPeriodic={compactPeriodic} scope={`${packageId}:form-${document.id}`} legacyFileKeys={legacyPeriodFileKeys(packageId,survey==='PCI'?(pciManual?'PCI Manual':'PCI AI'):survey,phase)} legacyEvidenceIds={legacyEvidenceIds} categories={[...new Set([...attachmentCategories,...additionalAttachmentCategories])]} linkTargets={questions.map(item=>({id:`${document.id}:${item.id}`,label:`${item.number} ${item.label}`.trim()}))} uploadCategories={compactPeriodic?generalUploadCategories:undefined} allowNewUploads={(compactPeriodic?generalUploadCategories:generalCategories).length>0} editable={canEdit} onChanged={onAnswersChanged}/></details>:<DocumentAttachments compactPeriodic={compactPeriodic} scope={`${packageId}:form-${document.id}`} legacyFileKeys={legacyPeriodFileKeys(packageId,survey==='PCI'?(pciManual?'PCI Manual':'PCI AI'):survey,phase)} legacyEvidenceIds={legacyEvidenceIds} categories={[...new Set([...attachmentCategories,...additionalAttachmentCategories])]} linkTargets={questions.map(item=>({id:`${document.id}:${item.id}`,label:`${item.number} ${item.label}`.trim()}))} editable={canEdit} onChanged={onAnswersChanged}/>}</>}
 {notice&&<small role="status">{notice}</small>}{!compactPeriodic&&<small>Jawaban dan keputusan pemeriksa dicatat terpisah.</small>}</div></section>;
}
