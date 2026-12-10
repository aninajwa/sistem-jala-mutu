import type { CalibrationRecord } from '../workflow/model';

export type MasterTool = { id:number; kode_survei:string; nama:string; nomor_seri:string|null; tahun_perolehan:number|null; kondisi:string|null; aktif:boolean|null };
export type MasterPerson = { id:number; nama:string; aktif:boolean|null };
export type MasterAssignmentOptions = { enabled:false } | { enabled:true; tools:MasterTool[]; people:MasterPerson[] };
const object=(v:unknown):v is Record<string,unknown>=>!!v && typeof v==='object' && !Array.isArray(v);
export const positiveMasterId=(v:unknown):v is number=>typeof v==='number' && Number.isSafeInteger(v) && v>0 && v<=2147483647;
const text=(v:unknown):v is string=>typeof v==='string' && !!v.trim() && v.length<=255;
const optionalText=(v:unknown)=>v===null || typeof v==='string' && v.length<=255;
const status=(v:unknown)=>v===null || v===true; // inactive records must not be offered
const distinct=(ids:number[])=>ids.length===new Set(ids).size;
export function parseMasterAssignmentOptions(response:unknown,packageId:number):MasterAssignmentOptions {
  if(!positiveMasterId(packageId)||!object(response))throw new Error('Respons referensi penugasan tidak sesuai.');
  if(response.enabled===false && response.data===null)return {enabled:false};
  if(response.enabled!==true || !object(response.data))throw new Error('Respons referensi penugasan tidak sesuai.');
  const d=response.data;
  if(d.paket_id!==packageId || !Array.isArray(d.alat) || !Array.isArray(d.personel) ||
     !d.alat.every(v=>object(v)&&positiveMasterId(v.id)&&text(v.kode_survei)&&text(v.nama)&&optionalText(v.nomor_seri)&&optionalText(v.kondisi)&&(v.tahun_perolehan===null||typeof v.tahun_perolehan==='number'&&Number.isSafeInteger(v.tahun_perolehan))&&status(v.aktif)) ||
     !d.personel.every(v=>object(v)&&positiveMasterId(v.id)&&text(v.nama)&&status(v.aktif)) ||
     !distinct(d.alat.map(v=>v.id))||!distinct(d.personel.map(v=>v.id)))throw new Error('Respons referensi penugasan tidak sesuai. Muat ulang.');
  return {enabled:true,tools:d.alat as MasterTool[],people:d.personel as MasterPerson[]};
}
export function completeMasterTool(tool:MasterTool):boolean {
  return text(tool.nama)&&text(tool.nomor_seri)&&text(tool.kondisi)&&typeof tool.tahun_perolehan==='number'&&Number.isInteger(tool.tahun_perolehan)&&tool.tahun_perolehan>=1900&&tool.tahun_perolehan<=2100;
}
export function toolsForSurvey(options:Extract<MasterAssignmentOptions,{enabled:true}>,code:string):MasterTool[] {
  return options.tools.filter(tool=>tool.kode_survei===code);
}
export const masterStatusLabel=(active:boolean|null)=>active===true?'Aktif':'Status belum tercatat';
export function selectMasterTool(draft:Partial<CalibrationRecord>,tool:MasterTool):Partial<CalibrationRecord> {
  if(!completeMasterTool(tool))throw new Error('Lengkapi metadata alat di Data Master terlebih dahulu.');
  if(draft.serverEquipmentId===tool.id)return draft;
  return {...draft,serverEquipmentId:tool.id,equipment:tool.nama,serialNumber:tool.nomor_seri!,year:tool.tahun_perolehan!,condition:tool.kondisi!,equipmentMasterRef:undefined,standardReference:'',certificateReference:'',lastCalibrated:'',dueDate:'',qualificationValid:false,trainingVerified:false};
}
export function selectMasterPerson(draft:Partial<CalibrationRecord>,person:MasterPerson):Partial<CalibrationRecord> {
  if(draft.serverPersonId===person.id)return draft;
  return {...draft,serverPersonId:person.id,personInCharge:person.nama,personnelMasterRef:undefined,qualificationValid:false,trainingVerified:false};
}
export function masterIdPayload(record:Partial<CalibrationRecord>):{alat_id?:number;personel_id?:number} {
  if(record.serverEquipmentId===undefined&&record.serverPersonId===undefined)return {};
  if(!positiveMasterId(record.serverEquipmentId)||!positiveMasterId(record.serverPersonId))throw new Error('ID alat dan personel harus dipilih bersama.');
  return {alat_id:record.serverEquipmentId,personel_id:record.serverPersonId};
}
type LinkedIdentity={alatId?:number;personelId?:number};
export function masterAssignmentError(draft:Partial<CalibrationRecord>,code:string,options:Extract<MasterAssignmentOptions,{enabled:true}>,previous?:CalibrationRecord,linked?:LinkedIdentity):string|undefined {
  if(!positiveMasterId(draft.serverEquipmentId)||!positiveMasterId(draft.serverPersonId))return 'Pilih alat dan personel berdasarkan ID Data Master.';
  const sameTool=previous&&linked?.alatId===draft.serverEquipmentId&&previous.equipment===draft.equipment&&previous.serialNumber===draft.serialNumber&&previous.year===draft.year&&previous.condition===draft.condition&&previous.surveyType===draft.surveyType;
  if(previous&&!sameTool)return 'Identitas dan metadata alat penugasan yang sudah tersimpan tidak boleh diganti.';
  if(!sameTool){
    const tool=toolsForSurvey(options,code).find(t=>t.id===draft.serverEquipmentId);
    if(!tool||!completeMasterTool(tool)||tool.nama!==draft.equipment||tool.nomor_seri!==draft.serialNumber||tool.tahun_perolehan!==draft.year||tool.kondisi!==draft.condition)return 'Alat tidak tersedia dalam lingkup survei atau metadata sudah berubah. Pilih ulang.';
  }
  const samePerson=previous&&linked?.personelId===draft.serverPersonId&&previous.personInCharge===draft.personInCharge;
  if(!samePerson&&!options.people.some(p=>p.id===draft.serverPersonId&&p.nama===draft.personInCharge))return 'Personel tidak tersedia dalam organisasi paket. Pilih ulang.';
  return undefined;
}
