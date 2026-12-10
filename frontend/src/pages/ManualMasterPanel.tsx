import { useEffect, useRef, useState, type FormEvent } from 'react';
import { apiRequest } from '../auth/client';
import { blankManualForm, manualForm, manualPayload, parseManualCatalog, sameManualValues, verifyManualReceipt, type ManualCatalog, type ManualForm, type ManualKind } from './serverManualMaster';
const endpoint = '/admin/data-master/manual';
export function ManualMasterPanel({ kind, onChanged, editRequest }: {kind:ManualKind;onChanged:()=>void;editRequest?:{id:string;request:number}|null}) {
  const [catalog,setCatalog]=useState<ManualCatalog|null>(null),[form,setForm]=useState<ManualForm>(blankManualForm),[selected,setSelected]=useState(''),[editing,setEditing]=useState(false),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[reload,setReload]=useState(0);
  const live=useRef(false),busy=useRef(false),handled=useRef<typeof editRequest>(null),formRef=useRef<HTMLFormElement>(null);
  const fetchCatalog=async (signal?:AbortSignal)=>parseManualCatalog(await apiRequest<unknown>(endpoint,{signal}));
  useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
  useEffect(()=>{const c=new AbortController();setLoading(true);setCatalog(null);setEditing(false);setSelected('');setError('');void fetchCatalog(c.signal).then(data=>{if(!c.signal.aborted)setCatalog(data);}).catch(cause=>{if(!c.signal.aborted)setError(cause instanceof Error?cause.message:'Referensi manual gagal dimuat.');}).finally(()=>{if(!c.signal.aborted)setLoading(false);});return()=>c.abort();},[kind,reload]);
  const record=catalog?.[kind].find(v=>String(v.id)===selected)??null;
  const put=(key:string,value:string)=>setForm(prev=>({...prev,[key]:value}));
  const start=(id:string)=>{setSelected(id);setEditing(true);setError('');setNotice('');const r=catalog?.[kind].find(v=>String(v.id)===id);setForm(r?manualForm(r):blankManualForm());};
  useEffect(()=>{
    if(!editRequest || !catalog || saving || handled.current===editRequest) return;
    handled.current=editRequest;
    const r=catalog[kind].find(v=>String(v.id)===editRequest.id);
    if(!r){setError('Referensi tidak tersedia untuk diubah.');return;}
    setSelected(editRequest.id);setEditing(true);setError('');setNotice('');setForm(manualForm(r));
  },[editRequest,catalog,kind,saving]);
  useEffect(()=>{if(editing)formRef.current?.scrollIntoView({behavior:'smooth',block:'nearest'});},[editing,selected]);
  const save=async (e:FormEvent<HTMLFormElement>)=>{e.preventDefault();if(!catalog||!editing||busy.current||record?.linked)return;let payload:ReturnType<typeof manualPayload>;
    try{payload=manualPayload(kind,form,catalog,record);}catch(cause){setError(cause instanceof Error?cause.message:'Isian tidak valid.');return;}
    busy.current=true;setSaving(true);setError('');setNotice('');
    try{const receipt=verifyManualReceipt(await apiRequest<unknown>(endpoint,{method:record?'PATCH':'POST',body:JSON.stringify(payload)}),kind,record);
      const fresh=await fetchCatalog();const found=fresh[kind].find(v=>v.id===receipt.id&&v.version===receipt.version);
      if(!found||!sameManualValues(found.data,payload.data))throw new Error('Referensi belum terkonfirmasi pada pembacaan ulang.');
      if(live.current){setCatalog(fresh);setSelected('');setEditing(false);setNotice('Referensi manual tersimpan.');onChanged();}
    }catch(cause){if(live.current){setCatalog(null);setEditing(false);setError(`${cause instanceof Error?cause.message:'Penyimpanan gagal.'} Muat ulang sebelum mencoba kembali.`);onChanged();}}
    finally{busy.current=false;if(live.current)setSaving(false);}
  };
  const blocked=!!record?.linked||saving;
  const input=(key:string,label:string,required=false,type='text')=><label className="field">{label}<input required={required} disabled={blocked} type={type} value={form[key]??''} maxLength={255} {...(type==='number'?{step:1,min:key==='tahun_perolehan'?1900:0,max:key==='tahun_perolehan'?2100:2147483647}:{})} onChange={e=>put(key,e.target.value)}/></label>;
  return <div className="panel-body" aria-busy={loading||saving} data-testid="manual-master-panel">
    {loading&&<p role="status" className="subtle">Memuat pengelolaan referensi manual…</p>}
    {error&&<p role="alert" className="notice">{error}</p>}{notice&&<p role="status" className="notice">{notice}</p>}
    <div className="toolbar" style={{justifyContent:'flex-start',flexWrap:'wrap'}}>
      {catalog&&<button className="btn primary" type="button" disabled={saving||!catalog.penyedia.length||(kind==='alat'&&!catalog.survei.length)} onClick={()=>start('')}>Tambah {kind==='alat'?'Alat Survei':'Personel'}</button>}
      {!catalog&&!loading&&<button type="button" className="btn sm" disabled={saving} onClick={()=>{setNotice('');setReload(n=>n+1);}}>Coba lagi</button>}
    </div>
    {catalog&&!catalog.penyedia.length&&<p className="subtle">Daftarkan organisasi penyedia terlebih dahulu.</p>}
    {editing&&catalog&&<form ref={formRef} onSubmit={save}>
      <h3>{record?`Ubah ${kind==='alat'?'Alat Survei':'Personel'}`:`Tambah ${kind==='alat'?'Alat Survei':'Personel'}`}</h3>
      <div className="form-grid">
        <label className="field">Organisasi penyedia<select required disabled={blocked||!!record} value={form.penyedia_id} onChange={e=>put('penyedia_id',e.target.value)}><option value="">Pilih organisasi</option>{catalog.penyedia.map(v=><option key={v.id} value={v.id}>{v.nama}</option>)}</select></label>
        {kind==='alat'&&<label className="field">Jenis survei<select required disabled={blocked||!!record} value={form.jenis_survei_id} onChange={e=>put('jenis_survei_id',e.target.value)}><option value="">Pilih jenis survei</option>{catalog.survei.map(v=><option key={v.id} value={v.id}>{v.nama}</option>)}</select></label>}
        {input('nama',kind==='alat'?'Nama alat':'Nama personel',true)}
        {kind==='alat'?<>{input('nomor_seri','Nomor seri',true)}{input('kondisi','Kondisi',true)}{input('merek_tipe','Merek / tipe')}{input('kelas','Kelas alat')}{input('tahun_perolehan','Tahun perolehan',false,'number')}<label className="field">Kepemilikan<select required disabled={blocked} value={form.milik_djbm} onChange={e=>put('milik_djbm',e.target.value)}><option value="">Pilih kepemilikan</option><option value="true">Milik DJBM</option><option value="false">Milik penyedia</option></select></label></>:<>{input('pendidikan','Pendidikan')}{input('pengalaman_tahun','Pengalaman (tahun)',false,'number')}</>}
        <label className="field">Status<select disabled={blocked} value={form.aktif} onChange={e=>put('aktif',e.target.value)}><option value="true">Aktif</option><option value="false">Nonaktif</option></select></label>
      </div>
      <p className="subtle">{record?.linked?'Referensi sudah digunakan. Perubahan metadata dikunci untuk menjaga riwayat.':'Sumber: input manual. Status aktif bukan persetujuan mutu.'}</p>
      <div className="form-actions"><button type="button" className="btn" disabled={saving} onClick={()=>{setEditing(false);setSelected('');}}>Tutup</button>{!record?.linked&&<button type="submit" className="btn primary" disabled={saving}>{saving?'Menyimpan…':'Simpan'}</button>}</div>
    </form>}
  </div>;
}
