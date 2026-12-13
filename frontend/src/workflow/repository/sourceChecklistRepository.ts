import {missingAuditNotes} from '../auditItemReview';
import type {OperationalWorkflowState} from '../model';
import {isAdministrativeReminder} from '../correctionSourcePolicy';
import {correctionRecordLink} from '../correctionRecordLink';
import {sourceQuestionConcern} from '../sourceConcernEvaluation';
import {sourceScalarResult} from '../sourceScalarEvaluation';
import {bridgeSamplingResult,lendutanOngoingResults} from '../sourceTechnicalEvaluation';
import {lendutanPeriodStatus} from './lendutanPeriod';
import {readLocal} from './localPersistence';
import {sourceDocument,documentQuestions,sourceDocumentKey} from '../sourceDocumentModel';
import {validateSourceDocument,sourcePolicy} from '../sourceFormValidation';
import type {ChecklistProjectInfo} from '../checklistProjectValues';
export function sourceInspectionStatus(packageScope:string,survey:string,phase:string,pciManual=true,projectInfo?:ChecklistProjectInfo,submittedAnswers?:Record<string,string>){
 if(survey==='Lendutan'&&['internal','periodic14'].includes(phase))return {...lendutanPeriodStatus(packageScope,phase),technicalFailures:[] as string[],documentId:undefined,missingNotes:[],concernItems:[] as {questionId:string;label:string;answer:string}[]};
 const document=sourceDocument(survey,phase,pciManual,Number(packageScope.match(/::audit-(\d+)/)?.[1]??1));
 if(!document)return {complete:false,concerns:[],technicalFailures:[] as string[],reason:`Form sumber ${survey} belum tersedia.`,sourceHash:'',documentId:undefined,missingNotes:[],concernItems:[] as {questionId:string;label:string;answer:string}[]};
 const answers=submittedAnswers??readLocal<Record<string,string>>(sourceDocumentKey(packageScope,document.id),document.derivedFrom?readLocal(sourceDocumentKey(packageScope,document.derivedFrom),{}):{}),questions=documentQuestions(document);
 const validation=validateSourceDocument(document,answers,projectInfo),active=new Set(validation.rules.map(rule=>rule.id));
 const technicalFailures:string[]=[];
 const polarity=sourcePolicy(document)?.concernValues??{};
 const concernItems=questions.filter(question=>sourceQuestionConcern(question,answers[question.id]??'',active.has(question.id),polarity[question.id])).map(question=>({questionId:question.id,label:`${question.number} ${question.label}`,answer:answers[question.id]??''}));
 const concerns=concernItems.map(item=>item.label);
 for(const row of new Set(validation.rules.filter(r=>r.table!==undefined).map(r=>`${r.table}:${r.row}`))){const [t,r]=row.split(':').map(Number);const scalar=sourceScalarResult(document,t,r,answers);if(scalar&&(/^Tidak/.test(scalar.label)||scalar.label==='Belum dapat dinilai'&&!!answers[`value:t${t}:r${r}:c${scalar.column+1}`]?.trim())){const reason=`${scalar.label}: ${scalar.reason}`;concerns.push(reason);technicalFailures.push(reason);}const bridge=bridgeSamplingResult(document,t,r,answers);if(bridge&&['Minor','Major'].includes(bridge.label))concerns.push(`T${t}/R${r} — ${bridge.label}: ${bridge.reason}`);}
 const technical=lendutanOngoingResults(document,answers);
 concerns.push(...technical.filter(item=>!item.pass).map(item=>`${item.label}: ${item.reason}`));
 const missingNotes=missingAuditNotes(document,answers,active);
 const complete=validation.complete&&technical.every(item=>item.known);
 concerns.push(...validation.issues.filter(issue=>issue.kind==='invalid').map(issue=>`${issue.label}: ${issue.reason}`));
 const missing=validation?.issues.filter(issue=>issue.kind==='missing').length??0;
 return {complete,concerns,technicalFailures,reason:complete?'':missing?`Checklist sumber ${survey} masih memiliki ${missing} isian wajib kosong.`:`Checklist sumber ${survey} belum terjawab seluruhnya.`,sourceHash:document.sha256,validation,documentId:document.id,concernItems,missingNotes};
}

/** Recorded quality findings from the same package, never inferred from draft answers. */
export function priorAuditFindings(state: Pick<OperationalWorkflowState,'project'|'corrections'|'dailyRecords'>, level:1|2|3){
 const stages=new Set(['Persiapan','Persiapan & SPMK','Kalibrasi','Validasi produksi','Survei harian','Verval 14 hari','Gerbang RNI/LRS']);
 return state.corrections.filter(c=>{
  const audit=/^Audit tingkat ([123])$/i.exec(c.blockedStage);
  return !isAdministrativeReminder(c.source)&&state.project.surveyTypes.includes(c.surveyType)&&
   (stages.has(c.blockedStage)||!!audit&&Number(audit[1])<level);
 }).map(c=>({case:c,record:c.road&&state.project.routes.includes(c.road)?correctionRecordLink(state.dailyRecords,c.road,c.surveyType,c.linkedRecordId):undefined}));
}
