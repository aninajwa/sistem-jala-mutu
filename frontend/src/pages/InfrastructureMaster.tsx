import { useEffect, useState } from 'react';
import { Database, Search } from 'lucide-react';
import { Section } from '../components/app/AppComponents';
import { infrastructureCatalogFailure, readInfrastructureCatalog, type InfrastructureCatalog } from './infrastructureCatalog';
const catalogs = [
  {key:'ruas',label:'Jalan & Ruas',columns:['Nomor ruas','Nama ruas','Balai','Panjang (km)']},
  {key:'jembatan',label:'Jembatan',columns:['Nomor jembatan','Nama jembatan','Ruas','Panjang (m)']},
  {key:'lereng',label:'Lereng',columns:['Kode lereng','Ruas','STA awal','STA akhir']},
  {key:'titik',label:'Titik Referensi',columns:['Jenis','Ruas','Chainage','Tingkat']},
  {key:'provinsi',label:'Provinsi',columns:['Kode provinsi','Nama provinsi','Balai']},
  {key:'drainase',label:'Drainase',columns:['Kode','Nama objek','Ruas']},
] as const;
type Kind = typeof catalogs[number]['key'];
export function InfrastructureMaster({kind}:{kind:Kind}) {
  const def = catalogs.find(c=>c.key===kind)!;
  const pending = kind==='provinsi'||kind==='drainase';
  const [query,setQuery]=useState(''),[filter,setFilter]=useState(''),[page,setPage]=useState(1),[reload,setReload]=useState(0);
  const [data,setData]=useState<InfrastructureCatalog|null>(null),[error,setError]=useState<ReturnType<typeof infrastructureCatalogFailure>>();
  useEffect(()=>{
    if (kind === 'provinsi' || kind === 'drainase') return;
    const c = new AbortController();
    setData(null);
    setError(undefined);
    void readInfrastructureCatalog(kind, page, filter, c.signal).then(result => {
      if (!c.signal.aborted) setData(result);
    }).catch(cause => {
      if (!c.signal.aborted) setError(infrastructureCatalogFailure(cause));
    });
    return () => c.abort();
  }, [kind,page,filter,reload]);
  return <Section title={def.label} icon={Database}><div className="panel-body">
    {!pending&&<form className="toolbar" style={{justifyContent:'flex-start',flexWrap:'wrap'}} onSubmit={e=>{e.preventDefault();setPage(1);setFilter(query.trim());setReload(n=>n+1);}}>
      <label className="field" style={{flex:'1 1 240px',maxWidth:460}}>Cari referensi<input maxLength={100} value={query} onChange={e=>setQuery(e.target.value)} placeholder="Nama atau kode"/></label>
      <button className="btn" type="submit"><Search size={14}/> Cari</button>
    </form>}
    {error&&<div role="alert" className="notice"><span>{error.message}</span> <button className="btn sm" onClick={()=>setReload(n=>n+1)}>Coba lagi</button>{error.detail && <details><summary>Rincian teknis</summary><p>{error.detail}</p></details>}</div>}
    {!pending&&!error&&!data&&<p role="status">Memuat referensi…</p>}
    {(pending||data)&&<div style={{overflowX:'auto'}}><table className="data-table" style={{width:'100%'}}><thead><tr>{def.columns.map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>
      {data?.rows.map(row=><tr key={row.id}>{row.cells.map((v,i)=><td key={i}>{v??'—'}</td>)}</tr>)}
      {!data?.rows.length&&<tr><td colSpan={def.columns.length} style={{textAlign:'center',padding:'28px 12px'}}>{pending ? 'Katalog resmi untuk tab ini belum disediakan oleh layanan Data Master.' : filter ? 'Tidak ada referensi yang sesuai dengan pencarian.' : 'Belum ada referensi tersimpan.'}</td></tr>}
    </tbody></table></div>}
    {!pending&&data&&<><p className="subtle">Sumber: katalog database. Koneksi API resmi belum diverifikasi.</p><div className="toolbar" style={{justifyContent:'flex-end'}}><button className="btn sm" disabled={page===1} onClick={()=>setPage(n=>n-1)}>Sebelumnya</button><span>Halaman {page}</span><button className="btn sm" disabled={!data.has_more} onClick={()=>setPage(n=>n+1)}>Berikutnya</button></div></>}
  </div></Section>;
}
export const infrastructureTabs = [{key:'balai',label:'Balai'},...catalogs.map(c=>({key:c.key,label:c.label}))] as const;
export type InfrastructureTab = typeof infrastructureTabs[number]['key'];
