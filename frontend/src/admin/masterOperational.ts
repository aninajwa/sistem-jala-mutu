import {builtinMasterId,resolveMasterReference} from './masterReference';
import { activeMasterRows, type MasterRow } from './masterRegistry';
import { SURVEY_TYPES, type CalibrationRecord, type OperationalWorkflowState, type SurveyType } from '../workflow/model';
const norm=(s:string)=>s.trim().toLocaleLowerCase('id-ID');
/** A master reference supplies identity only. The package stores a copy, not a live join. */
export function assignmentMasterOptions(rows:readonly MasterRow[],survey:SurveyType,contractor:string){
 const active=activeMasterRows(rows);
 // A local administrative survey reference must never open an unsupported workflow.
 const surveyRef=resolveMasterReference(rows,builtinMasterId('Jenis survei',survey),'Jenis survei');
 if(!SURVEY_TYPES.includes(survey)||!surveyRef||surveyRef.status!=='Aktif'||surveyRef.name!==survey||surveyRef.origin!=='Bawaan')return {tools:[],people:[]};
 const surveyIds=new Set([surveyRef.id]);
 const belongs=(r:MasterRow)=>!!contractor.trim()&&norm(r.fields.penyedia??'')===norm(contractor);
 return {tools:active.filter(r=>r.category==='Alat survei'&&surveyIds.has(resolveMasterReference(rows,r.fields.surveyId,'Jenis survei')?.id??'')&&belongs(r)&&!!r.fields.nomorSeri?.trim()),people:active.filter(r=>r.category==='Personel'&&belongs(r))};
}
export function assignmentToolSnapshot(row:MasterRow):Partial<CalibrationRecord>{
 return {equipmentMasterRef:row.id,equipment:row.name,serialNumber:row.fields.nomorSeri,year:undefined,condition:'',standardReference:'',certificateReference:'',lastCalibrated:'',dueDate:'',qualificationValid:false,trainingVerified:false};
}
export function assignmentPersonSnapshot(row:MasterRow):Partial<CalibrationRecord>{
 return {personnelMasterRef:row.id,personInCharge:row.name,qualificationValid:false,trainingVerified:false};
}

/** Existing identity snapshots remain usable even when a reference is retired.
 * New or changed references must resolve to the active package-scoped list. */
export function assignmentReferenceError(draft:Partial<CalibrationRecord>,previous:CalibrationRecord|undefined,options:ReturnType<typeof assignmentMasterOptions>):string|undefined{
 if(draft.equipmentMasterRef){
  const unchanged=previous?.equipmentMasterRef===draft.equipmentMasterRef&&previous?.equipment===draft.equipment&&previous?.serialNumber===draft.serialNumber&&previous?.surveyType===draft.surveyType;
  if(!unchanged&&!options.tools.some(r=>r.id===draft.equipmentMasterRef&&r.name===draft.equipment&&r.fields.nomorSeri===draft.serialNumber))return 'Referensi alat tidak sesuai atau tidak lagi aktif.';
 }
 if(draft.personnelMasterRef){
  const unchanged=previous?.personnelMasterRef===draft.personnelMasterRef&&previous?.personInCharge===draft.personInCharge&&previous?.surveyType===draft.surveyType;
  if(!unchanged&&!options.people.some(r=>r.id===draft.personnelMasterRef&&r.name===draft.personInCharge))return 'Referensi personel tidak sesuai atau tidak lagi aktif.';
 }
 return undefined;
}

/** Changing a manual equipment identity invalidates evidence tied to the previous tool.
 * Keep the draft's other fields and never mutate the stored assignment. */
export function changeAssignmentEquipment(draft:Partial<CalibrationRecord>, equipment:string, serialNumber:string):Partial<CalibrationRecord>{
 if(draft.equipment===equipment&&draft.serialNumber===serialNumber)return draft;
 return {...draft,equipment,serialNumber,equipmentMasterRef:undefined,year:undefined,condition:'',standardReference:'',certificateReference:'',lastCalibrated:'',dueDate:'',qualificationValid:false,trainingVerified:false};
}


/** Scope is taken from the contract snapshot, not an editable reference or a draft field. */
export function packageAssignmentOptions(rows:readonly MasterRow[],project:Pick<OperationalWorkflowState['project'],'contractor'|'surveyTypes'>,survey:SurveyType){
 if(!project.surveyTypes.includes(survey))return {tools:[],people:[]};
 return assignmentMasterOptions(rows,survey,project.contractor);
}

type ReferenceMatch = {id?:string;status:'Aktif'|'Nonaktif'|'Belum terhubung'|'Referensi tidak pasti'};
function uniqueNameMatch(rows:readonly MasterRow[],category:MasterRow['category'],name:string):ReferenceMatch {
 const hits=rows.filter(r=>r.category===category&&!!name.trim()&&norm(r.name)===norm(name));
 if(hits.length!==1)return {status:hits.length?'Referensi tidak pasti':'Belum terhubung'};
 const row=resolveMasterReference(rows,hits[0].id,category);
 return row ? {id:row.id,status:row.status} : {status:'Referensi tidak pasti'};
}
/** Read-only reconciliation. Never creates official organizations, changes package scope, or grants authorization. */
export function packageMasterLinks(state:Pick<OperationalWorkflowState,'project'|'calibrations'>,rows:readonly MasterRow[]){
 const {project}=state;
 const surveys=project.surveyTypes.map(survey=>{
  const candidates=rows.filter(r=>r.category==='Jenis survei'&&r.id===builtinMasterId('Jenis survei',survey)&&r.name===survey&&r.origin==='Bawaan');
  const match=candidates.length===1 ? resolveMasterReference(rows,candidates[0].id,'Jenis survei') : undefined;
  const reference:ReferenceMatch=match ? {id:match.id,status:match.status} : {status:candidates.length?'Referensi tidak pasti':'Belum terhubung'};
  const options=packageAssignmentOptions(rows,project,survey);
  return {survey,reference,tools:options.tools.length,people:options.people.length};
 });
 const assignments=state.calibrations.filter((a): a is typeof a & {surveyType:SurveyType} => a.surveyType !== undefined && project.surveyTypes.includes(a.surveyType)).map(a=>{
  const options=packageAssignmentOptions(rows,project,a.surveyType);
  const match=(id:string|undefined,kind:'Alat survei'|'Personel',matches:readonly MasterRow[],same:(r:MasterRow)=>boolean):ReferenceMatch=>{
   if(!id)return {status:'Belum terhubung'};
   const row=resolveMasterReference(rows,id,kind);
   if(!row)return {status:'Referensi tidak pasti'};
   if(row.status==='Nonaktif')return {id:row.id,status:'Nonaktif'};
   return {id:row.id,status:matches.some(r=>r.id===row.id&&same(r))?'Aktif':'Referensi tidak pasti'};
  };
  return {id:a.id,survey:a.surveyType,equipment:a.equipment,person:a.personInCharge,
    toolRef:match(a.equipmentMasterRef,'Alat survei',options.tools,r=>r.name===a.equipment&&r.fields.nomorSeri===a.serialNumber),
    personRef:match(a.personnelMasterRef,'Personel',options.people,r=>r.name===a.personInCharge)};
 });
 return {balai:uniqueNameMatch(rows,'Balai & wilayah',project.balai),surveys,assignments};
}
