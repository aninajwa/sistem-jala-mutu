import { useEffect, useState } from 'react';
import { Database, Search } from 'lucide-react';
import { Section } from '../components/app/AppComponents';
import { apiRequest } from '../auth/client';
const catalogs = [
  {key:'ruas',label:'Jalan & Ruas',columns:['Nomor ruas','Nama ruas','Balai','Panjang (km)']},
  {key:'jembatan',label:'Jembatan',columns:['Nomor jembatan','Nama jembatan','Ruas','Panjang (m)']},
  {key:'lereng',label:'Lereng',columns:['Kode lereng','Ruas','STA awal','STA akhir']},
  {key:'titik',label:'Titik Referensi',columns:['Jenis','Ruas','Chainage','Tingkat']},
  {key:'provinsi',label:'Provinsi',columns:['Kode provinsi','Nama provinsi','Balai']},
  {key:'drainase',label:'Drainase',columns:['Kode','Nama objek','Ruas']},
] as const;
type Kind = typeof catalogs[number]['key'];
type Catalog = { rows: {id:number; cells:(string|number|null)[]}[]; has_more:boolean };
export function InfrastructureMaster({kind}:{kind:Kind}) {
  const def = catalogs.find(c=>c.key===kind)!;
  const pending = kind==='provinsi'||kind==='drainase';
  const [query,setQuery]=useState(''),[filter,setFilter]=useState(''),[page,setPage]=useState(1),[reload,setReload]=useState(0);
  const [data,setData]=useState<Catalog|null>(null),[error,setError]=useState('');
  useEffect(()=>{
    if(pending)return;
    const c=new AbortController();setData(null);setError('');
    const params=new URLSearchParams({kind,page:String(page),q:filter});
    void apiRequest<{data:Catalog}>(`/admin/data-master/infrastructure?${params}`,{signal:c.signal}).then(r=>{
      if(c.signal.aborted)return;
      if(!r.data||!Array.isArray(r.data.rows)||typeof r.data.has_more!=='boolean'||r.data.rows.some(row=>!Number.isInteger(row.id)||!Array.isArray(row.cells)||row.cells.length!==def.columns.length))throw new Error('Respons katalog tidak sesuai.');
      setData(r.data);
    }).catch(e=>{if(!c.signal.aborted)setError(e instanceof Error?e.message:'Referensi gagal dimuat.');});
    return()=>c.abort();
  },[kind,pending,page,filter,reload,def.columns.length]);
  return <Section title={def.label} icon={Database}><div className="panel-body">
    {!pending&&<form className="toolbar" style={{justifyContent:'flex-start',flexWrap:'wrap'}} onSubmit={e=>{e.preventDefault();setPage(1);setFilter(query.trim());setReload(n=>n+1);}}>
      <label className="field" style={{flex:'1 1 240px',maxWidth:460}}>Cari referensi<input maxLength={100} value={query} onChange={e=>setQuery(e.target.value)} placeholder="Nama atau kode"/></label>
      <button className="btn" type="submit"><Search size={14}/> Cari</button>
    </form>}
    {error&&<div role="alert" className="notice">{error} <button className="btn sm" onClick={()=>setReload(n=>n+1)}>Coba lagi</button></div>}
    {!pending&&!error&&!data&&<p role="status">Memuat referensi…</p>}
    {(pending||data)&&<div style={{overflowX:'auto'}}><table className="data-table" style={{width:'100%'}}><thead><tr>{def.columns.map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>
      {data?.rows.map(row=><tr key={row.id}>{row.cells.map((v,i)=><td key={i}>{v??'—'}</td>)}</tr>)}
      {!data?.rows.length&&<tr><td colSpan={def.columns.length} style={{textAlign:'center',padding:'28px 12px'}}>{pending?'Referensi resmi belum tersedia.':'Belum ada referensi tersimpan.'}</td></tr>}
    </tbody></table></div>}
    {!pending&&data&&<><p className="subtle">Sumber: katalog database. Koneksi API resmi belum diverifikasi.</p><div className="toolbar" style={{justifyContent:'flex-end'}}><button className="btn sm" disabled={page===1} onClick={()=>setPage(n=>n-1)}>Sebelumnya</button><span>Halaman {page}</span><button className="btn sm" disabled={!data.has_more} onClick={()=>setPage(n=>n+1)}>Berikutnya</button></div></>}
  </div></Section>;
}
export const infrastructureTabs = [{key:'balai',label:'Balai'},...catalogs.map(c=>({key:c.key,label:c.label}))] as const;
export type InfrastructureTab = typeof infrastructureTabs[number]['key'];
