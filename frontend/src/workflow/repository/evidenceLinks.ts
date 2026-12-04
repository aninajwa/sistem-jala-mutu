import {readLocal,writeLocal} from './localPersistence';
import {serverAttachments,serverAttachmentsOn} from './serverAttachments';
export const EVIDENCE_LINK_CHANGED='jala-evidence-link-changed';
export type EvidenceLink={category:string;categories?:string[];items?:string[];status:string;fileKey?:string;detached?:boolean;history?:EvidenceLinkChange[]};
export type EvidenceLinkChange={at:string;action:string;before:{categories:string[];items:string[];status:string};after:{categories:string[];items:string[];status:string}};
export const evidenceCategories=(link?:EvidenceLink)=>[...new Set(link?.categories??(link?.category?[link.category]:[]))];
export const evidenceLinksKey=(scope:string)=>`${scope}:documents:links`;
/** Logged in: from the server (per package); demo mode: this browser. */
export const readEvidenceLinks=(scope:string):Record<string,EvidenceLink>=>serverAttachmentsOn()?serverAttachments.links(scope):readLocal<Record<string,EvidenceLink>>(evidenceLinksKey(scope),{});
/** Explicit user edits only. Legacy category is retained; no file or other scope is removed. */
export function updateEvidenceLink(scope:string,key:string,patch:Partial<EvidenceLink>,action:string){
 const links=readEvidenceLinks(scope),old=links[key]??{category:'Dokumen pendukung',status:'Tersedia'};
 const next={...old,...patch};
 if(patch.categories){next.categories=[...new Set(patch.categories)];next.category=next.categories[0]??old.category;}
 const snapshot=(value:EvidenceLink)=>({categories:evidenceCategories(value),items:value.items??[],status:value.status});
 next.history=[...(old.history??[]),{at:new Date().toISOString(),action,before:snapshot(old),after:snapshot(next)}];
 const all={...links,[key]:next};
 // shortcut: a failed server save shows no error; the package is read again and the screen shows the server.
 if(serverAttachmentsOn())void serverAttachments.writeLinks(scope,all).catch(()=>undefined);else writeLocal(evidenceLinksKey(scope),all);
 if(typeof window!=='undefined')window.dispatchEvent(new CustomEvent(EVIDENCE_LINK_CHANGED,{detail:{scope,key}}));
 return next;
}
