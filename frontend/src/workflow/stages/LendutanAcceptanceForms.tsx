import { useEffect,useRef,useState } from 'react';
import { attachmentLocked } from '../attachmentLock';
import { ApiError } from '../../auth/client';
import { lendutanSource,mutateLendutanForm,readLendutanForms,type LendutanForm } from '../../pages/serverLendutanAcceptance';
import type { OperationalWorkflowState } from '../model';

type Input = {key:string;label:string;type?:'date'|'number';options?:string[]};
const fields=(table:number,labels:string[])=>labels.map((label,i)=>({key:`value:t${table}:r${i+2}:c2`,label}));
const common:Input[]=[{key:'paragraph:p127:s0',label:'Nomor'},{key:'paragraph:p127:s1',label:'Tanggal',type:'date'},
 ...fields(46,['Nama Kontrak','Nomor Kontrak','Lokasi','Penyedia Jasa','Pengguna Jasa','Periode Data'])];
const tools:Input[]=[{key:'t47:r1:c2',label:'Jenis Alat Uji Lendutan',options:['FWD','BB','LWD']},
 ...fields(47,['Nama/Merk Alat','Nomor Seri Alat','Tanggal Kalibrasi Terakhir']).map((field,i)=>({...field,type:i===2?'date' as const:undefined}))];
const decisions=['Diterima','Diterima dengan Catatan','Ditolak'];
const audits=['Dilaksanakan','Tidak Dilaksanakan'];
const quality=['Memenuhi Persyaratan','Tidak Memenuhi Persyaratan'];
const rows:{table:number;row:number;label:string;options:string[]}[]=[
 {table:49,row:2,label:'Audit Internal Penyedia Jasa',options:audits},
 {table:49,row:3,label:'Audit Pengguna Jasa',options:audits},
 {table:49,row:4,label:'Audit Direktorat (jika diperlukan)',options:[...audits,'Tidak Diperlukan']},
 {table:49,row:5,label:'Tindakan perbaikan dari temuan audit',options:['Selesai','Dalam Proses','Belum Ditindaklanjuti','Tidak Ada Temuan']},
 ...['Format Data','Ketelitian Data','Kelengkapan Data','Kewajaran Data','Kesesuaian dengan SMD Jalan'].map((label,i)=>({table:50,row:i+2,label,options:quality})),
 {table:51,row:2,label:'Penerimaan Data',options:decisions},
 {table:51,row:3,label:'Kelengkapan Volume Pekerjaan',options:['Lengkap','Tidak Lengkap']},
 {table:51,row:4,label:'Status Pembayaran',options:['Dapat Diproses','Perlu Perbaikan','Ditunda']},
];
type Draft={id:string;version:number;answers:Record<string,string>};

export function LendutanAcceptanceForms({state}:{state:OperationalWorkflowState}){
 const packageId=state.project.id;
 const [forms,setForms]=useState<LendutanForm[]>();
 const [draft,setDraft]=useState<Draft>();
 const [notice,setNotice]=useState('');
 const [loadError,setLoadError]=useState('');
 const [blocked,setBlocked]=useState(false);
 const [busy,setBusy]=useState(false);
 const [reload,setReload]=useState(0);
 const mutating=useRef(false);
 useEffect(()=>{
  const controller=new AbortController();
  setLoadError('');setForms(undefined);
  void readLendutanForms(packageId,controller.signal).then(data=>{if(!controller.signal.aborted)setForms(data);})
   .catch(error=>{
    if(controller.signal.aborted)return;
    setLoadError(error instanceof ApiError&&error.status===503&&error.message==='Formulir penerimaan belum diaktifkan'?
     'Penyimpanan formulir server belum diaktifkan.':error instanceof Error?error.message:'Daftar formulir gagal dimuat.');
   });
  return ()=>controller.abort();
 },[packageId,reload]);
 const stored=forms?.find(row=>row.formulir_id===draft?.id);
 const canWrite=state.role==='PIC Balai / Pengguna Jasa'&&!attachmentLocked(state,`${packageId}:form-${lendutanSource.dokumen_id}`);
 const currentDocument=!stored||(stored.sha256===lendutanSource.sha256&&stored.dokumen_id===lendutanSource.dokumen_id);
 const editable=canWrite&&!busy&&!blocked&&!!forms&&currentDocument&&!stored?.terkunci;
 const open=(id:string)=>{
  const form=forms?.find(item=>item.formulir_id===id);
  if(!form)return;
  setDraft({id,version:form.versi,answers:form.jawaban});setNotice('');setBlocked(false);
 };
 const change=(key:string,value:string)=>setDraft(old=>old?{...old,answers:{...old.answers,[key]:value}}:old);
 const field=({key,label,type,options}:Input)=><label className="wf-field" key={key}>{label}
  {options?<select disabled={!editable} value={draft?.answers[key]??''} onChange={e=>change(key,e.target.value)}>
   <option value="">Belum diisi</option>{options.map(value=><option key={value} value={value}>{key.startsWith('applicable:')?(value==='yes'?'Berlaku':'Tidak berlaku'):value}</option>)}
  </select>:<input type={type??'text'} inputMode={type==='number'?'numeric':undefined} min={type==='number'?0:undefined}
   step={type==='number'?1:undefined} readOnly={!editable} maxLength={4000} value={draft?.answers[key]??''} onChange={e=>change(key,e.target.value)}/>}
 </label>;
 async function save(cancel=false){
  if(!editable||!draft||mutating.current)return;
  if(!cancel)for(let i=2;i<=6;i++){
   const length=draft.answers[`value:t48:r${i}:c5`]?.trim();
   const points=draft.answers[`value:t48:r${i}:c6`]?.trim();
   if(length&&!/^\d{1,9}(?:[.,]\d{1,6})?$/.test(length)||points&&!/^\d{1,9}$/.test(points)){
    setNotice(`Ruas ${i-1}: gunakan panjang dalam km dan jumlah titik berupa bilangan bulat.`);return;
   }
  }
  if(cancel&&!window.confirm('Batalkan formulir ini? Riwayat tetap disimpan di server.'))return;
  mutating.current=true;setBusy(true);setNotice('Memeriksa hasil perubahan di server…');
  try{
   const result=await mutateLendutanForm(packageId,draft.id,draft.version,cancel?null:draft.answers);
   setForms(result.forms);
   if(result.confirmed){
    const saved=result.forms.find(row=>row.formulir_id===draft.id);
    setDraft(saved?{id:saved.formulir_id,version:saved.versi,answers:saved.jawaban}:undefined);
    setNotice(cancel?'Formulir dibatalkan.':'Formulir tersimpan dan terbaca kembali.');
   }else{setBlocked(true);setNotice(result.message);}
  }catch(error){
   setNotice(error instanceof Error?error.message:'Perubahan belum dapat dikonfirmasi.');
   if(!(error instanceof ApiError)||error.status!==400)setBlocked(true);
  }finally{mutating.current=false;setBusy(false);}
 }
 return <section className="wf-panel" aria-label="Formulir penerimaan Lendutan">
  <div className="wf-panel-head"><h3>Formulir penerimaan Lendutan</h3></div><div className="wf-body">
   <p>Satu formulir untuk satu alat, satu periode, dan maksimal lima ruas. Lampirkan pengesahan melalui dokumen BA yang berwenang.</p>
   {loadError?<p role="alert">{loadError}</p>:!forms?<p role="status">Memuat formulir…</p>:
    forms.length?<ul>{forms.map(row=><li key={row.formulir_id}><button type="button" className="wf-button" disabled={busy}
     onClick={()=>open(row.formulir_id)}>{[row.jawaban['paragraph:p127:s0']||'Draf tanpa nomor',row.jawaban['t47:r1:c2'],
      row.jawaban['value:t46:r7:c2'],`versi ${row.versi}`,row.terkunci?'Terkunci':row.lengkap?'Lengkap':'Belum lengkap'].filter(Boolean).join(' · ')}</button></li>)}</ul>:<p>Belum ada formulir pada paket ini.</p>}
   <div className="wf-toolbar"><button type="button" className="wf-button" disabled={busy} onClick={()=>setReload(n=>n+1)}>Muat ulang daftar</button>
    {canWrite&&forms&&<button type="button" className="wf-button" disabled={busy} onClick={()=>{setDraft({id:crypto.randomUUID(),version:0,answers:{}});setBlocked(false);setNotice('');}}>Formulir baru</button>}</div>
   {draft&&<div>
    {!currentDocument&&<p role="alert">Versi sumber formulir ini berbeda dari dokumen aktif. Periksa dengan pengelola.</p>}
    <fieldset><legend>Identitas dan kontrak</legend><div className="wf-fields">{common.map(field)}</div></fieldset>
    <fieldset><legend>Alat uji</legend><div className="wf-fields">{tools.map(field)}</div></fieldset>
    {Array.from({length:5},(_,index)=>{
     const row=index+2;
     return <fieldset key={row}><legend>Ruas {index+1}</legend><div className="wf-fields">
      {['Provinsi','Nomor Ruas','Nama Ruas','Panjang Ruas (km)','Jumlah Titik'].map((label,i)=>field({key:`value:t48:r${row}:c${i+2}`,label,type:i===4?'number':undefined}))}
      {field({key:`t48:r${row}:c7`,label:'Status',options:decisions})}</div></fieldset>;
    })}
    {([49,50,51] as const).map((table,i)=><fieldset key={table}><legend>{['Verifikasi Audit','Kualitas Data','Status Penerimaan'][i]}</legend>
     <div className="wf-fields">{table===49&&field({key:'applicable:t49:r4',label:'Kebutuhan audit Direktorat',options:['yes','no']})}
      {rows.filter(row=>row.table===table).map(({row,label,options})=><div key={row}>
       {field({key:`t${table}:r${row}:c3`,label,options})}
       {field({key:`value:t${table}:r${row}:c4`,label:`Catatan ${label}`})}</div>)}
     </div></fieldset>)}
    <label className="wf-field">Catatan dan Rekomendasi<textarea readOnly={!editable} maxLength={4000}
     value={draft.answers['paragraph:p135:text']??''} onChange={e=>change('paragraph:p135:text',e.target.value)}/></label>
    {stored&&<details><summary>Kelengkapan versi server</summary>
     {stored.lengkap?<p>Isian lengkap menurut pemeriksaan server.</p>:<ul>
      {stored.belum_diisi.map(item=><li key={item.kunci}>{item.label}</li>)}
      {stored.catatan_kurang.map(item=><li key={item.kunci}>Catatan {item.label} perlu diisi</li>)}</ul>}</details>}
    {canWrite&&<div className="wf-toolbar">
     <button type="button" className="wf-button primary" disabled={!editable} onClick={()=>void save()}>Simpan draf</button>
     {stored&&<button type="button" className="wf-button" disabled={!editable} onClick={()=>void save(true)}>Batalkan formulir</button>}
    </div>}
   </div>}
   {notice&&<p role="status">{notice}</p>}
  </div>
 </section>;
}
