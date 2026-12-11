import {attachmentRepository} from './attachmentRepository';
import {readEvidenceLinks,updateEvidenceLink,EVIDENCE_LINK_CHANGED,type EvidenceLink} from './evidenceLinks';
import {ensureServerPackage,serverAttachments,serverAttachmentsOn} from './serverAttachments';
export type ItemEvidenceTarget={id:string;label:string;category:string};
export const itemEvidenceScope=(scope:string,itemId:string)=>`${scope}:item:${itemId}`;
export const itemEvidencePrefix=(scope:string,itemId:string)=>`${scope}:documents:item:${itemId}:`;
/** One row has one link scope. Never change another row's links; no automatic checklist approval. */
export function itemEvidenceFiles(scope:string,itemId:string){
 const links=readEvidenceLinks(itemEvidenceScope(scope,itemId)),metadata=attachmentRepository.metadata();
 return Object.entries(links).filter(([key,link])=>!link.detached&&link.items?.includes(itemId)&&key.startsWith(itemEvidencePrefix(scope,itemId))&&!!metadata[key]).map(([key])=>({key,name:metadata[key].name}));
}
export function pendingItemEvidenceFiles(scope:string,itemId:string){
 const links=readEvidenceLinks(itemEvidenceScope(scope,itemId)),prefix=itemEvidencePrefix(scope,itemId);
 return Object.entries(attachmentRepository.metadata()).filter(([key])=>key.startsWith(prefix)&&!links[key]).map(([key,meta])=>({key,name:meta.name}));
}
export function itemEvidenceGroup(scope:string){
 const prefix=`${scope}:documents:item:`;
 const ids=[...new Set(Object.keys(attachmentRepository.metadata()).filter(key=>key.startsWith(prefix)).map(key=>key.slice(prefix.length).replace(/:[0-9a-f-]{36}$/i,'')))];
 return ids.flatMap(id=>itemEvidenceFiles(scope,id));
}
async function writeConfirmed(scope:string,key:string,link:EvidenceLink){
 if(serverAttachmentsOn())await serverAttachments.writeLinks(scope,{...readEvidenceLinks(scope),[key]:link},false);
 else updateEvidenceLink(scope,key,link,'Perbarui lampiran butir');
 if(typeof window!=='undefined')window.dispatchEvent(new CustomEvent(EVIDENCE_LINK_CHANGED,{detail:{scope,key}}));
}
export async function linkExistingItemEvidence(scope:string,target:ItemEvidenceTarget,key:string){
 if(!key.startsWith(itemEvidencePrefix(scope,target.id))||!attachmentRepository.metadata()[key])throw new Error('Berkas tidak sesuai dengan butir ini.');
 const itemScope=itemEvidenceScope(scope,target.id);
 const link:EvidenceLink={category:target.category,categories:[target.category],items:[target.id],status:'Tersedia'};
 await writeConfirmed(itemScope,key,link);
}
export async function unlinkItemEvidence(scope:string,target:ItemEvidenceTarget,key:string){
 const itemScope=itemEvidenceScope(scope,target.id),link=readEvidenceLinks(itemScope)[key];
 if(!link||!link.items?.includes(target.id)||!key.startsWith(itemEvidencePrefix(scope,target.id)))throw new Error('Lampiran tidak ditemukan.');
 await writeConfirmed(itemScope,key,{...link,detached:true});
}
export async function saveItemEvidence(scope:string,target:ItemEvidenceTarget,file:File){
 if(!file.size||file.size>10*1024*1024||!['application/pdf','image/jpeg','image/png'].includes(file.type))throw new Error('Pilih PDF, JPG atau PNG dengan ukuran maksimal 10 MB.');
 const key=itemEvidencePrefix(scope,target.id)+crypto.randomUUID();
 if(serverAttachmentsOn())await ensureServerPackage(scope.split(':')[0]);
 await attachmentRepository.put(key,file);
 try{await linkExistingItemEvidence(scope,target,key);}catch{
  // Do not show a successful link for an unconfirmed write. File itself is retained in document storage.
  throw new Error('Berkas tersimpan, tetapi belum terhubung ke butir ini. Gunakan tombol Tautkan kembali.');
 }
 return key;
}

/** Includes pending and detached identities for auditing; callers decide whether a link is active. */
export function itemEvidenceLinkFor(scope:string,key:string):EvidenceLink|undefined{
 const prefix=`${scope}:documents:item:`;if(!key.startsWith(prefix))return undefined;
 const suffix=key.slice(prefix.length);const match=/^(.+):[0-9a-f-]{36}$/i.exec(suffix);
 return match?readEvidenceLinks(itemEvidenceScope(scope,match[1]))[key]:undefined;
}
