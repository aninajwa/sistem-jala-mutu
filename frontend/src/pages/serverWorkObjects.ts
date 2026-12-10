/** P1 work-context identities, not official asset codes or technical approval. */
import { parseLocationRows, type LocationRow } from './serverPackageLocations';
import type { DailySurveyRecord, SurveyType } from '../workflow/model';
export const WORK_OBJECT_TYPES = {
  IRI: { survey: 'IRI', label: 'Referensi segmen / STA dan lajur', variantKey: 'iriClass', variants: ['Kelas 1','Kelas 3'] },
  PCI: { survey: 'PCI', label: 'Referensi unit sampel / seksi', variantKey: 'pciMethod', variants: ['Manual','AI'] },
  LENDUTAN: { survey: 'Lendutan', label: 'Referensi titik uji / STA', variantKey: 'method', variants: ['FWD','LWD'] },
  JEMBATAN: { survey: 'Jembatan', label: 'Nomor / nama jembatan', variantKey: 'inspection', variants: ['Inventarisasi','Detail','Rutin','Khusus'] },
  LERENG: { survey: 'Lereng', label: 'Referensi lereng / STA', variantKey: 'activity', variants: ['Inventarisasi baru','Inventarisasi ulang','Inventarisasi cepat','Inspeksi rutin','Inspeksi berkala','Inspeksi khusus'] },
  DRAINASE: { survey: 'Drainase', label: 'Referensi objek drainase / lokasi', variantKey: 'drainageObject', variants: ['Saluran samping jalan','Saluran tengah jalan','Gorong-gorong','Saluran terjunan lereng'] },
  LALU_LINTAS: { survey: 'Lalu Lintas', label: 'Referensi pos pengamatan / arah', variantKey: 'trafficMethod', variants: ['Durasi pendek','Menerus'] },
  RNI: { survey: 'RNI', label: 'Referensi LRP / fitur inventori / segmen', variantKey: null, variants: [] },
} satisfies Record<string, {survey: SurveyType; label: string; variantKey: string | null; variants: string[]}>;
export type WorkObjectRule = {survey: SurveyType; label: string; variantKey: string | null; variants: string[]};
export function workObjectRule(code: string | null | undefined): WorkObjectRule | undefined {
  return code && Object.hasOwn(WORK_OBJECT_TYPES, code) ? WORK_OBJECT_TYPES[code as keyof typeof WORK_OBJECT_TYPES] : undefined;
}
export type WorkLocation = LocationRow & { selectable: boolean };
export type WorkObjectData = {referensi_objek:string; referensi_sumber:string; varian:string|null; aktif:boolean};
export type WorkObject = WorkObjectData & {objek_id:number; lokasi_id:number; versi:number; linked:boolean};
export type WorkObjectsData = {paket_id:number; scope_version:number|null; locations:WorkLocation[]; objects:WorkObject[]};
export type WorkObjectsSnapshot = {enabled:false; data:null} | {enabled:true; data:WorkObjectsData};
export type WorkObjectPayload = {lokasi_id:number; expected_scope_version:number; data:WorkObjectData; expected_version?:number};
const object = (v:unknown): v is Record<string,unknown> => !!v && typeof v==='object' && !Array.isArray(v);
export const workId = (v:unknown):v is number => typeof v==='number'&&Number.isInteger(v)&&v>0&&v<=2147483647;
const text = (v:unknown,max:number):v is string => typeof v==='string'&&v.trim().length>0&&v.trim().length<=max;
const validVariant = (rule:WorkObjectRule,value:unknown) => rule.variants.length===0 ? value===null : typeof value==='string'&&rule.variants.includes(value);
export function parseWorkObjects(value:unknown,packageId:number):WorkObjectsSnapshot {
  const error=()=>new Error('Respons identitas objek pekerjaan tidak sesuai. Muat ulang.');
  if (!workId(packageId)||!object(value)) throw error();
  if (value.enabled===false&&value.data===null) return {enabled:false,data:null};
  if (value.enabled!==true||!object(value.data)) throw error();
  const data=value.data;
  if(data.paket_id!==packageId||(data.scope_version!==null&&!workId(data.scope_version))||!Array.isArray(data.locations)||!Array.isArray(data.objects))throw error();
  const locations=parseLocationRows(data.locations,packageId) as WorkLocation[];
  if(locations.some(l=>typeof l.selectable!=='boolean'||(l.selectable&&(!l.ruas_id||!l.jenis_survei_id||!workObjectRule(l.kode_survei)||!data.scope_version||
    (l.jembatan_id!==null&&l.kode_survei!=='JEMBATAN')||(l.lereng_id!==null&&l.kode_survei!=='LERENG')))))throw error();
  const byLocation=new Map(locations.map(l=>[l.lokasi_id,l]));const ids=new Set<number>();
  for(const raw of data.objects){
    if(!object(raw)||!workId(raw.objek_id)||ids.has(raw.objek_id)||!workId(raw.lokasi_id)||!workId(raw.versi)||
      typeof raw.aktif!=='boolean'||typeof raw.linked!=='boolean'||!text(raw.referensi_objek,255)||!text(raw.referensi_sumber,1000)||
      (raw.varian!==null&&!text(raw.varian,100)))throw error();
    const loc=byLocation.get(raw.lokasi_id);if(!loc)throw error();
    const rule=workObjectRule(loc.kode_survei);if(loc.selectable&&(!rule||!validVariant(rule,raw.varian)))throw error();
    ids.add(raw.objek_id);
  }
  return {enabled:true,data:{paket_id:packageId,scope_version:data.scope_version as number|null,locations,objects:data.objects as WorkObject[]}};
}
export function workLocationLabel(loc:WorkLocation){
  return [[loc.nomor_ruas,loc.nama_ruas].filter(Boolean).join(' ')||`Ruas #${loc.ruas_id??'—'}`,loc.nama_survei||loc.kode_survei||'Survei belum tercatat',loc.semester===null?'Tanpa semester':`Semester ${loc.semester}`,
    loc.jembatan_id===null?'':`Jembatan #${loc.jembatan_id}`,loc.lereng_id===null?'':`Lereng #${loc.lereng_id}`,`Lokasi #${loc.lokasi_id}`].filter(Boolean).join(' · ');
}
export function workObjectLabel(item:WorkObject){return `${item.referensi_objek}${item.varian?` · ${item.varian}`:''} · #${item.objek_id}`;}
export function workObjectPayload(snapshot:WorkObjectsData,locationId:number,data:WorkObjectData,existing?:WorkObject):WorkObjectPayload{
  const loc=snapshot.locations.find(l=>l.lokasi_id===locationId&&l.selectable);const rule=workObjectRule(loc?.kode_survei);
  if(!workId(snapshot.scope_version)||!loc||!rule||!text(data.referensi_objek,255)||!text(data.referensi_sumber,1000)||!validVariant(rule,data.varian)||typeof data.aktif!=='boolean')throw new Error('Lengkapi referensi, varian dan lokasi dalam lingkup kontrak.');
  const cleaned:WorkObjectData={referensi_objek:data.referensi_objek.trim(),referensi_sumber:data.referensi_sumber.trim(),varian:data.varian,aktif:data.aktif};
  if(existing){const current=snapshot.objects.find(o=>o.objek_id===existing.objek_id);if(!current||current.lokasi_id!==locationId||current.versi!==existing.versi)throw new Error('Versi objek berubah. Muat ulang.');
    if(current.linked&&(cleaned.referensi_objek!==current.referensi_objek||cleaned.referensi_sumber!==current.referensi_sumber||cleaned.varian!==current.varian))throw new Error('Referensi objek yang sudah digunakan dikunci.');}
  return {lokasi_id:locationId,expected_scope_version:snapshot.scope_version,data:cleaned,...(existing?{expected_version:existing.versi}:{})};
}
export function verifyWorkObjectReceipt(value:unknown,payload:WorkObjectPayload,existingId?:number):number{
  if(!object(value)||!workId(value.objek_id)||value.lokasi_id!==payload.lokasi_id||value.scope_version!==payload.expected_scope_version||value.versi!==(payload.expected_version??0)+1||(existingId!==undefined&&value.objek_id!==existingId))throw new Error('Penyimpanan objek belum dapat dikonfirmasi. Muat ulang.');
  return value.objek_id;
}
export function eligibleWorkLocations(snapshot:WorkObjectsData,survey:SurveyType,roadId:number|undefined){
  return snapshot.locations.filter(l=>l.selectable&&l.ruas_id===roadId&&workObjectRule(l.kode_survei)?.survey===survey);
}
export function selectableWorkObjects(snapshot:WorkObjectsData,locationId:number|undefined,previousId?:number){
  return snapshot.objects.filter(o=>o.lokasi_id===locationId&&(o.aktif||o.objek_id===previousId));
}
type DailyContext=Pick<DailySurveyRecord,'locationId'|'objectId'|'surveyType'|'road'|'technicalData'>;
/** Context is checked on every linked save, even if form validation was bypassed. Legacy edit stays unresolved. */
export function dailyWorkContextError(snapshot:WorkObjectsSnapshot|undefined,roadId:number|undefined,record:DailyContext,previous?:DailyContext):string|undefined{
  if(snapshot?.enabled===false){return record.locationId!==undefined||record.objectId!==undefined?'Identitas objek server belum diaktifkan.':undefined;}
  if(!snapshot?.enabled)return 'Referensi objek pekerjaan belum termuat.';
  if(record.locationId===undefined&&record.objectId===undefined&&previous&&previous.locationId===undefined&&previous.objectId===undefined&&previous.road===record.road&&previous.surveyType===record.surveyType)return;
  if(!workId(record.locationId)||!workId(record.objectId))return 'Pilih lokasi dan objek pekerjaan.';
  const loc=eligibleWorkLocations(snapshot.data,record.surveyType,roadId).find(l=>l.lokasi_id===record.locationId);
  const obj=selectableWorkObjects(snapshot.data,record.locationId,previous?.objectId).find(o=>o.objek_id===record.objectId);
  if(!loc||!obj)return 'Objek tidak sesuai lokasi, ruas atau lingkup survei.';
  const rule=workObjectRule(loc.kode_survei)!;
  if(record.technicalData?.assetId!==obj.referensi_objek||(rule.variantKey&&record.technicalData?.[rule.variantKey]!==obj.varian))return 'Referensi dan varian data teknis harus sesuai objek terpilih.';
  return undefined;
}
export function selectedObjectTechnicalData(obj:WorkObject,rule:WorkObjectRule,previous:Record<string,string>|undefined){
  return {...previous,assetId:obj.referensi_objek,...(rule.variantKey&&obj.varian!==null?{[rule.variantKey]:obj.varian}:{})};
}
