import { useEffect, useRef, useState, type FormEvent } from 'react';
import { apiRequest } from '../auth/client';
import { PREPARATION_CHANGED } from './serverPreparation';
import { parseWorkObjects, workObjectRule, workLocationLabel, workObjectLabel, workObjectPayload, verifyWorkObjectReceipt, type WorkObject, type WorkObjectsSnapshot, type WorkObjectData } from './serverWorkObjects';
const empty = (): WorkObjectData => ({referensi_objek:'',referensi_sumber:'',varian:null,aktif:true});
export function PackageWorkObjectsPanel({packageId, canAssign}:{packageId:string;canAssign:boolean}) {
 const [snapshot,setSnapshot]=useState<WorkObjectsSnapshot>();
 const [location,setLocation]=useState(''); const [editing,setEditing]=useState<WorkObject>(); const [draft,setDraft]=useState(empty);
 const [error,setError]=useState('');const [message,setMessage]=useState('');const [busy,setBusy]=useState(false);const [revision,setRevision]=useState(0);
 useEffect(()=>{const refresh=()=>setRevision(v=>v+1);window.addEventListener(PREPARATION_CHANGED,refresh);return()=>window.removeEventListener(PREPARATION_CHANGED,refresh);},[]);
 const saving=useRef(false);const base=`/paket/${encodeURIComponent(packageId)}/objek-pekerjaan`;
 useEffect(()=>{const c=new AbortController();setSnapshot(undefined);setError('');
  apiRequest<unknown>(base,{signal:c.signal}).then(v=>{if(!c.signal.aborted)setSnapshot(parseWorkObjects(v,Number(packageId)));}).catch(e=>{if(!c.signal.aborted)setError(e instanceof Error?e.message:'Gagal memuat objek.');});
  return()=>c.abort();},[base,packageId,revision]);
 const data=snapshot?.enabled?snapshot.data:undefined;
 const loc=data?.locations.find(l=>String(l.lokasi_id)===location&&l.selectable);const rule=workObjectRule(loc?.kode_survei);
 const clear=()=>{setEditing(undefined);setDraft(empty());};
 const save=async(e:FormEvent)=>{e.preventDefault();if(!canAssign||!data||!loc||saving.current)return;
  saving.current=true;setBusy(true);setError('');setMessage('');
  try{const payload=workObjectPayload(data,loc.lokasi_id,draft,editing);const result=await apiRequest<{data:unknown}>(`${base}${editing?`/${editing.objek_id}`:''}`,{method:editing?'PATCH':'POST',body:JSON.stringify(payload)});
   const id=verifyWorkObjectReceipt(result.data,payload,editing?.objek_id);const fresh=parseWorkObjects(await apiRequest<unknown>(base),Number(packageId));
   if(!fresh.enabled||!fresh.data.objects.some(o=>o.objek_id===id&&o.lokasi_id===payload.lokasi_id&&o.versi===(payload.expected_version??0)+1&&o.referensi_objek===payload.data.referensi_objek&&o.referensi_sumber===payload.data.referensi_sumber&&o.varian===payload.data.varian&&o.aktif===payload.data.aktif))throw new Error('Data belum terkonfirmasi pada pembacaan ulang.');
   setSnapshot(fresh);clear();setMessage('Objek pekerjaan tersimpan.');
  }catch(e){setError(`${e instanceof Error?e.message:'Penyimpanan gagal.'} Periksa daftar terbaru sebelum mencoba lagi.`);setSnapshot(undefined);setRevision(v=>v+1);}
  finally{saving.current=false;setBusy(false);window.dispatchEvent(new Event(PREPARATION_CHANGED));}
 };
 return <section className="wf-panel" aria-label="Objek pekerjaan"><div className="wf-panel-head"><h3>Objek Pekerjaan</h3><button className="wf-button" disabled={busy} type="button" onClick={()=>setRevision(v=>v+1)}>Muat ulang</button></div><div className="wf-body">
 {error&&<p role="alert" className="wf-callout warn">{error}</p>}{message&&<p role="status" className="wf-callout">{message}</p>}
 {!snapshot&&!error&&<p className="wf-note">Memuat objek pekerjaan…</p>}{snapshot?.enabled===false&&<p className="wf-note">Pengelolaan objek pekerjaan belum diaktifkan.</p>}
 {data&&<><p className="wf-note">Referensi internal berdasarkan dokumen pekerjaan. ID internal bukan kode resmi DJBM.</p>
 {data.objects.length?<div className="wf-table"><table><thead><tr><th>Lokasi</th><th>Objek</th><th>Sumber</th><th>Status</th>{canAssign&&<th>Aksi</th>}</tr></thead><tbody>{data.objects.map(o=>{const l=data.locations.find(l=>l.lokasi_id===o.lokasi_id);return <tr key={o.objek_id}><td>{l?workLocationLabel(l):`#${o.lokasi_id}`}</td><td>{workObjectLabel(o)}</td><td>{o.referensi_sumber}</td><td>{o.aktif?'Aktif':'Nonaktif'}{o.linked?' · Digunakan':''}</td>{canAssign&&<td><button className="wf-button" type="button" disabled={busy||!l?.selectable} onClick={()=>{setLocation(String(o.lokasi_id));setEditing(o);setDraft({referensi_objek:o.referensi_objek,referensi_sumber:o.referensi_sumber,varian:o.varian,aktif:o.aktif});}}>Ubah</button></td>}</tr>;})}</tbody></table></div>:<p className="wf-note">Belum ada referensi objek.</p>}
 {canAssign&&data.scope_version!==null&&data.locations.some(l=>l.selectable)&&<form onSubmit={save}><div className="wf-fields"><label className="wf-field">Lokasi<select value={location} disabled={busy||!!editing} required onChange={e=>{setLocation(e.target.value);clear();}}><option value="">Pilih lokasi</option>{data.locations.filter(l=>l.selectable).map(l=><option key={l.lokasi_id} value={l.lokasi_id}>{workLocationLabel(l)}</option>)}</select></label>
 {rule&&<><label className="wf-field">{rule.label}<input required maxLength={255} value={draft.referensi_objek} disabled={busy||!!editing?.linked} onChange={e=>setDraft(v=>({...v,referensi_objek:e.target.value}))}/></label><label className="wf-field">Sumber referensi<input required maxLength={1000} value={draft.referensi_sumber} disabled={busy||!!editing?.linked} onChange={e=>setDraft(v=>({...v,referensi_sumber:e.target.value}))}/></label>{rule.variants.length>0&&<label className="wf-field">Varian<select required value={draft.varian??''} disabled={busy||!!editing?.linked} onChange={e=>setDraft(v=>({...v,varian:e.target.value||null}))}><option value="">Pilih varian</option>{rule.variants.map(v=><option key={v}>{v}</option>)}</select></label>}<label><input type="checkbox" checked={draft.aktif} disabled={busy} onChange={e=>setDraft(v=>({...v,aktif:e.target.checked}))}/> Aktif</label></>}
 </div><div className="wf-toolbar"><button type="submit" className="wf-button primary" disabled={busy||!rule}>{busy?'Menyimpan…':editing?'Simpan perubahan':'Tambah objek'}</button>{editing&&<button type="button" className="wf-button" disabled={busy} onClick={clear}>Batal</button>}</div></form>}</>}
 </div></section>;
}
