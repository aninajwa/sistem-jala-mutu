import { apiBlob,apiRequest } from '../../auth/client';
import type {ApiRequest} from '../../pages/serverPreparation';

type Replacement={lampiran_id:number;nama_file:string;sha256:string;diunggah_pada:string};
export type HistoricalAttachment={
 lampiran_id:number;kunci:string;nama_file:string;mime:string;ukuran:number;sha256:string;
 alasan:'DIGANTI'|'DIHAPUS';pengganti:Replacement|null;
 diunggah_pada:string;dihapus_pada:string;diunggah_oleh_peran:string[];dihapus_oleh_peran:string[];
};
const endpoint=(id:string)=>{
 if(!/^[1-9]\d{0,9}$/.test(id))throw new Error('Paket tidak valid.');
 return `/paket/${id}/lampiran/riwayat`;
};
export async function loadAttachmentHistory(id:string,signal?:AbortSignal,request:ApiRequest=apiRequest){
 const {data}=await request<{data:HistoricalAttachment[]}>(endpoint(id),{signal});
 if(!Array.isArray(data)||data.some(row=>!Number.isSafeInteger(row?.lampiran_id)||row.lampiran_id<1||
  typeof row.kunci!=='string'||!row.kunci.startsWith(id+':')||typeof row.nama_file!=='string'||
  !Number.isSafeInteger(row.ukuran)||!['DIGANTI','DIHAPUS'].includes(row.alasan)||!Array.isArray(row.diunggah_oleh_peran))) {
  throw new Error('Daftar riwayat berkas tidak sesuai kontrak.');
 }
 return data;
}
export async function downloadHistoricalAttachment(id:string,item:HistoricalAttachment,fetchBlob=apiBlob){
 if(!Number.isSafeInteger(item.lampiran_id)||item.lampiran_id<1||!item.kunci.startsWith(id+':'))
  throw new Error('Berkas tidak termasuk paket ini.');
 const blob=await fetchBlob(`${endpoint(id)}/${item.lampiran_id}/berkas`);
 if(blob.size!==item.ukuran)throw new Error('Ukuran berkas berbeda dari riwayat.');
 return new File([blob],item.nama_file,{type:item.mime});
}
