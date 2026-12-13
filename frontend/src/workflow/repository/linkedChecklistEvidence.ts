import type {EvidenceLink} from './evidenceLinks';
import type {AttachmentMetadata} from './attachmentRepository';
/** Only explicit, active links in the current form and package are visible at a question. */
export function linkedChecklistEvidence(scope:string,itemId:string,links:Record<string,EvidenceLink>,metadata:Record<string,AttachmentMetadata>){
 const packageId=scope.split(':')[0];
 if(!packageId||!itemId)return [];
 const result=new Map<string,{key:string;name:string}>();
 for(const [key,link] of Object.entries(links)){
  const fileKey=link.fileKey??key;
  if(link.detached||!link.items?.includes(itemId)||!key.startsWith(`${scope}:documents:`)||!fileKey.startsWith(`${packageId}:`)||!metadata[fileKey])continue;
  result.set(fileKey,{key:fileKey,name:metadata[fileKey].name});
 }
 return [...result.values()];
}
export function previewKind(mime:string):'pdf'|'image'|null{
 return mime==='application/pdf'?'pdf':mime==='image/jpeg'||mime==='image/png'?'image':null;
}
