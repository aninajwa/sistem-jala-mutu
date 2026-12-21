import {useAttachmentLockReason} from './attachmentLock';
import {AttachmentPreview} from './AttachmentPreview';
import {useEffect,useState} from 'react';
import {FileUploadButton} from './FileUploadButton';
import {attachmentRepository,ATTACHMENT_CHANGED,downloadLocalFile} from './repository/attachmentRepository';
import {EVIDENCE_LINK_CHANGED} from './repository/evidenceLinks';
import {itemEvidenceFiles,pendingItemEvidenceFiles,linkExistingItemEvidence,unlinkItemEvidence,saveItemEvidence,type ItemEvidenceTarget} from './repository/itemEvidence';
import {attachmentPlace} from './repository/serverAttachments';
import './inlineItemEvidence.css';
export function InlineItemEvidence({scope,target,editable:mayEdit,uploadAllowed=true,onChanged}:{scope:string;target:ItemEvidenceTarget;editable:boolean;uploadAllowed?:boolean;onChanged?:()=>void}){
 const lock=useAttachmentLockReason(scope);
 const editable=mayEdit&&!lock;
 const [,refresh]=useState(0),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[failed,setFailed]=useState(false);
 const files=itemEvidenceFiles(scope,target.id),pending=editable?pendingItemEvidenceFiles(scope,target.id):[];
 useEffect(()=>{const update=()=>refresh(v=>v+1);window.addEventListener(ATTACHMENT_CHANGED,update);window.addEventListener(EVIDENCE_LINK_CHANGED,update);return()=>{window.removeEventListener(ATTACHMENT_CHANGED,update);window.removeEventListener(EVIDENCE_LINK_CHANGED,update);};},[]);
 async function upload(selected:File[]){if(!editable||!uploadAllowed||busy)return;setBusy(true);setNotice('');setFailed(false);try{for(const file of selected){await saveItemEvidence(scope,target,file);onChanged?.();}setNotice(attachmentPlace()==='server'?'Lampiran tersimpan.':'Lampiran tersimpan di perangkat ini.');}catch(error){setFailed(true);setNotice(error instanceof Error?error.message:'Lampiran belum tersimpan.');}finally{setBusy(false);refresh(v=>v+1);}}
 async function change(key:string,unlink:boolean){if(!editable||busy)return;if(unlink&&!window.confirm('Lepaskan lampiran dari butir ini? Berkas asli tetap tersimpan.'))return;setBusy(true);setNotice('');setFailed(false);try{if(unlink)await unlinkItemEvidence(scope,target,key);else await linkExistingItemEvidence(scope,target,key);onChanged?.();setNotice(unlink?'Lampiran dilepas.':'Lampiran ditautkan.');}catch{setNotice('Perubahan lampiran belum tersimpan. Coba lagi.');}finally{setBusy(false);refresh(v=>v+1);}}
 async function download(key:string){try{const file=await attachmentRepository.get(key);if(!file)throw new Error();downloadLocalFile(file);}catch{setNotice('Berkas belum dapat dibuka.');}}
 if(!uploadAllowed&&!files.length&&!pending.length)return null;
 return <div className="inline-item-evidence" aria-label={`Lampiran ${target.label}`}>
 {files.map(file=><span className="inline-evidence-entry" key={file.key}><button type="button" className="inline-evidence-file" onClick={()=>void download(file.key)} title={file.name}>{file.name}</button><AttachmentPreview fileKey={file.key}/>{editable&&<button type="button" className="wf-button" disabled={busy} aria-label={`Lepaskan ${file.name}`} onClick={()=>void change(file.key,true)}>Lepaskan</button>}</span>)}{pending.map(file=><span className="inline-evidence-entry" key={file.key}><small>{file.name} · Belum tertaut</small><button type="button" className="wf-button" disabled={busy} onClick={()=>void change(file.key,false)}>Tautkan kembali</button></span>)}
 {editable&&uploadAllowed?<FileUploadButton accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" label="Tambah lampiran" inputLabel={`Pilih lampiran ${target.label}`} disabled={busy} onFiles={selected=>void upload(selected)}/>:!files.length?<small>Belum ada lampiran</small>:null}
 {mayEdit&&lock&&files.length>0&&<small>{lock}</small>}
 {notice&&<small role={failed?"alert":"status"}>{failed?"Lampiran belum lengkap: ":""}{notice}</small>}
 </div>;
}
