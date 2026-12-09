import {useEffect,useRef,useState} from 'react';
import {demoActions,requiresActionReference,type DemoActor,type DemoAction,type DemoCase} from '../../workflow/notifications/demoOverdueWorkflow';
const labels:Record<DemoAction,string>={submit:'Ajukan usulan',approve:'Setujui',return:'Kembalikan',execute:'Serahkan hasil','verify-pass':'Verifikasi lulus','verify-fail':'Verifikasi gagal',close:'Tutup kasus'};
const field:Record<DemoAction,string>={submit:'Usulan tindakan',approve:'Catatan persetujuan',return:'Alasan pengembalian',execute:'Hasil tindakan', 'verify-pass':'Hasil pemeriksaan','verify-fail':'Alasan verifikasi gagal',close:'Catatan penutupan'};
export default function OverdueCaseRecord({item,actor,advance,selected}:{item:DemoCase;actor:DemoActor;advance:(id:string,action:DemoAction,note:string,reference?:string)=>void;selected:boolean}){
 const [action,setAction]=useState<DemoAction|null>(null),[note,setNote]=useState(''),[error,setError]=useState(''),[reference,setReference]=useState('');
 const allowed=demoActions(item,actor);
 const record=useRef<HTMLElement>(null);
 useEffect(()=>{if(selected){record.current?.focus();record.current?.scrollIntoView({block:"nearest"});}},[selected]);
 return <section ref={record} className="corr-panel" aria-label={item.title} tabIndex={selected?0:undefined}>
  <h3>{item.title}</h3><p>{item.packageId} · {item.status}</p><p>Tenggat awal: {item.originalDueDate} · {item.source}</p>
  <dl><dt>Referensi jadwal</dt><dd>{item.scheduleReference}</dd><dt>Referensi tindak lanjut</dt><dd>{item.followUpReference}</dd></dl>
  <div className="corr-row-actions">{allowed.map(a=><button type="button" className="wf-button" key={a} onClick={()=>{setAction(a);setNote('');setReference('');setError('');}}>{labels[a]}</button>)}</div>
  {action&&allowed.includes(action)&&<form onSubmit={e=>{e.preventDefault();try{advance(item.id,action,note,reference);setAction(null);setNote('');setReference('');setError('');}catch{setError('Tindakan tidak dapat disimpan. Periksa status kasus.');}}}>
   <label>{field[action]}<textarea required value={note} onChange={e=>setNote(e.target.value)}/></label>{requiresActionReference(action)&&<label>Referensi bukti<input required value={reference} onChange={e=>setReference(e.target.value)}/></label>}<div className="corr-row-actions"><button type="button" className="wf-button" onClick={()=>setAction(null)}>Batal</button><button type="submit" className="wf-button" disabled={!note.trim()||(requiresActionReference(action)&&!reference.trim())}>Simpan</button></div>
  </form>}
  {error&&<p role="alert">{error}</p>}
  {!!item.history?.length&&<details><summary>Riwayat tindakan</summary>{item.history.map((h,i)=><p key={i}>{h.actor} · {labels[h.action]} · {h.note} · <time dateTime={h.at}>{new Date(h.at).toLocaleString("id-ID",{timeZone:"Asia/Jakarta"})} WIB</time>{h.reference&&<> · Referensi: {h.reference}</>}</p>)}</details>}
 </section>;
}
