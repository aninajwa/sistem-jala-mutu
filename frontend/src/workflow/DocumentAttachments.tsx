import { ApiError } from '../auth/client';
import { ensureServerPackage, serverAttachments, serverAttachmentsOn } from './repository/serverAttachments';
import {useAttachmentLockReason,useCanAppendAcceptedBa} from './attachmentLock';
import {documentCategoriesForKey} from './repository/documentCategory';
import {AttachmentPreview} from './AttachmentPreview';
import {itemEvidenceGroup} from './repository/itemEvidence';
import {EVIDENCE_LINK_CHANGED} from './repository/evidenceLinks';
import {FileUploadButton} from './FileUploadButton';
import {attachmentPlace} from './repository/serverAttachments';
import {Download, Settings2, Paperclip, Trash2} from 'lucide-react';
import './documents/attachmentClean.css';
import {useEffect,useState} from 'react';
import {attachmentRepository,ATTACHMENT_CHANGED,downloadLocalFile} from './repository/attachmentRepository';
import {attachmentAvailability} from './repository/attachmentAvailability';
import {readLocal,writeLocal} from './repository/localPersistence';
import {evidenceCategories,readEvidenceLinks,saveEvidenceLinkEdits} from './repository/evidenceLinks';
export const documentAttachmentId=(scope:string)=>'documents-'+scope.replace(/[^a-zA-Z0-9_-]/g,'-');
type Target={id:string;label:string};
type Props={fixedCategory?:string;uploadCategories?:string[];namedCategoriesOnly?:boolean;allowNewUploads?:boolean;compactPeriodic?:boolean;title?:string;scope:string;categories:string[];editable:boolean;onChanged?:()=>void;linkTargets?:Target[];legacyFileKeys?:string[];legacyEvidenceIds?:string[];showLoadStatus?:boolean};
export function DocumentAttachments({fixedCategory,uploadCategories,namedCategoriesOnly=false,allowNewUploads=true,title='Dokumen & Lampiran',compactPeriodic=false,scope,categories,editable:mayEdit,onChanged,linkTargets=[],legacyFileKeys=[],legacyEvidenceIds=[],showLoadStatus=false}:Props){
 const lock=useAttachmentLockReason(scope);
 const editable=mayEdit&&!lock;
 const appendBa=useCanAppendAcceptedBa(scope);
 const canAppend=editable||(mayEdit&&!!lock&&appendBa);
 const stage0Mode=scope.endsWith(':stage0');
 const prefix=`${scope}:documents:`,packageId=scope.split('::')[0].split(':')[0];
 const [revision,refresh]=useState(0),[category,setCategory]=useState(categories[0]??'Dokumen pendukung');
 const [reuseOpen,setReuseOpen]=useState(false),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[available,setAvailable]=useState<Record<string,boolean>>({});
 const [listStatus,setListStatus]=useState('');
 useEffect(()=>{
  if(!showLoadStatus||!serverAttachmentsOn())return;
  let live=true;
  setListStatus('Memuat lampiran…');
  void ensureServerPackage(packageId,true).then(()=>{if(live)setListStatus('');})
   .catch(error=>{if(live)setListStatus(error instanceof ApiError&&error.status===403?
    'Akses lampiran ditolak.':'Lampiran gagal dimuat. Muat ulang halaman untuk mencoba kembali.');});
  return ()=>{live=false;};
 },[packageId,showLoadStatus]);
 const links=readEvidenceLinks(scope),metadata=attachmentRepository.metadata(),rowFiles=itemEvidenceGroup(scope);
 const fileKeys=[...new Set([...Object.keys(metadata).filter(key=>(key.startsWith(prefix)&&!key.startsWith(`${prefix}item:`))||legacyFileKeys.includes(key)||legacyEvidenceIds.some(id=>key===`${packageId}:${id}`||key.startsWith(`${packageId}:${id}:additional:`))),...Object.keys(links)])].filter(key=>!links[key]?.detached && (links[key]?.fileKey??key).startsWith(packageId+':'));
 const files=fileKeys.map(key=>({key,fileKey:links[key]?.fileKey??key,meta:metadata[links[key]?.fileKey??key]})).filter(item=>!!item.meta);
 const signature=files.map(item=>`${item.key}:${item.fileKey}:${item.meta?.digest}`).join('|');
 useEffect(()=>{const update=()=>refresh(old=>old+1);window.addEventListener(ATTACHMENT_CHANGED,update);window.addEventListener(EVIDENCE_LINK_CHANGED,update);return()=>{window.removeEventListener(ATTACHMENT_CHANGED,update);window.removeEventListener(EVIDENCE_LINK_CHANGED,update);};},[]);
 useEffect(()=>{let live=true;void attachmentAvailability(files,attachmentPlace()==='server',attachmentRepository.get).then(items=>{if(live)setAvailable(items);}).catch(()=>setNotice('Sebagian berkas belum dapat dibaca di perangkat ini.'));return()=>{live=false;};},[scope,signature,revision]);
 async function download(fileKey:string){try{const file=await attachmentRepository.get(fileKey);if(file)downloadLocalFile(file);else setNotice('Berkas tidak ditemukan.');}catch{setNotice('Berkas belum dapat diunduh. Coba lagi.');}}
 const legacyReferences=Object.entries(readLocal<Record<string,{reference?:string;fileName?:string}>>('jala-mutu-evidence-v1',{})).filter(([key,value])=>legacyEvidenceIds.some(id=>key===`${packageId}:${id}`)&&(value.reference||value.fileName));
 const effectiveCategory=fixedCategory??(categories.includes(category)?category:categories[0]??'Dokumen pendukung');
 const writeCategories=fixedCategory?[fixedCategory]:uploadCategories??(namedCategoriesOnly?categories:[...categories,'Dokumen pendukung']);
 const uploadCategory=fixedCategory??(uploadCategories===undefined?effectiveCategory:writeCategories.includes(effectiveCategory)?effectiveCategory:writeCategories[0]??'Dokumen pendukung');
 function changed(){refresh(old=>old+1);onChanged?.();}
 function save(key:string,patch:Partial<import('./repository/evidenceLinks').EvidenceLink>,action:string){
  return saveEvidenceLinkEdits(scope,[{key,patch,action}]);
 }
 async function update(key:string,patch:Partial<import('./repository/evidenceLinks').EvidenceLink>,action:string,success?:string){
  if(!editable||busy)return;
  setBusy(true);
  try{await save(key,patch,action);changed();if(success)setNotice(success);}
  catch(error){setNotice(error instanceof Error?error.message:'Perubahan lampiran belum terkonfirmasi.');}
  finally{setBusy(false);}
 }
 async function upload(selected:File[]){
  if(!canAppend||!allowNewUploads||busy)return;
  setBusy(true);
  try{
   for(const file of selected){
    const key=prefix+crypto.randomUUID();
    await attachmentRepository.put(key,file);
    await save(key,{category:uploadCategory,categories:[uploadCategory],status:'Tersedia'},'Tambahkan berkas');
   }
   changed();setNotice(attachmentPlace()==='server'?'Berkas tersimpan.':'Berkas tersimpan di perangkat ini.');
  }catch(error){setNotice(error instanceof Error?error.message:'Sebagian berkas belum terkonfirmasi. Periksa daftar sebelum mencoba kembali.');}
  finally{setBusy(false);}
 }
 async function reuse(fileKey:string){
  if(!editable||!allowNewUploads||!fileKey||busy||!fileKey.startsWith(packageId+':'))return;
  const existing=files.find(item=>item.fileKey===fileKey);
  if(existing&&fixedCategory&&!assignments(existing.key).includes(fixedCategory)){
   await update(existing.key,{categories:[...assignments(existing.key),fixedCategory]},'Tautkan kategori');return;
  }
  if(existing){setNotice('Berkas ini sudah ditautkan. Tambahkan kategori pada keterkaitan yang ada.');return;}
  setBusy(true);
  try{
   const file=await attachmentRepository.get(fileKey);
   if(!file){setNotice('Referensi ini tidak memiliki berkas yang dapat dibaca.');return;}
   await save(prefix+crypto.randomUUID(),{fileKey,category:uploadCategory,categories:[uploadCategory],status:'Tersedia'},'Tautkan berkas tersimpan');
   changed();
  }catch(error){setNotice(error instanceof Error?error.message:'Berkas belum dapat ditautkan.');}
  finally{setBusy(false);}
 }
 async function replaceDraftFile(key:string,selected:File[]){
  if(!editable||busy||selected.length!==1)return;
  const file=selected[0];
  if(!window.confirm(`Ganti lampiran ini dengan ${file.name}? File lama tetap tersimpan di ${attachmentPlace()}.`))return;
  setBusy(true);
  try{
   if(serverAttachmentsOn()){
    if(!await serverAttachments.canReplaceOwnFile(scope,key)){
     throw new Error('Berkas bukan unggahan akun ini, atau digunakan di tempat lain. Unggah lampiran baru dan telaah tautannya.');
    }
    await attachmentRepository.put(key,file);
    await ensureServerPackage(packageId,true);
    changed();setNotice('Berkas pengganti aktif. Berkas lama tetap tersedia di riwayat server.');return;
   }
   const nextKey=prefix+crypto.randomUUID();
   const prior=readEvidenceLinks(scope)[key];
   const selectedCategories=assignments(key);
   await attachmentRepository.put(nextKey,file);
   await saveEvidenceLinkEdits(scope,[
    {key:nextKey,patch:{category:selectedCategories[0]??effectiveCategory,
     categories:selectedCategories.length?selectedCategories:[effectiveCategory],items:prior?.items??[],status:'Tersedia'},
     action:'Ganti berkas: tautkan pengganti'},
    {key,patch:{detached:true},action:'Ganti berkas: lepaskan tautan lama'},
   ]);
   changed();setNotice('Berkas pengganti terpasang. File lama tetap tersimpan.');
  }catch(error){setNotice(error instanceof Error?error.message:'Penggantian belum terkonfirmasi. Periksa lampiran sebelum mencoba kembali.');}
  finally{setBusy(false);}
 }
 function removeDraftLink(key:string,name:string){
  if(!editable||busy||!window.confirm(`Lepaskan ${name} dari daftar lampiran? File asli tetap tersimpan di ${attachmentPlace()}.`))return;
  void update(key,{detached:true},'Lepaskan lampiran salah unggah dari draf','Lampiran dilepas dari BA. File asli tetap tersimpan.');
 }
 function assignments(key:string){return documentCategoriesForKey(key,evidenceCategories(links[key]),packageId,legacyEvidenceIds,categories,!!links[key]);}
 return <section className="wf-panel documents-area" id={documentAttachmentId(fixedCategory?`${scope}:${fixedCategory}`:scope)}>
  <div className="wf-panel-head"><h3>{title}</h3><span>{new Set([...files.filter(item=>available[item.key]&&(!fixedCategory||assignments(item.key).includes(fixedCategory))).map(item=>item.fileKey),...(!fixedCategory?rowFiles.map(item=>item.key):[])]).size} berkas</span></div>
  <div className="wf-body">
   {!fixedCategory&&(!editable||uploadCategories!==undefined&&uploadCategories.length<categories.length)&&categories.length>1&&<label className="document-category-label">Lihat jenis dokumen<select aria-label="Kategori lampiran baca saja" value={effectiveCategory} onChange={event=>setCategory(event.target.value)}>{categories.map(item=><option key={item}>{item}</option>)}</select></label>}
   {!fixedCategory&&!stage0Mode&&!!categories.length&&<details className="document-needs"><summary>Kebutuhan dokumen ({categories.length})</summary><ul className="document-requirements">{categories.map(item=>{const matched=files.filter(file=>assignments(file.key).includes(item)&&available[file.key]);return <li key={item}>{item}<small> · {listStatus?'Belum dapat dipastikan':!matched.length?'Belum tersedia':matched.every(file=>links[file.key]?.status==='Perlu perbaikan')?'Perlu perbaikan':`Tersedia di ${attachmentPlace()}`}</small></li>;})}</ul></details>}
   {canAppend&&allowNewUploads&&writeCategories.length>0&&<div className="document-upload-flow">{!fixedCategory&&<label className="document-category-label">Unggah untuk<select value={uploadCategory} onChange={event=>{setCategory(event.target.value);setReuseOpen(false);}}>{[...new Set(writeCategories)].map(item=><option key={item}>{item}</option>)}</select></label>}<div className="document-upload-actions"><FileUploadButton disabled={busy} label={stage0Mode?"Pilih dan simpan file":"Unggah berkas"} onFiles={selected=>void upload(selected)}/>{editable&&<button type="button" className="wf-button" disabled={busy} aria-expanded={reuseOpen} onClick={()=>setReuseOpen(value=>!value)}>Gunakan berkas tersimpan</button>}</div>{reuseOpen&&<label className="document-category-label">Berkas yang sudah ada<select aria-label="Pilih berkas tersimpan untuk kategori ini" value="" disabled={busy} onChange={event=>{void reuse(event.target.value);setReuseOpen(false);}}><option value="">Pilih berkas paket ini</option>{Object.entries(metadata).filter(([key])=>key.startsWith(packageId+':')).map(([key,file])=><option value={key} key={key}>{file.name}</option>)}</select></label>}{stage0Mode?<p className="stage0-local-note">File hanya tersimpan di browser ini, belum dikirim ke server.</p>:<p className="wf-note">{attachmentPlace()==='server'?'Berkas tersimpan di server.':compactPeriodic?'Berkas tersimpan di perangkat ini.':'Tersimpan di perangkat ini, belum tersinkron ke server.'}</p>}</div>}
   {!fixedCategory&&legacyEvidenceIds.length>0&&<details className="document-references"><summary>Nomor dan referensi dokumen</summary>{!compactPeriodic&&<p className="wf-note">Referensi saja · file belum tersimpan sampai berkas dapat dibaca di perangkat.</p>}{legacyEvidenceIds.map((id,index)=>{const key=`${packageId}:${id}`,records=readLocal<Record<string,{reference?:string;fileName?:string;updatedAt?:string}>>('jala-mutu-evidence-v1',{});return <label className="wf-field" key={id}>Referensi {categories[index]??'Dokumen pendukung'}<input disabled={!editable} value={records[key]?.reference??''} onChange={event=>{if(!editable)return;try{writeLocal('jala-mutu-evidence-v1',{...readLocal('jala-mutu-evidence-v1',{}),[key]:{...records[key],reference:event.target.value,updatedAt:new Date().toISOString()}});changed();}catch{setNotice('Referensi belum tersimpan.');}}}/></label>;})}</details>}
   {!fixedCategory&&legacyReferences.length>0&&<details><summary>Referensi yang telah dicatat ({legacyReferences.length})</summary>{legacyReferences.map(([key,value])=><p key={key}>{value.reference||value.fileName}<small>Referensi tercatat; keberadaan berkas diperiksa terpisah.</small></p>)}</details>}
   {!listStatus&&files.filter(item=>assignments(item.key).includes(effectiveCategory)).length===0&&<p className="wf-note">Belum ada dokumen untuk kategori ini.</p>}
   {files.filter(item=>assignments(item.key).includes(effectiveCategory)).map(({key,meta})=>{const link=links[key],assigned=assignments(key),items=link?.items??[];return <article className="document-file" key={key}>
    <div className="wf-row"><div className="document-file-info"><Paperclip size={16} aria-hidden="true"/><div><strong>{meta.name}</strong><small>{(meta.size / 1024 / 1024).toLocaleString('id-ID',{maximumFractionDigits:2})} MB{!available[key]?' · Berkas tidak ditemukan':''}{link?.status==='Perlu perbaikan'?' · Perlu perbaikan':''}</small></div></div><div className="wf-toolbar document-file-actions"><button type="button" className="wf-button" disabled={!available[key]} onClick={()=>void download(links[key]?.fileKey??key)}><Download size={14} aria-hidden="true"/> Unduh</button><AttachmentPreview fileKey={links[key]?.fileKey??key} disabled={!available[key]}/>{editable&&<>
<FileUploadButton
 disabled={busy}
 label="Ganti"
 inputLabel={`Ganti lampiran ${meta.name}`}
 onFiles={selected=>void replaceDraftFile(key,selected)}
/>
<button
 type="button"
 className="wf-button document-unlink"
 title="Lepaskan lampiran; file asli tetap tersimpan"
 aria-label={`Lepaskan ${meta.name} dari lampiran`}
 disabled={busy}
 onClick={()=>removeDraftLink(key,meta.name)}
>
 <Trash2 size={16} aria-hidden="true"/>
</button>
</>}</div></div>
    <details className="document-advanced"><summary><Settings2 size={13} aria-hidden="true"/> Detail dan pengaturan lampiran</summary><p className="wf-note">Pengaturan kaitan dan status disimpan sebagai jejak audit; tidak perlu diubah untuk sekadar mengunduh.</p>{editable&&<label className="document-category-label">Status pemeriksaan berkas<select aria-label={`Status ${meta.name}`} value={link?.status??'Tersedia'} onChange={event=>update(key,{status:event.target.value},'Ubah status berkas')}><option>Tersedia</option><option>Perlu perbaikan</option></select></label>}<p className="wf-note">{assigned.length} kategori · {items.length} butir pemeriksaan</p>
     <ul>{assigned.map(item=><li key={item}>{item}{editable&&<button type="button" className="wf-button" aria-label={`Lepaskan kategori ${item} dari ${meta.name}`} onClick={()=>update(key,{categories:assigned.filter(value=>value!==item)},'Lepaskan kategori')}>Lepaskan</button>}</li>)}{items.map(id=><li key={id}>{linkTargets.find(target=>target.id===id)?.label??(compactPeriodic?'Butir pemeriksaan lama':id)}{editable&&<button type="button" className="wf-button" aria-label={`Lepaskan butir ${id} dari ${meta.name}`} onClick={()=>update(key,{items:items.filter(value=>value!==id)},'Lepaskan butir')}>Lepaskan</button>}</li>)}</ul>
     {editable&&<label>Tambah keterkaitan<select aria-label={`Tambah keterkaitan ${meta.name}`} value="" onChange={event=>{const value=event.target.value;if(value.startsWith('category:'))update(key,{categories:[...assigned,value.slice(9)]},'Tautkan kategori');if(value.startsWith('item:'))update(key,{items:[...new Set([...items,value.slice(5)])]},'Tautkan butir');}}><option value="">Pilih kategori atau butir</option><optgroup label="Kategori">{categories.filter(item=>!assigned.includes(item)).map(item=><option value={'category:'+item} key={item}>{item}</option>)}</optgroup>{linkTargets.length>0&&<optgroup label="Butir pemeriksaan">{linkTargets.filter(target=>!items.includes(target.id)).map(target=><option key={target.id} value={'item:'+target.id}>{target.label}</option>)}</optgroup>}</select></label>}
    </details>
    {(link?.history?.length??0)>0&&<details className="document-advanced"><summary>Riwayat perubahan ({link!.history!.length})</summary><ol>{link!.history!.map((entry,index)=><li key={index}>{entry.action} · <time dateTime={entry.at}>{new Date(entry.at).toLocaleString('id-ID')}</time><small>{entry.after.categories.join(', ')} · {entry.after.items.length} butir · {entry.after.status}</small></li>)}</ol></details>}
   </article>;})}
   {!fixedCategory&&!!rowFiles.length&&<details className="document-advanced"><summary>Lampiran per butir ({rowFiles.length})</summary>{rowFiles.map(file=><div key={file.key} className="wf-row"><span>{file.name}</span><AttachmentPreview fileKey={file.key}/><button type="button" className="wf-button" onClick={()=>void download(file.key)}>Unduh</button></div>)}<small>Kelola lampiran pada butir pemeriksaan terkait.</small></details>}
   {listStatus&&<p role="status">{listStatus}</p>}
   {mayEdit&&lock&&<p className="wf-note">{lock}</p>}
   {notice&&<p role="status">{notice}</p>}
  </div>
 </section>;
}
