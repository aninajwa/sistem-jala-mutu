import {builtinMasterId,resolveMasterReference} from './masterReference';
import { activeMasterRows, type MasterRow } from './masterRegistry';
import { SURVEY_TYPES, type CalibrationRecord, type SurveyType } from '../workflow/model';
const norm=(s:string)=>s.trim().toLocaleLowerCase('id-ID');
/** A master reference supplies identity only. The package stores a copy, not a live join. */
export function assignmentMasterOptions(rows:readonly MasterRow[],survey:SurveyType,contractor:string){
 const active=activeMasterRows(rows);
 // A local administrative survey reference must never open an unsupported workflow.
 const surveyIds=new Set(active.filter(r=>SURVEY_TYPES.includes(survey)&&r.category==='Jenis survei'&&r.name===survey&&r.origin==='Bawaan'&&r.id===builtinMasterId('Jenis survei',survey)).map(r=>r.id));
 if(!surveyIds.size)return {tools:[],people:[]};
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
