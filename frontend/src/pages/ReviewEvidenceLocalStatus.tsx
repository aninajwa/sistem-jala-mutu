import {useEffect,useState} from 'react';
import {attachmentRepository} from '../workflow/repository/attachmentRepository';
import {serverAttachmentsOn} from '../workflow/repository/serverAttachments';
import {checkLocalReviewEvidence,type LocalReviewEvidenceStatus} from './reviewEvidenceLocal';

const labels:Record<LocalReviewEvidenceStatus,string>={
 'tersedia-lokal':'Berkas dapat dibaca di perangkat ini (belum diverifikasi pemeriksa / server)',
 'tidak-tersedia-lokal':'Berkas tidak ditemukan di perangkat ini',
 'tidak-dapat-diperiksa':'Penyimpanan lokal tidak dapat diperiksa',
 'referensi-belum-terpetakan':'Referensi belum terpetakan ke kunci lampiran paket',
};
/** Logged in: the same checks, against the files on the server. */
const serverLabels:Record<LocalReviewEvidenceStatus,string>={
 'tersedia-lokal':'Berkas tersedia di server',
 'tidak-tersedia-lokal':'Berkas tidak ditemukan di server',
 'tidak-dapat-diperiksa':'Berkas di server tidak dapat diperiksa',
 'referensi-belum-terpetakan':'Referensi belum terpetakan ke kunci lampiran paket',
};
export function ReviewEvidenceLocalStatus({packageId,reference}:{packageId:string;reference:string}){
 const [status,setStatus]=useState<LocalReviewEvidenceStatus|null>(null);
 useEffect(()=>{let active=true;setStatus(null);void checkLocalReviewEvidence(packageId,reference,attachmentRepository.get).then(result=>{if(active)setStatus(result);});return()=>{active=false;};},[packageId,reference]);
 return <small role="status">Referensi: {reference} · {status?(serverAttachmentsOn()?serverLabels[status]:labels[status]):'Memeriksa berkas…'}</small>;
}
