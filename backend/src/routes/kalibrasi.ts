import { Router, type RequestHandler } from 'express';
import { ApiError, supabaseRequest } from '../services/supabase';
import { denyAdminWorkflowWrites } from '../middleware/workflow-write';
import { upload, storeAndRegister, readPdfBytes, type StoredPdf } from '../services/pdf-storage';
import { paketIdSchema } from '../schemas/paket';
import { calibrationCreateSchema, calibrationPatchSchema, certificateUploadSchema, r28AssignmentCreateSchema, r28AssignmentUpdateSchema } from '../schemas/kalibrasi';
const router=Router();
router.use(denyAdminWorkflowWrites);
const BUCKET='dokumen-kalibrasi';
const columns='kalibrasi_id,paket_id,alat_id,jenis,standar,komponen,tgl_kalibrasi,berlaku_sd,pelaksana,dokumen_id,status,created_by,versi,updated_at,dokumen(dokumen_id,judul,versi_aktif),'
  +'penanggung_jawab_anggota_id,kualifikasi_valid,pelatihan_terverifikasi,referensi_sertifikat,'
  +'alat_survei(alat_id,nama_alat,nomor_seri,tahun_perolehan,kondisi,jenis_survei(kode)),anggota_tim(anggota_id,personel(personel_id,nama))';
interface Calibration { kalibrasi_id:number; paket_id:number; dokumen_id:number|null; versi:number; status:string }
function id(value:unknown) { const r=paketIdSchema.safeParse(value);if(!r.success)throw new ApiError(400,'ID tidak valid');return r.data; }
async function visiblePackage(packageId:number,token:string) {
  const r=await supabaseRequest<unknown[]>(`/rest/v1/paket_kontrak?select=paket_id&paket_id=eq.${packageId}&limit=1`,token);
  if(!r.length)throw new ApiError(404,'Paket tidak ditemukan atau tidak boleh diakses');
}
async function calibration(packageId:number,calibrationId:number,token:string) {
  const rows=await supabaseRequest<Calibration[]>(`/rest/v1/kalibrasi_alat?select=${columns}&paket_id=eq.${packageId}&kalibrasi_id=eq.${calibrationId}&limit=1`,token);
  if(!rows.length)throw new ApiError(404,'Data kalibrasi tidak ditemukan atau tidak boleh diakses');
  return rows[0];
}
const providerOnly:RequestHandler=(_req,res,next)=>{if(!res.locals.identity.roles.some(r=>r.nama==='penyedia_jasa'))throw new ApiError(403,'Hanya Penyedia Jasa boleh mengisi kalibrasi');next();};
router.use((_req,res,next)=>{res.setHeader('Cache-Control','private, no-store');next();});
router.get('/paket/:id/kalibrasi-alat',async(req,res)=>{
  const packageId=id(req.params.id);const token=res.locals.identity.token;const raw=req.query.page??'1';
  if(typeof raw!=='string'||!/^[1-9]\d*$/.test(raw)||Number(raw)>1000000)throw new ApiError(400,'page tidak valid');
  // One RPC (access check + rows): the table read through nested RLS was the slowest call when a package opens.
  const page=Number(raw);
  const data=await supabaseRequest('/rest/v1/rpc/baca_kalibrasi_alat_r28',token,{method:'POST',body:JSON.stringify({p_paket_id:packageId,p_page:page})});
  res.json({data,page,page_size:50});
});
router.get('/paket/:id/kalibrasi-alat/:kalibrasiId',async(req,res)=>{res.json({data:await calibration(id(req.params.id),id(req.params.kalibrasiId),res.locals.identity.token)});});
router.post('/paket/:id/kalibrasi-alat',providerOnly,async(req,res)=>{
  const packageId=id(req.params.id);const parsed=calibrationCreateSchema.safeParse(req.body);
  if(!parsed.success){res.status(400).json({error:'Data kalibrasi tidak valid',details:parsed.error.flatten()});return;}
  const data=await supabaseRequest('/rest/v1/rpc/simpan_kalibrasi_alat',res.locals.identity.token,{method:'POST',body:JSON.stringify({p_paket_id:packageId,p_kalibrasi_id:null,p_expected_version:null,p_data:parsed.data})});
  res.status(201).json({data});
});
router.patch('/paket/:id/kalibrasi-alat/:kalibrasiId',providerOnly,async(req,res)=>{
  const packageId=id(req.params.id);const calibrationId=id(req.params.kalibrasiId);const parsed=calibrationPatchSchema.safeParse(req.body);
  if(!parsed.success){res.status(400).json({error:'Perubahan kalibrasi tidak valid',details:parsed.error.flatten()});return;}
  const {expected_version,...patch}=parsed.data;
  const data=await supabaseRequest('/rest/v1/rpc/simpan_kalibrasi_alat',res.locals.identity.token,{method:'POST',body:JSON.stringify({p_paket_id:packageId,p_kalibrasi_id:calibrationId,p_expected_version:expected_version,p_data:patch})});
  res.json({data});
});
const uploadDraft:RequestHandler=async(req,res,next)=>{
  const k=await calibration(id(req.params.id),id(req.params.kalibrasiId),res.locals.identity.token);
  if(k.status!=='DRAFT')throw new ApiError(409,'Sijil hanya boleh diupload ketika kalibrasi DRAFT');
  res.locals.calibration=k;next();
};
router.post('/paket/:id/kalibrasi-alat/:kalibrasiId/sertifikat',providerOnly,uploadDraft,upload,async(req,res)=>{
  const parsed=certificateUploadSchema.safeParse(req.body);
  if(!parsed.success){res.status(400).json({error:'Versi kalibrasi tidak valid',details:parsed.error.flatten()});return;}
  const packageId=id(req.params.id);const calibrationId=id(req.params.kalibrasiId);const k=res.locals.calibration as Calibration;
  if(k.versi!==parsed.data.expected_version)throw new ApiError(409,'Data kalibrasi telah berubah. Muat ulang');
  const data=await storeAndRegister(req,res.locals.identity.token,packageId,'/rest/v1/rpc/daftar_sertifikat_kalibrasi',{p_kalibrasi_id:calibrationId,p_expected_version:parsed.data.expected_version},BUCKET,`${packageId}/${calibrationId}`);
  res.status(201).json({data});
});
/** R28 Tahap 1 "penugasan alat & personel": alat, PIC alat and calibration saved in one RPC transaction. */
const r28AssignmentEnabled=()=>process.env.STAGE1_R28_ASSIGNMENT_RPC === 'true';
const r28AssignmentGate:RequestHandler=(_req,_res,next)=>{if(!r28AssignmentEnabled())throw new ApiError(503,'Penugasan alat & personel R28 belum diaktifkan');next();};
const masterIdsEnabled=()=>process.env.P1_ASSIGNMENT_MASTER_IDS_ENABLED === 'true';
function checkMasterIds(data:{alat_id?:number;personel_id?:number}) {
  if (!masterIdsEnabled() && (data.alat_id!==undefined || data.personel_id!==undefined)) throw new ApiError(503,'Penugasan berdasarkan ID master belum diaktifkan');
  if (masterIdsEnabled() && (data.alat_id===undefined || data.personel_id===undefined)) throw new ApiError(400,'Pilih alat dan personel berdasarkan ID master');
}
router.get('/paket/:id/kalibrasi-r28/opsi-master',r28AssignmentGate,providerOnly,async(req,res)=>{
  if(res.locals.identity.roles.some(r=>r.nama==='admin'))throw new ApiError(403,'Admin hanya boleh membaca workflow');
  const packageId=id(req.params.id),token=res.locals.identity.token;
  await visiblePackage(packageId,token);
  if(!masterIdsEnabled()){res.json({enabled:false,data:null});return;}
  const data=await supabaseRequest('/rest/v1/rpc/p1_assignment_options',token,{method:'POST',body:JSON.stringify({p_paket_id:packageId})});
  res.json({enabled:true,data});
});
router.post('/paket/:id/kalibrasi-r28',r28AssignmentGate,providerOnly,async(req,res)=>{
  const packageId=id(req.params.id);const parsed=r28AssignmentCreateSchema.safeParse(req.body);
  if(!parsed.success){res.status(400).json({error:'Data penugasan tidak valid',details:parsed.error.flatten()});return;}
  checkMasterIds(parsed.data);
  const data=await supabaseRequest('/rest/v1/rpc/simpan_penugasan_kalibrasi_r28',res.locals.identity.token,{method:'POST',body:JSON.stringify({p_paket_id:packageId,p_kalibrasi_id:null,p_expected_version:null,p_data:parsed.data})});
  res.status(201).json({data});
});
router.patch('/paket/:id/kalibrasi-r28/:kalibrasiId',r28AssignmentGate,providerOnly,async(req,res)=>{
  const packageId=id(req.params.id);const calibrationId=id(req.params.kalibrasiId);const parsed=r28AssignmentUpdateSchema.safeParse(req.body);
  if(!parsed.success){res.status(400).json({error:'Perubahan penugasan tidak valid',details:parsed.error.flatten()});return;}
  const {expected_version,...data}=parsed.data;
  checkMasterIds(data);
  res.json({data:await supabaseRequest('/rest/v1/rpc/simpan_penugasan_kalibrasi_r28',res.locals.identity.token,{method:'POST',body:JSON.stringify({p_paket_id:packageId,p_kalibrasi_id:calibrationId,p_expected_version:expected_version,p_data:data})})});
});
const download:RequestHandler=async(req,res)=>{
  const packageId=id(req.params.id);const calibrationId=id(req.params.kalibrasiId);const token=res.locals.identity.token;const k=await calibration(packageId,calibrationId,token);
  if(!k.dokumen_id)throw new ApiError(404,'Sijil belum diupload');
  const docs=await supabaseRequest<Array<{dokumen_id:number;versi_aktif:number}>>(`/rest/v1/dokumen?select=dokumen_id,versi_aktif&dokumen_id=eq.${k.dokumen_id}&paket_id=eq.${packageId}&sumber_tipe=eq.KALIBRASI&sumber_id=eq.${calibrationId}&status=eq.TERSEDIA&limit=1`,token);
  if(!docs[0])throw new ApiError(404,'Sijil tidak ditemukan atau tidak boleh diakses');
  const version=req.params.versi===undefined?docs[0].versi_aktif:id(req.params.versi);
  const versions=await supabaseRequest<StoredPdf[]>(`/rest/v1/dokumen_versi?select=bucket_id,object_path,nama_file,ukuran_byte,hash_file&dokumen_id=eq.${k.dokumen_id}&versi_ke=eq.${version}&limit=1`,token);
  const file=versions[0];if(!file||file.bucket_id!==BUCKET||!file.object_path.startsWith(`${packageId}/${calibrationId}/`))throw new ApiError(404,'Versi sijil tidak ditemukan');
  const bytes=await readPdfBytes(file,token);res.setHeader('X-Content-Type-Options','nosniff');res.attachment(file.nama_file.replace(/[\x00-\x1f\x7f/\\]/g,'_'));res.type('application/pdf').send(bytes);
};
router.get('/paket/:id/kalibrasi-alat/:kalibrasiId/sertifikat/download',download);
router.get('/paket/:id/kalibrasi-alat/:kalibrasiId/sertifikat/versi/:versi/download',download);
export default router;
