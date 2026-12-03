export type MasterCategory='Balai & wilayah'|'Jenis survei'|'Alat survei'|'Personel'|'Parameter mutu';
export type MasterReference={id:string;code:string;name:string;category:MasterCategory;origin:'Bawaan'|'Ditambahkan';status:'Aktif'|'Nonaktif'};
export const MASTER_CATEGORIES:MasterCategory[]=['Balai & wilayah','Jenis survei','Alat survei','Personel','Parameter mutu'];
const prefix:Record<MasterCategory,string>={'Balai & wilayah':'BAL','Jenis survei':'SRV','Alat survei':'ALT','Personel':'PRS','Parameter mutu':'PAR'};
/** Local display IDs, not official codes assigned by DJBM. */
export const displayMasterCode=(category:MasterCategory,index:number)=>`REF-${prefix[category]}-${String(index+1).padStart(3,'0')}`;
/** Freeze the baseline identities, independent of list position. These are local IDs, not official codes.
 * Keeping the historical IDs as primary keys avoids rewriting stored references or audit snapshots.
 */
const baselineNames = {
 'Balai & wilayah':['Balai Sumatera Utara','Balai Jawa Barat','Balai Kalimantan Timur','Balai Sulawesi Selatan','Balai Nusa Tenggara'],
 'Jenis survei':['IRI','PCI','Lendutan','Jembatan','Lereng','Drainase','Lalu Lintas','RNI'],
} as const;
type BuiltinCategory=keyof typeof baselineNames;
export function builtinMasterId(category:BuiltinCategory,name:string):string {
 const index=(baselineNames[category] as readonly string[]).indexOf(name);
 return index>=0?`BUILTIN-${category}-${index}`:`BUILTIN-NAME-${category}-${encodeURIComponent(name)}`;
}
export function buildMasterReferences(balais:readonly string[],surveys:readonly string[],docs:readonly {id:string;nama:string;kategori:string;status:string}[]):MasterReference[]{
 const all:MasterReference[]=[];
 const add=(name:string,category:BuiltinCategory,index:number)=>{
  const id=builtinMasterId(category,name);
  if(!all.some(r=>r.id===id))all.push({id,code:displayMasterCode(category,index),name,category,origin:'Bawaan',status:'Aktif'});
 };
 balais.forEach((n,i)=>add(n,'Balai & wilayah',i));surveys.forEach((n,i)=>add(n,'Jenis survei',i));
 for(const d of docs){if(!MASTER_CATEGORIES.includes(d.kategori as MasterCategory)||d.status!=='Aktif'||!d.nama.trim())continue;
  const category=d.kategori as MasterCategory;
  if(all.some(v=>v.id===d.id||(v.category===category&&['Balai & wilayah','Jenis survei'].includes(category)&&v.name.trim().toLocaleLowerCase('id-ID')===d.nama.trim().toLocaleLowerCase('id-ID'))))continue;
  all.push({id:d.id,code:d.id,name:d.nama,category,origin:'Ditambahkan',status:'Aktif'});
 }
 return all;
}
export function filterMasterReferences(rows:readonly MasterReference[],category:MasterCategory,query:string){
 const needle=query.trim().toLocaleLowerCase('id-ID');
 return rows.filter(r=>r.category===category&&(!needle||[r.code,r.name,r.id].some(v=>v.toLocaleLowerCase('id-ID').includes(needle))));
}
export function masterReferenceCounts(rows:readonly MasterReference[]){return {balai:rows.filter(r=>r.category==='Balai & wilayah').length,survey:rows.filter(r=>r.category==='Jenis survei').length,tools:rows.filter(r=>r.category==='Alat survei').length,people:rows.filter(r=>r.category==='Personel').length,parameters:rows.filter(r=>r.category==='Parameter mutu').length,total:rows.length,added:rows.filter(r=>r.origin==='Ditambahkan').length};}
export function masterCsv(rows:readonly MasterReference[]){const esc=(value:string)=>'"'+value.replace(/^[\s\uFEFF]*[=+@-]/u,match=>"'"+match).replace(/"/g,'""')+'"';return ['Kode,Nama,Kategori,Asal,Status',...rows.map(r=>[r.code,r.name,r.category,r.origin,r.status].map(esc).join(','))].join('\r\n')+'\r\n';}

/** Handover EA01 internal aliases, not official codes and not account authorization.
 * Historical IDs remain primary. Aliases are resolved without rewriting stored data. */
export const MASTER_INTERNAL_ALIASES:Readonly<Record<string,string>>={
 'SRV-IRI':'BUILTIN-Jenis survei-0','SRV-PCI':'BUILTIN-Jenis survei-1','SRV-LENDUTAN':'BUILTIN-Jenis survei-2','SRV-JEMBATAN':'BUILTIN-Jenis survei-3','SRV-LERENG':'BUILTIN-Jenis survei-4','SRV-DRAINASE':'BUILTIN-Jenis survei-5','SRV-LALU-LINTAS':'BUILTIN-Jenis survei-6','SRV-RNI':'BUILTIN-Jenis survei-7',
 'BAL-SUMUT':'BUILTIN-Balai & wilayah-0','BAL-JABAR':'BUILTIN-Balai & wilayah-1','BAL-KALTIM':'BUILTIN-Balai & wilayah-2','BAL-SULSEL':'BUILTIN-Balai & wilayah-3','BAL-NUSRA':'BUILTIN-Balai & wilayah-4',
};
export function resolveMasterReference<T extends MasterReference>(rows:readonly T[],id:string,category:MasterCategory):T|undefined{
 const exact=rows.filter(r=>r.id===id);
 const alias=Object.hasOwn(MASTER_INTERNAL_ALIASES,id)?MASTER_INTERNAL_ALIASES[id]:undefined;
 const candidates=rows.filter(r=>r.id===alias&&r.origin==='Bawaan');
 if(exact.length>1||candidates.length>1||(alias!==undefined&&(exact.length>0||candidates.length!==1)))return undefined;
 const match=exact[0]??candidates[0];
 return match?.category===category?match:undefined;
}
export function masterReferenceLookup<T extends MasterReference>(rows:readonly T[],category:MasterCategory):Map<string,T>{
 const result=new Map<string,T>();
 for(const id of [...new Set([...rows.filter(r=>r.category===category).map(r=>r.id),...Object.keys(MASTER_INTERNAL_ALIASES)])]){
  const row=resolveMasterReference(rows,id,category);if(row)result.set(id,row);
 }
 return result;
}
