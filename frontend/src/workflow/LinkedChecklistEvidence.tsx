import {useEffect,useState} from 'react';
import {ATTACHMENT_CHANGED,attachmentRepository} from './repository/attachmentRepository';
import {EVIDENCE_LINK_CHANGED,readEvidenceLinks} from './repository/evidenceLinks';
import {linkedChecklistEvidence} from './repository/linkedChecklistEvidence';
import {AttachmentPreview} from './AttachmentPreview';
export function LinkedChecklistEvidence({scope,itemId}:{scope:string;itemId:string}){
 const [,refresh]=useState(0);
 useEffect(()=>{const update=()=>refresh(x=>x+1);window.addEventListener(ATTACHMENT_CHANGED,update);window.addEventListener(EVIDENCE_LINK_CHANGED,update);return()=>{window.removeEventListener(ATTACHMENT_CHANGED,update);window.removeEventListener(EVIDENCE_LINK_CHANGED,update);};},[]);
 const files=linkedChecklistEvidence(scope,itemId,readEvidenceLinks(scope),attachmentRepository.metadata());
 if(!files.length)return null;
 return <div className="jala-linked-checklist-evidence"><small>Dokumen terkait</small>{files.map(file=><span className="inline-evidence-entry" key={file.key}><span>{file.name}</span><AttachmentPreview fileKey={file.key}/></span>)}</div>;
}
