import {readLocal,writeLocal} from './localPersistence';
import {ensureServerPackage,serverAttachments,serverAttachmentsOn} from './serverAttachments';
export const EVIDENCE_LINK_CHANGED='jala-evidence-link-changed';
export type EvidenceLink={category:string;categories?:string[];items?:string[];status:string;fileKey?:string;detached?:boolean;history?:EvidenceLinkChange[]};
export type EvidenceLinkChange={at:string;action:string;before:{categories:string[];items:string[];status:string};after:{categories:string[];items:string[];status:string}};
export const evidenceCategories=(link?:EvidenceLink)=>[...new Set(link?.categories??(link?.category?[link.category]:[]))];
export const evidenceLinksKey=(scope:string)=>`${scope}:documents:links`;
/** Logged in: from the server (per package); demo mode: this browser. */
export const readEvidenceLinks=(scope:string):Record<string,EvidenceLink>=>serverAttachmentsOn()?serverAttachments.links(scope):readLocal<Record<string,EvidenceLink>>(evidenceLinksKey(scope),{});
/** Explicit user edits only. Legacy category is retained; no file or other scope is removed. */
function updatedLink(previous:EvidenceLink|undefined,patch:Partial<EvidenceLink>,action:string){
 const old=previous??{category:'Dokumen pendukung',status:'Tersedia'};
 const next={...old,...patch};
 if(patch.categories){next.categories=[...new Set(patch.categories)];next.category=next.categories[0]??old.category;}
 const snapshot=(value:EvidenceLink)=>({categories:evidenceCategories(value),items:value.items??[],status:value.status});
 next.history=[...(old.history??[]),{at:new Date().toISOString(),action,before:snapshot(old),after:snapshot(next)}];
 return next;
}

export function updateEvidenceLink(scope:string,key:string,patch:Partial<EvidenceLink>,action:string){
 const links=readEvidenceLinks(scope),next=updatedLink(links[key],patch,action);
 const all={...links,[key]:next};
 // shortcut: a failed server save shows no error; the package is read again and the screen shows the server.
 if(serverAttachmentsOn())void serverAttachments.writeLinks(scope,all).catch(()=>undefined);else writeLocal(evidenceLinksKey(scope),all);
 if(typeof window!=='undefined')window.dispatchEvent(new CustomEvent(EVIDENCE_LINK_CHANGED,{detail:{scope,key}}));
 return next;
}


const pendingScopes=new Set<string>();

/** Apply multiple link edits in one server write. Bytes are kept even if linking fails. */
export async function saveEvidenceLinkEdits(scope:string, edits:Array<{key:string;patch:Partial<EvidenceLink>;action:string}>) {
 if(pendingScopes.has(scope))throw new Error('Perubahan lampiran sebelumnya masih diperiksa.');
 pendingScopes.add(scope);
 try{
  const backed=serverAttachmentsOn();
  const packageId=scope.split(':')[0];
  const versioned=backed && await serverAttachments.versioningAvailable(packageId);
  if(backed)await ensureServerPackage(packageId);
  const links={...readEvidenceLinks(scope)};
  for(const {key,patch,action} of edits)links[key]=updatedLink(links[key],patch,action);
  if(backed)await serverAttachments.writeLinks(scope,links,false,versioned);
  else writeLocal(evidenceLinksKey(scope),links);
  if(typeof window!=='undefined')window.dispatchEvent(new CustomEvent(EVIDENCE_LINK_CHANGED,{detail:{scope,key:edits[0]?.key??''}}));
 }finally{pendingScopes.delete(scope);}
}
