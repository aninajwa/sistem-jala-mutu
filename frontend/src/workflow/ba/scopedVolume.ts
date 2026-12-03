import {BA_TEMPLATES,fieldsFor,type BaSurveyScope} from './baTemplateModel';
import type {ScopedEvidence} from './scopedEvidence';
export const scopedVolumeRules:Record<string,{unit:string;label:string;integer?:boolean}>={
 IRI:{unit:'lajur-km',label:'Panjang (Lajur-KM)'},PCI:{unit:'km',label:'Panjang (KM)'},Lendutan:{unit:'titik',label:'Jumlah Titik',integer:true},Jembatan:{unit:'jembatan',label:'Jumlah Jembatan',integer:true},Lereng:{unit:'lokasi',label:'Jumlah Lokasi',integer:true},Drainase:{unit:'km',label:'Panjang Segmen (KM)'},'Lalu Lintas':{unit:'lokasi',label:'Lokasi (STA/Titik)',integer:true},RNI:{unit:'km',label:'Panjang (KM)'}
};
export function positiveVolume(value:string|undefined,integer=false){const text=value?.trim()??'';if(!/^\d+(?:[.,]\d+)?$/.test(text))return undefined;const n=Number(text.replace(',','.'));return Number.isFinite(n)&&n>0&&(!integer||Number.isSafeInteger(n))?n:undefined;}
export function scopedVolumeErrors(evidence:Pick<ScopedEvidence,'identity'|'volume'|'unit'|'bridgeLength'>):string[]{
 const rule=scopedVolumeRules[evidence.identity.survey];if(!rule||evidence.unit.trim().toLowerCase()!==rule.unit||positiveVolume(evidence.volume,rule.integer)===undefined)return ['Volume dan satuan penerimaan tidak sesuai jenis survei.'];
 if(evidence.identity.survey==='Jembatan'&&positiveVolume(evidence.bridgeLength)===undefined)return ['Total panjang jembatan diterima (m) wajib dicatat.'];return [];
}
export function scopedReceiptFieldErrors(evidence:ScopedEvidence,values:Record<string,string>):string[]{
 const errors=scopedVolumeErrors(evidence);if(errors.length)return errors;
 const survey=evidence.identity.survey,rule=scopedVolumeRules[survey],template=BA_TEMPLATES.find(t=>t.id==='penerimaan')!;
 const fields=fieldsFor(template,survey as BaSurveyScope),main=fields.filter(f=>f.section==='Rincian data'&&f.target?.kind==='cell'&&f.label===rule.label&&!!f.tableRow);
 const used=main.filter(f=>values[f.id]?.trim());const expected=positiveVolume(evidence.volume,rule.integer)!;
 let total=0,bridgeTotal=0;const roads=new Set<string>(),traffic=new Set<string>();
 for(const f of used){const row=fields.filter(x=>x.target?.table===f.target?.table&&x.target?.row===f.target?.row&&x.target?.kind==='cell');const get=(label:string)=>values[row.find(x=>x.label===label)?.id??'']?.trim()??'';
  if(survey==='Lalu Lintas'){const road=get('Nama Ruas'),date=get('Tanggal Survei'),location=values[f.id].trim();const key=JSON.stringify([road,date,location]);if(traffic.has(key)||!evidence.records.some(r=>r.road===road&&r.date===date))errors.push('Lokasi/tanggal lalu lintas harus unik dan sesuai rekaman bukti.');traffic.add(key);total++;}
  else {const amount=positiveVolume(values[f.id],rule.integer);if(amount===undefined)errors.push(`Volume pada baris ${f.tableRow} tidak valid.`);else total+=amount;
   if(survey==='Jembatan'){const length=positiveVolume(get('Total Panjang (m)'));if(length===undefined)errors.push('Panjang jembatan per baris wajib positif.');else bridgeTotal+=length;}
   else {const road=get('Nama Ruas');if(!evidence.records.some(r=>r.road===road))errors.push('Ruas BA harus berasal dari bukti penerimaan.');roads.add(road);}
  }
 }
 const equal=(a:number,b:number)=>Math.abs(a-b)<=1e-8*Math.max(1,a,b);
 if(!equal(total,expected))errors.push(`Total rincian BA harus sama dengan volume tercatat (${evidence.volume} ${rule.unit}).`);
 if(survey==='Jembatan'&&!equal(bridgeTotal,positiveVolume(evidence.bridgeLength)!))errors.push('Total panjang jembatan BA tidak sama dengan bukti.');
 if(survey!=='Jembatan'&&survey!=='Lalu Lintas'&&[...new Set(evidence.records.map(r=>r.road))].some(r=>!roads.has(r)))errors.push('Semua ruas dalam bukti harus tercakup dalam rincian BA.');
 const decision=fields.find(f=>f.label==='Keputusan penerimaan');if(!decision||!['DITERIMA','DITERIMA DENGAN CATATAN'].includes(values[decision.id]??''))errors.push('BA berdasarkan data diterima harus mencatat keputusan diterima atau diterima dengan catatan.');
 return errors;
}
