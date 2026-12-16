import {useEffect,useId,useRef,useState} from 'react';
import {attachmentRepository,downloadLocalFile,type LocalFile} from './repository/attachmentRepository';
import {previewKind} from './repository/linkedChecklistEvidence';
import './attachmentPreview.css';
export function AttachmentPreview(props:{fileKey:string;label?:string;disabled?:boolean}){return <PreviewDialog key={props.fileKey} {...props}/>;}
function PreviewDialog({fileKey,label='Lihat',disabled=false}:{fileKey:string;label?:string;disabled?:boolean}){
 const dialog=useRef<HTMLDialogElement>(null),sequence=useRef(0),urlRef=useRef('');
 const titleId=useId();
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[record,setRecord]=useState<LocalFile|null>(null),[url,setUrl]=useState('');
 function release(){if(urlRef.current)URL.revokeObjectURL(urlRef.current);urlRef.current='';}
 function reset(){sequence.current++;release();setUrl('');setRecord(null);setBusy(false);setError('');}
 useEffect(()=>()=>{sequence.current++;release();},[fileKey]);
 async function open(){
  if(disabled||busy||!dialog.current)return;
  reset();const request=++sequence.current;dialog.current.showModal();setBusy(true);
  try{
   const file=await attachmentRepository.get(fileKey);
   if(request!==sequence.current)return;
   if(!file)throw new Error('Berkas tidak ditemukan atau tidak dapat diakses.');
   setRecord(file);
   if(previewKind(file.file.type)){const next=URL.createObjectURL(file.file);urlRef.current=next;setUrl(next);}
  }catch{if(request===sequence.current)setError('Berkas belum dapat dibuka. Periksa akses atau coba lagi.');}
  finally{if(request===sequence.current)setBusy(false);}
 }
 const kind=record?previewKind(record.file.type):null;
 return <><button type="button" className="wf-button" disabled={disabled||busy} onClick={()=>void open()}>{label}</button><dialog ref={dialog} className="jala-attachment-preview" aria-labelledby={titleId} onClose={reset}>
 <div className="jala-attachment-preview-header"><strong id={titleId}>{record?.name??'Lihat lampiran'}</strong><button type="button" className="wf-button" onClick={()=>dialog.current?.close()}>Tutup</button></div>
 {busy&&<p role="status">Memuat berkas…</p>}{error&&<p role="alert">{error}</p>}
 {record&&<><div className="jala-attachment-preview-body">{url&&kind==='image'?<img src={url} alt={record.name}/>:url&&kind==='pdf'?<iframe src={url} title={record.name} sandbox=""/>:<p>Pratinjau tidak tersedia untuk format ini.</p>}</div><div className="jala-attachment-preview-header"><span>Jika pratinjau tidak tampil, unduh berkas.</span><button type="button" className="wf-button" onClick={()=>downloadLocalFile(record)}>Unduh</button></div></>}
 </dialog></>;
}
