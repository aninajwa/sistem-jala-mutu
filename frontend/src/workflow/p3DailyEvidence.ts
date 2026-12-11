import type {DailySurveyRecord} from './model';
import type {ItemEvidenceTarget} from './repository/itemEvidence';
import {dailyChecks} from './surveyStandards';
export function dailySessionEvidenceScope(packageId:string,recordId:string):string {
 if(!recordId||recordId.includes(':')) throw new Error('Identitas kegiatan tidak valid.');
 return `${packageId}:stage3a-session-${recordId}`;
}
export const dailyNoteKey=(label:string)=>`p3-note:${label}`;
export function dailyCheckNote(record:Pick<DailySurveyRecord,'technicalData'>,label:string){return record.technicalData?.[dailyNoteKey(label)]??'';}
export const unconfirmedDailyChecks={surfaceDry:false,glareFree:false,speedAndLaneCompliant:false};
export type BridgeElement={id:string;checked?:boolean;element:string;damage:string;location:string;quantity:string;total:string;note:string};
export const bridgeElementFields=[['element','Elemen / kode elemen'],['damage','Jenis kerusakan'],['location','Lokasi kerusakan'],['quantity','Kuantitas kerusakan'],['total','Kuantitas total elemen'],['note','Catatan']] as const;
export function readBridgeElements(data:DailySurveyRecord['technicalData']):BridgeElement[]{
 try{const rows:unknown=JSON.parse(data?.p3BridgeElements??'[]');if(!Array.isArray(rows))return [];return rows.filter((r):r is BridgeElement=>!!r&&typeof r.id==='string'&&/^[a-zA-Z0-9-]+$/.test(r.id)&&(r.checked===undefined||typeof r.checked==='boolean')&&bridgeElementFields.every(([key])=>typeof r[key]==='string'));}catch{return [];}
}
export function dailyEvidenceTargets(record:Pick<DailySurveyRecord,'surveyType'|'technicalData'>){
 return [{id:'activity',label:'Dokumentasi kegiatan',category:'Bukti kegiatan'},...(record.surveyType==='Jembatan'?readBridgeElements(record.technicalData).map(row=>({id:`element-${row.id}`,label:row.element||'Elemen jembatan',category:'Foto elemen / kerusakan'})):[])];
}

export function resetDailyObservations(data:DailySurveyRecord['technicalData']){return Object.fromEntries(Object.entries(data??{}).filter(([key])=>!key.startsWith('p3-note:')&&key!=='p3BridgeElements'));}

/** Selected evidence for the actual survey object and method; IDs are stable, not labels or row positions.
 * KAK 2026 §§11.1–11.9, 11.10.4: references and documented observations, not a new mandatory upload rule. */
export function dailyCheckEvidence(record:Pick<DailySurveyRecord,'surveyType'|'technicalData'>,label:string):ItemEvidenceTarget|undefined {
 if(!dailyChecks(record).includes(label))return undefined;
 const definitions:Record<string,Record<string,[string,string]>>={
  IRI:{'Bounce test':['iri-bounce','Hasil bounce test'],'Suspensi':['iri-suspension','Dokumentasi pemeriksaan suspensi']},
  PCI:{'Unit sampel, kerusakan dan tingkat keparahan terdokumentasi':['pci-distress','Formulir unit sampel / foto kerusakan'],'Citra tajam, cakupan dan pencahayaan sesuai':['pci-image','Contoh citra survei']},
  Lendutan:{'Konfigurasi sensor dan jejak roda sesuai':['deflection-sensors','Dokumentasi posisi alat dan sensor']},
  Jembatan:{'Dokumentasi kondisi dan penanganan berjalan tersedia':['bridge-routine','Foto kondisi / penanganan'],'Foto inventarisasi/kerusakan memadai':['bridge-photo','Dokumentasi inventarisasi / kerusakan']},
  Lereng:{'Geometri koordinat/KM ditinjau pada peta':['slope-map','Peta dan koordinat lereng'],'Formulir bahaya/konsekuensi sesuai jenis keruntuhan':['slope-risk','Formulir bahaya / konsekuensi']},
  Drainase:{'Formulir kontrak dan keselamatan diperiksa':['drainage-form','Formulir inspeksi cepat drainase']},
  'Lalu Lintas':{'Metadata waktu, lajur, arah dan klasifikasi lengkap':['traffic-log','Logbook dan metadata pencacahan']},
  RNI:{'Seluruh 42 parameter diperiksa pada formulir sumber':['rni-inventory','Formulir inventori lengkap']},
 };
 const item=definitions[record.surveyType]?.[label];
 return item?{id:item[0],label:item[1],category:item[1]}:undefined;
}
/** Additional evidence is scoped to the saved session, never to an invented observation. */
export function dailyResultEvidence(record:Pick<DailySurveyRecord,'surveyType'|'technicalData'>):ItemEvidenceTarget|undefined{
 const map:Record<DailySurveyRecord['surveyType'],[string,string]>={IRI:['iri-results','Rekap hasil pengukuran IRI'],PCI:['pci-results','Rekap hasil PCI'],Lendutan:['deflection-results','Hasil pengukuran titik lendutan'],Jembatan:['bridge-results','Formulir pemeriksaan jembatan'],Lereng:['slope-results','Dokumentasi kondisi lereng'],Drainase:['drainage-results','Dokumentasi kondisi drainase'],'Lalu Lintas':['traffic-results','Rekap pencacahan kendaraan'],RNI:['rni-results','Dokumentasi penampang / perubahan inventori']};
 const item=map[record.surveyType];return item?{id:item[0],label:item[1],category:item[1]}:undefined;
}
