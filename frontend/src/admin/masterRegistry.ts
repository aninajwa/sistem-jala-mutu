import {MASTER_ADDITIONAL_PARAMETERS} from './masterAdditionalParameters';
import {productionLimitReferences} from '../workflow/kakProductionLimits';
import {KAK_2026_SURVEY_SOURCES} from './masterSurveySources';
import {builtinMasterId,resolveMasterReference} from './masterReference';
import type {SurveyType} from '../workflow/model';
import {buildMasterReferences, displayMasterCode, type MasterCategory, type MasterReference} from './masterReference';

export const MASTER_REGISTRY_KEY='jala-master-registry-v1';
export type MasterEntry={id:string;category:MasterCategory;name:string;fields:Record<string,string>;createdAt:string;status?:'Aktif'|'Nonaktif'};
export type MasterRow=MasterReference&{fields:Record<string,string>;recordState:'Referensi bawaan'|'Referensi lokal'|'Referensi lama'|'Referensi server';};
export type FieldSpec={key:string;label:string;kind:'text'|'number'|'textarea'|'survey';required?:boolean;hint?:string};
export const fieldSpecs:Record<MasterCategory,FieldSpec[]>={
 'Balai & wilayah':[
  {key:'name',label:'Nama Balai',kind:'text',required:true},
  {key:'kodeResmi',label:'Kode Balai',kind:'text'},
  {key:'provinsi',label:'Provinsi',kind:'text'},
  {key:'wilayahKerja',label:'Wilayah Kerja',kind:'textarea'},
 ],
 'Jenis survei':[
  {key:'name',label:'Nama jenis survei',kind:'text',required:true},
  {key:'kodeResmi',label:'Kode referensi (jika tersedia)',kind:'text'},
  {key:'metode',label:'Metode atau deskripsi survei',kind:'textarea'},
  {key:'satuanVolume',label:'Satuan Volume Kegiatan',kind:'text'},
  {key:'sistemTujuan',label:'Sistem Tujuan',kind:'text'},
 ],
 'Parameter mutu':[
  {key:'name',label:'Nama parameter uji',kind:'text',required:true},
  {key:'surveyId',label:'Jenis survei terkait',kind:'survey',required:true},
  {key:'kodeParameter',label:'Kode parameter',kind:'text',required:true},
  {key:'satuan',label:'Satuan parameter',kind:'text'},
  {key:'keterangan',label:'Keterangan',kind:'textarea'},
 ],
 'Alat survei':[
  {key:'name',label:'Nama alat survei',kind:'text',required:true},
  {key:'surveyId',label:'Jenis survei terkait',kind:'survey',required:true},
  {key:'merekTipe',label:'Merek / tipe',kind:'text'},
  {key:'nomorSeri',label:'Nomor seri',kind:'text',required:true},
  {key:'penyedia',label:'Pengelola Alat',kind:'text'},
  {key:'kelas',label:'Kelas Alat',kind:'text'},
  {key:'tahunPerolehan',label:'Tahun perolehan',kind:'number'},
  {key:'kondisi',label:'Kondisi Fisik',kind:'text'},
  {key:'kepemilikan',label:'Keterangan kepemilikan',kind:'text'},
 ],
 'Personel':[
  {key:'name',label:'Nama personel',kind:'text',required:true},
  {key:'penyedia',label:'Organisasi',kind:'text'},
  {key:'pendidikan',label:'Pendidikan',kind:'text'},
  {key:'pengalamanTahun',label:'Pengalaman (tahun)',kind:'number'},
  {key:'kualifikasiCatatan',label:'Catatan Kualifikasi',kind:'textarea'},
 ],
};
const lower=(s:string)=>s.trim().toLocaleLowerCase('id-ID');
export function registryRows(balais:readonly string[],surveys:readonly string[],docs:readonly {id:string;nama:string;kategori:string;status:string}[],entries:readonly MasterEntry[]):MasterRow[]{
 const old=buildMasterReferences(balais,surveys,docs);
 const rows:MasterRow[]=old.map(r=>({...r,fields:{},recordState:r.origin==='Bawaan'?'Referensi bawaan':'Referensi lama'}));
 for(const e of entries){
  if(!fieldSpecs[e.category]||!e.name?.trim()||!e.id)continue;
  const duplicate=rows.some(r=>r.id===e.id||(r.category===e.category&&['Balai & wilayah','Jenis survei'].includes(e.category)&&lower(r.name)===lower(e.name)));
  if(duplicate)continue;
  rows.push({id:e.id,code:displayMasterCode(e.category,rows.filter(r=>r.category===e.category).length),name:e.name.trim(),category:e.category,origin:'Ditambahkan',status:e.status==='Nonaktif'?'Nonaktif':'Aktif',fields:{...e.fields},recordState:'Referensi lokal'});
 }
 return rows;
}
export function validateMasterEntry(category:MasterCategory,form:Record<string,string>,rows:readonly MasterRow[],editingId?:string):string[]{
 const failures:string[]=[];
 const existing=rows.find(r=>r.id===editingId);
 const others=rows.filter(r=>r.id!==editingId);
 for(const field of fieldSpecs[category]){
  if(field.required&&!String(form[field.key]??'').trim())failures.push(`${field.label} wajib diisi.`);
 }
 const name=String(form.name??'').trim();
 if(name.length>160)failures.push('Nama terlalu panjang (maksimum 160 karakter).');
 if(['Balai & wilayah','Jenis survei'].includes(category)&&others.some(r=>r.category===category&&lower(r.name)===lower(name)))failures.push('Nama referensi sudah tersedia pada kategori ini.');
 if(['Alat survei','Parameter mutu'].includes(category)){
  const survey=resolveMasterReference(rows,form.surveyId,'Jenis survei');
  const unchanged=!!existing&&existing.fields.surveyId===form.surveyId;
  if((!survey||survey.status!=='Aktif')&&!unchanged)failures.push('Pilih jenis survei yang tersedia pada Data Master.');
 }
 if(category==='Alat survei'){
  const serial=lower(form.nomorSeri??'');
  if(serial&&others.some(r=>r.category===category&&lower(r.fields.nomorSeri??'')===serial))failures.push('Nomor seri alat sudah tercatat.');
 }
 const surveyIdentity=(id:string)=>resolveMasterReference(rows,id,'Jenis survei')?.id??id;
 if(category==='Parameter mutu'&&others.some(r=>r.category===category&&surveyIdentity(r.fields.surveyId)===surveyIdentity(form.surveyId)&&lower(r.fields.kodeParameter??'')===lower(form.kodeParameter??'')&&!!form.kodeParameter?.trim())) failures.push('Kode parameter sudah tercatat untuk jenis survei tersebut.');
 // Source-backed parameter codes cannot be registered as a second new local parameter.
 // A legacy collision is retained, so editing its administrative fields remains possible.
 if(category==='Parameter mutu'&&!existing&&masterSourceParameterRows(rows).some(r=>surveyIdentity(r.fields.surveyId)===surveyIdentity(form.surveyId)&&lower(r.fields.kodeParameter??'')===lower(form.kodeParameter??'')))failures.push('Kode parameter sudah tersedia sebagai acuan KAK 2026.');
 const year=String(form.tahunPerolehan??'').trim();
 if(year&&(!/^\d{4}$/.test(year)||Number(year)<1900||Number(year)>new Date().getFullYear()+1))failures.push('Tahun perolehan tidak valid.');
 const exp=String(form.pengalamanTahun??'').trim();
 if(exp&&(!/^\d+(?:\.\d{1,2})?$/.test(exp)||Number(exp)>80))failures.push('Pengalaman harus 0–80 tahun.');
 for(const [key,value] of Object.entries(form))if(String(value).length>2000)failures.push(`Isian ${key} terlalu panjang.`);
 return [...new Set(failures)];
}
export function filterRegistry(rows:readonly MasterRow[],category:MasterCategory,query:string){
 const q=lower(query);
 return rows.filter(r=>r.category===category&&(!q||[r.code,r.name,...Object.values(r.fields)].some(s=>lower(String(s)).includes(q))));
}
export function masterRegistryCsv(rows:readonly MasterRow[],surveyNames:ReadonlyMap<string,string>,server=false){
 const escape=(s:string)=>'"'+String(s).replace(/^[\s\uFEFF]*[=+@-]/u,v=>"'"+v).replace(/"/g,'""')+'"';
 const fields=[...new Set(rows.flatMap(r=>Object.keys(r.fields)))].sort();
 const header=['Kode Referensi','Nama','Kategori','Asal','Status referensi',...fields];
 return [header.map(escape).join(','),...rows.map(r=>[r.code,r.name,r.category,server&&r.category==='Jenis survei'?'Data server':r.recordState==='Referensi bawaan'?'Bawaan sistem':r.recordState==='Referensi lokal'?'Ditambahkan':r.recordState==='Referensi server'?'Data server':'Data sebelumnya',server&&['Alat survei','Personel'].includes(r.category)?(r.fields.statusMaster||'Belum tersedia'):r.status,...fields.map(f=>f==='surveyId'?surveyNames.get(r.fields[f]??'')??r.fields[f]??'':r.fields[f]??'')].map(escape).join(','))].join('\r\n')+'\r\n';
}
export function parseRegistry(raw:string|null):MasterEntry[]{
 try{
  if(!raw)return [];
  const data:unknown=JSON.parse(raw);
  if(!Array.isArray(data))return [];
  return data.filter((v):v is MasterEntry=>!!v&&typeof v==='object'&&typeof v.id==='string'&&typeof v.name==='string'&&typeof v.category==='string'&&fieldSpecs[v.category as MasterCategory]&&v.fields&&typeof v.fields==='object'&&!Array.isArray(v.fields)).slice(0,5000).map(v=>({...v,fields:Object.fromEntries(Object.entries(v.fields).filter(([,s])=>typeof s==='string'))}));
 }catch{return []}
}

/** Rincian tidak menduplikasi tabel: hanya atribut yang disimpan, dikelompokkan menurut entitas ERD. */
export type MasterDetailSection={title:string;attributes:{label:string;value:string}[]};
const detailGroups:Record<MasterCategory,{title:string;keys:string[]}[]>={
 'Balai & wilayah':[{title:'Identitas dan wilayah',keys:['kodeResmi','provinsi','wilayahKerja']}],
 'Jenis survei':[{title:'Metode dan referensi kegiatan',keys:['kodeResmi','metode','satuanVolume','sistemTujuan']}],
 'Parameter mutu':[{title:'Parameter dan keterkaitan survei',keys:['surveyId','kodeParameter','satuan','keterangan']}],
 'Alat survei':[
  {title:'Spesifikasi alat',keys:['surveyId','merekTipe','nomorSeri','kelas','tahunPerolehan']},
  {title:'Pengelolaan dan kondisi',keys:['penyedia','kondisi','kepemilikan']},
 ],
 'Personel':[{title:'Organisasi dan kualifikasi',keys:['penyedia','pendidikan','pengalamanTahun','kualifikasiCatatan']}],
};
export function masterDetailSections(row:MasterRow,surveyNames:ReadonlyMap<string,string>):MasterDetailSection[]{
 const specs=new Map(fieldSpecs[row.category].map(field=>[field.key,field.label]));
 const sections=detailGroups[row.category].map(group=>({title:group.title,attributes:group.keys.map(key=>({
  label:specs.get(key)??key,
  value:key==='surveyId'?(surveyNames.get(row.fields[key]??'')??(row.fields[key]?`Referensi belum dikenali (${row.fields[key]})`:'Belum tercatat')):(row.fields[key]?.trim()||'Belum tercatat'),
 }))}));
 const source=row.category==='Jenis survei'&&row.recordState==='Referensi bawaan'&&row.id===builtinMasterId('Jenis survei',row.name)&&Object.hasOwn(KAK_2026_SURVEY_SOURCES,row.name)?KAK_2026_SURVEY_SOURCES[row.name as SurveyType]:undefined;
 if(source){sections.push({title:'Acuan KAK 2026',attributes:[{label:'Bagian',value:source.section},{label:'Metode',value:source.methods},{label:'Ketentuan teknis',value:source.parameters},...(source.system?[{label:'Sistem / referensi',value:source.system}]:[]),...(source.note?[{label:'Catatan',value:source.note}]:[])]});}
 if(source){const attributes=productionLimitReferences(row.name);if(attributes.length)sections.push({title:"Ambang uji produksi KAK 2026",attributes});}
 if(row.category==='Jenis survei'&&!source)sections.push({title:'Penggunaan operasional',attributes:[{label:'Status',value:'Referensi administratif; tidak membuka workflow teknis baru.'}]});
 return sections;
}

/** Keep inactive identities available for historical lookup, but never for new selections. */
export function activeMasterRows(rows:readonly MasterRow[]):MasterRow[]{return rows.filter(r=>r.status==='Aktif');}
/** Only locally managed records can change status; no delete or rewrite of references. */
export function changeLocalMasterStatus(entries:readonly MasterEntry[],id:string,status:'Aktif'|'Nonaktif'):MasterEntry[]{
 if(!entries.some(e=>e.id===id))throw new Error('Referensi lokal tidak ditemukan.');
 return entries.map(e=>e.id===id?{...e,status}:e);
}

/** Identity and relationship fields are immutable until historical snapshots are verified. */
export function masterFieldLockedOnEdit(category:MasterCategory,key:string):boolean {
 return key==='name'||key==='surveyId'||key==='nomorSeri'||key==='kodeParameter'||key==='kodeResmi';
}
export function updateLocalMasterEntry(entries:readonly MasterEntry[],id:string,form:Record<string,string>,rows:readonly MasterRow[]):MasterEntry[]{
 const entry=entries.find(e=>e.id===id);
 if(!entry||!rows.some(r=>r.id===id&&r.recordState==='Referensi lokal'))throw new Error('Referensi lokal tidak ditemukan.');
 const clean:Record<string,string>={...entry.fields,name:entry.name};
 for(const spec of fieldSpecs[entry.category]){
  if(masterFieldLockedOnEdit(entry.category,spec.key)){
   if(spec.key in form&&form[spec.key].trim()!==(clean[spec.key]??''))throw new Error('Identitas dan relasi referensi tidak dapat diubah.');
  }else if(spec.key in form)clean[spec.key]=form[spec.key].trim();
 }
 const failures=validateMasterEntry(entry.category,clean,rows,id);
 if(failures.length)throw new Error(failures.join(' '));
 const {name,...fields}=clean;
 return entries.map(e=>e.id===id?{...e,fields}:e);
}

/** Snapshot actual stored attributes using the existing local administrative journal. */
export function masterChangeSnapshot(entry:MasterEntry|undefined):string|undefined{
 if(!entry)return undefined;
 const specs=fieldSpecs[entry.category];
 return JSON.stringify({ID:entry.id,Nama:entry.name,Kategori:entry.category,Status:entry.status??'Aktif',Atribut:Object.fromEntries(specs.filter(f=>f.key!=='name'&&entry.fields[f.key]!==undefined).map(f=>[f.label,entry.fields[f.key]]))});
}

/** ERD 01b: a parameter has its own identity; threshold references are read-only.
 * These source-backed rows are a projection, not local registrations or backend IDs.
 * Keep them out of the operational resource registry to avoid changing assignments. */
export function masterSourceParameterRows(rows:readonly MasterRow[]):MasterRow[]{
 const definitions=[
  {survey:'IRI',code:'A',name:'Koefisien A',unit:'',indices:[0]},
  {survey:'IRI',code:'B',name:'Koefisien B',unit:'m/km',indices:[1]},
  {survey:'IRI',code:'R2',name:'R²',unit:'',indices:[2]},
  {survey:'IRI',code:'CV',name:'CV pengulangan',unit:'%',indices:[3]},
  {survey:'PCI',code:'AI-SELISIH-5',name:'Segmen selisih ≤5 poin (AI)',unit:'%',indices:[0]},
  {survey:'PCI',code:'AI-SELISIH-15',name:'Segmen selisih ≥15 poin (AI)',unit:'%',indices:[1]},
  {survey:'PCI',code:'AI-F1',name:'F1 model AI',unit:'',indices:[2,3]},
 ];
 const productionRows:MasterRow[]=definitions.flatMap(d=>{
  const survey=rows.find(r=>r.category==='Jenis survei'&&r.recordState==='Referensi bawaan'&&r.id===builtinMasterId('Jenis survei',d.survey)&&r.name===d.survey);
  if(!survey)return [];
  const id=`KAK2026-PARAM-${d.survey}-${d.code}`;
  // Never hide or impersonate an existing local/imported identity.
  if(rows.some(r=>r.id===id))return [];
  const limits=productionLimitReferences(d.survey);
  return [{id,code:id,name:d.name,category:'Parameter mutu' as const,origin:'Bawaan' as const,status:survey.status,recordState:'Referensi bawaan' as const,fields:{surveyId:survey.id,kodeParameter:d.code,satuan:d.unit,keterangan:d.indices.map(i=>`${limits[i].label}: ${limits[i].value}`).join('\n')}}];
 });
 const additionalRows:MasterRow[]=MASTER_ADDITIONAL_PARAMETERS.flatMap(d=>{
  const survey=rows.find(r=>r.category==='Jenis survei'&&r.recordState==='Referensi bawaan'&&r.id===builtinMasterId('Jenis survei',d.survey)&&r.name===d.survey);
  if(!survey)return [];
  const id=`KAK2026-PARAM-${d.survey}-${d.code}`;
  if(rows.some(r=>r.id===id))return [];
  return [{id,code:id,name:d.name,category:'Parameter mutu',origin:'Bawaan',status:survey.status,recordState:'Referensi bawaan',fields:{surveyId:survey.id,kodeParameter:d.code,satuan:d.unit,keterangan:`${d.note} — KAK 2026, paragraf ${d.paragraphs.map(p=>p+1).join(', ')}`}}];
 });
 return [...productionRows,...additionalRows];
}
