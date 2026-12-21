import {useEffect,useState} from 'react';
import {ApiError} from '../auth/client';
import {downloadHistoricalAttachment,loadAttachmentHistory,type HistoricalAttachment} from './repository/serverAttachmentHistory';
import {downloadLocalFile} from './repository/attachmentRepository';

const role:Record<string,string>={penyedia_jasa:'Penyedia Jasa',pic_balai:'PIC Balai',direktorat:'Direktorat',admin:'Admin'};
const name=(roles?:string[])=>roles?.map(value=>role[value]??value).join(', ')||'Tidak tercatat';
const timestamp=(iso:string)=>{
 const d=new Date(iso);
 return iso&&!Number.isNaN(d.getTime())?d.toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})+' WIB':'Tidak tercatat';
};
export function AttachmentHistory({packageId}:{packageId:string}){
 const [rows,setRows]=useState<HistoricalAttachment[]>();
 const [open,setOpen]=useState(false);
 const [loading,setLoading]=useState(false);
 const [message,setMessage]=useState('');
 const [downloadMessage,setDownloadMessage]=useState('');
 const [revision,reload]=useState(0);
 useEffect(()=>{
  if(!open)return;
  const controller=new AbortController();setLoading(true);setRows(undefined);setMessage('');
  void loadAttachmentHistory(packageId,controller.signal)
   .then(data=>{if(!controller.signal.aborted)setRows(data);})
   .catch(error=>{
    if(controller.signal.aborted)return;
    setMessage(error instanceof ApiError&&error.status===403?'Akses terhadap riwayat berkas ditolak.':
     error instanceof ApiError&&error.status===503&&error.message==='Riwayat lampiran belum diaktifkan'?
      'Layanan riwayat berkas belum diaktifkan.':`Riwayat gagal dimuat. ${error instanceof Error?error.message:''}`);
   }).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return ()=>controller.abort();
 },[open,packageId,revision]);
 async function download(item:HistoricalAttachment){
  setDownloadMessage('');
  try{
   const file=await downloadHistoricalAttachment(packageId,item);
   downloadLocalFile({file,name:file.name,savedAt:item.diunggah_pada});
  }catch(error){setDownloadMessage(error instanceof Error?error.message:'Unduhan gagal.');}
 }
 return <details className="wf-panel" onToggle={e=>setOpen(e.currentTarget.open)}><summary>Riwayat lampiran paket</summary>
  {open&&<div className="wf-body"><p>Berkas aktif ada pada daftar lampiran tahap terkait. Riwayat menampilkan berkas yang diganti atau dihapus.</p>
   {loading&&<p role="status">Memuat riwayat…</p>}{message&&<p role="alert">{message}</p>}
   <button type="button" className="wf-button" disabled={loading} onClick={()=>reload(n=>n+1)}>Muat ulang riwayat</button>
   {rows?.length===0&&<p>Belum ada riwayat berkas.</p>}
   {rows?.map(item=><article key={item.lampiran_id} className="wf-row"><div>
    <strong>{item.nama_file} · {item.alasan==='DIGANTI'?'Diganti':'Dihapus'}</strong>
    <p>{item.ukuran.toLocaleString('id-ID')} byte · Unggah {timestamp(item.diunggah_pada)} ({name(item.diunggah_oleh_peran)})</p>
    <p>Penggantian atau penghapusan {timestamp(item.dihapus_pada)} ({name(item.dihapus_oleh_peran)})</p>
    {item.pengganti&&<p>Pengganti {item.pengganti.nama_file} · {timestamp(item.pengganti.diunggah_pada)}</p>}
    <details><summary>Checksum berkas</summary><p style={{overflowWrap:'anywhere'}}>SHA-256 {item.sha256}</p>
     {item.pengganti&&<p style={{overflowWrap:'anywhere'}}>SHA-256 pengganti {item.pengganti.sha256}</p>}</details>
   </div><button type="button" className="wf-button" onClick={()=>void download(item)}>Unduh versi lama</button></article>)}
   {downloadMessage&&<p role="alert">{downloadMessage}</p>}
  </div>}
 </details>;
}
