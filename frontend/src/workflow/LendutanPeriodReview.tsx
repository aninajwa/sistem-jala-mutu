import {useEffect,useState} from 'react';
import type {WorkflowRole} from './model';
import {InlineItemEvidence} from './InlineItemEvidence';
import {lendutanPeriodEvidenceTarget} from './p3PeriodicEvidence';
import {DocumentAttachments} from './DocumentAttachments';
import {readLendutanPeriod,saveLendutanPeriod,lendutanSampling,INTERNAL_PARAMETERS,JOINT_PARAMETERS} from './repository/lendutanPeriod';
export function LendutanPeriodReview({scope,phase,role,onChanged,readOnly=false}:{scope:string;phase:'internal'|'periodic14';role:WorkflowRole;onChanged:()=>void;readOnly?:boolean}){
 const [revision,refresh]=useState(0),[notice,setNotice]=useState('');
 useEffect(()=>{const update=()=>refresh(v=>v+1);window.addEventListener('jala-evidence-link-changed',update);return()=>window.removeEventListener('jala-evidence-link-changed',update);},[scope,phase]);
 const record=readLendutanPeriod(scope,phase),values=record.values,owner=phase==='internal'?'Penyedia Jasa / Ketua Tim':'PIC Balai / Pengguna Jasa',editable=!readOnly&&role===owner;
 const parameters=phase==='internal'?INTERNAL_PARAMETERS:JOINT_PARAMETERS;
 const sample=lendutanSampling(values.total??'',values.sample??'',values.sampleReference??'');
 function update(field:string,value:string){if(!editable)return;try{const saved=saveLendutanPeriod(scope,phase,role,field,value);refresh(revision+1);onChanged();setNotice(saved?'Menyimpan ke server...':'Draf tersimpan.');saved?.then(()=>setNotice('Tersimpan di server.'),e=>{setNotice(`Gagal menyimpan: ${e instanceof Error?e.message:String(e)}`);refresh(r=>r+1);});}catch(e){setNotice(e instanceof Error?e.message:String(e));}}
 const evidenceScope=`${scope}:lendutan-${phase}`;
 function evidence(name:string){const target=lendutanPeriodEvidenceTarget(phase,name);return target?<InlineItemEvidence scope={evidenceScope} target={target} editable={editable} onChanged={onChanged}/>:null;}
 function field(name:string,type='text'){const label:Record<string,string>={total:'Total titik dalam periode',sample:'Jumlah titik sampel',sampleReference:'Daftar / referensi titik sampel'};return <div key={name}><label className="wf-field">{label[name]??name}<input aria-label={`Lendutan ${label[name]??name}`} type={type} min={type==='number'?0:undefined} step={type==='number'?1:undefined} value={values[name]??''} disabled={!editable} onChange={e=>update(name,e.target.value)}/></label>{evidence(name)}</div>;}
 return <section className="wf-panel lendutan-period-review"><div className="wf-panel-head"><h3>Lendutan · {phase==='internal'?'V&V Internal':'V&V Bersama / 2-Mingguan'}</h3></div><div className="wf-body">
 {parameters.map(name=><details key={name} className="structured-checklist-section"><summary>{name}</summary><label className="wf-field">Hasil dan catatan<textarea rows={2} aria-label={`Lendutan ${name}`} disabled={!editable} value={values[name]??''} onChange={e=>update(name,e.target.value)}/></label>{evidence(name)}</details>)}
 {phase==='periodic14'&&<section><h4>Cakupan sampel</h4><div className="wf-fields">{field('total','number')}{field('sample','number')}{field('sampleReference')}</div><p role="status">{sample.label} · {sample.reason}</p></section>}
 <div className="wf-fields">{(phase==='internal'?['Data valid','Data tidak valid','Tindakan perbaikan','Kesimpulan','Rekomendasi']:['Kesimpulan','Rekomendasi']).map(name=>field(name))}</div>
 {notice&&<small role="status">{notice}</small>}
 <details><summary>Riwayat isian ({record.history.length})</summary><ol>{record.history.map((entry,i)=><li key={i}>{entry.at} · {entry.actor} · {entry.field}: {entry.before||'Belum diisi'} → {entry.after||'Dikosongkan'}</li>)}</ol></details>
 </div><details><summary>Dokumen pendukung umum</summary><DocumentAttachments compactPeriodic scope={`${scope}:lendutan-${phase}`} editable={editable} categories={phase==='internal'?['Daftar data valid dan tidak valid','Laporan validasi internal']:['Rekomendasi perbaikan','Laporan verifikasi bersama']} onChanged={onChanged}/></details></section>;
}
