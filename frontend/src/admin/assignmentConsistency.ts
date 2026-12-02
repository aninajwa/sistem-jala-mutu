import type {AccountDraftInput} from './accountDrafts';
const norm=(s:string)=>s.trim().toLocaleLowerCase('id-ID');
/** Name comparison is a provisional frontend check, not an INSTANSI foreign key. */
export function validateAssignmentConsistency(input:AccountDraftInput, refs:{packages:readonly {id:string;contractor:string;balai:string}[];balais:readonly {id:string;name:string}[];personnel:readonly {id:string;organization?:string}[]}):string|null {
 const org=norm(input.organization);
 const person=refs.personnel.find(p=>p.id===input.personnelRef);
 if(person?.organization?.trim() && norm(person.organization)!==org) return 'Organisasi personel tidak sesuai dengan instansi usulan.';
 for(const a of input.assignments){
  if(a.scopeType==='balai'){
   const b=refs.balais.find(b=>b.id===a.scopeRef);
   if(b && norm(b.name)!==org) return 'Instansi tidak sesuai dengan Balai penugasan.';
  }
  if(a.scopeType==='paket'){
   const p=refs.packages.find(p=>p.id===a.scopeRef);
   const expected=a.role==='Penyedia Jasa / Ketua Tim'?p?.contractor:a.role==='PIC Balai / Pengguna Jasa'?p?.balai:undefined;
   if(expected?.trim()&&norm(expected)!==org) return 'Instansi tidak sesuai dengan organisasi pada paket penugasan.';
  }
 }
 return null;
}

import {masterReferenceLookup,type MasterReference} from './masterReference';
/** Alias support for local proposals only. Never used by the active-account authorization guard. */
export function proposalBalaiLookup(rows:readonly MasterReference[]){return masterReferenceLookup(rows,'Balai & wilayah');}
export function proposalBalaiAliasError(input:AccountDraftInput,lookup:ReadonlyMap<string,MasterReference>):string|null{
 const seen=new Set<string>();
 for(const a of input.assignments){
  if(a.scopeType!=='balai')continue;
  const row=lookup.get(a.scopeRef);
  if(!row||row.status!=='Aktif')return 'Balai penugasan tidak lagi tersedia atau referensinya tidak pasti.';
  const key=`${a.role}|${row.id}`;
  if(seen.has(key))return 'Penugasan Balai yang sama tidak boleh ditambahkan dua kali.';
  seen.add(key);
 }
 return null;
}
