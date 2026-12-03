import type {TrailRecord} from './accessPolicy';
import type {AccountDraft} from './accountDrafts';
import type {OperationalWorkflowState} from '../workflow/model';
/** Local workflow journal; dates and actors are as recorded, not server attestations. */
export function workflowTrail(packages:Record<string,OperationalWorkflowState>):TrailRecord[]{
 const rows=new Map<string,TrailRecord>();
 for(const p of Object.values(packages)) for(const e of p.events){
  const id=`workflow:${p.project.id}:${e.id}`;
  rows.set(id,{id,waktu:e.date,pengguna:e.actor,aktivitas:e.action,objek:`${p.project.packageName} · ${e.object}`,hasil:'Tercatat',oldValue:e.oldValue,newValue:e.newValue});
 }
 return [...rows.values()];
}
export function proposalSnapshot(d:AccountDraft|undefined):string|undefined{
 if(!d)return undefined;
 return JSON.stringify({username:d.username,organization:d.organization,personnelRef:d.personnelRef,assignments:d.assignments});
}


export type TrailDisplayField = { label: string; value: string };
const trailLabels: Record<string,string> = {username:'Username',organization:'Organisasi',personnelRef:'Personel terkait',assignments:'Penugasan',role:'Peran',scopeType:'Cakupan',scopeRef:'Referensi penugasan'};
/** Presentation only. Keep the original audit snapshot unchanged for export. */
export function trailDisplayFields(raw: string | undefined, resolve?: (key:string, value:string, parent:Record<string,unknown>)=>string): TrailDisplayField[] {
 if (raw == null || raw === '') return [{label:'',value:'Tidak tercatat'}];
 let parsed:unknown;
 try { parsed=JSON.parse(raw); } catch { return [{label:'',value:raw}]; }
 const rows:TrailDisplayField[]=[];
 function visit(value:unknown,label:string,key:string,parent:Record<string,unknown>,depth:number){
  if(depth>20){rows.push({label,value:'Detail bertingkat'});return;}
  if(Array.isArray(value)){
   if(!value.length) rows.push({label,value:'Tidak ada'});
   value.forEach((item,i)=>visit(item,`${label} ${i+1}`.trim(),key,parent,depth+1));
  } else if(value!==null && typeof value==='object'){
   const obj=value as Record<string,unknown>;
   if(!Object.keys(obj).length) rows.push({label,value:'Tidak ada'});
   for(const [k,v] of Object.entries(obj)){
    if(/password|credential|secret|token|hash|email/i.test(k)) continue;
    visit(v,[label,trailLabels[k]??k].filter(Boolean).join(' · '),k,obj,depth+1);
   }
  } else {
   const text=value==null?'Tidak tersedia':typeof value==='boolean'?(value?'Ya':'Tidak'):String(value);
   rows.push({label,value:resolve?resolve(key,text,parent):text});
  }
 }
 visit(parsed,'','',{},0);
 return rows.length?rows:[{label:'',value:'Tidak ada detail yang dapat ditampilkan'}];
}
