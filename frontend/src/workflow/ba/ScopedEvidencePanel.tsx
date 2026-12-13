import { AcceptanceRecordPicker } from './AcceptanceRecordPicker';
import { acceptanceRecordCandidates, describeAcceptanceRecord } from './acceptanceRecordSelection';
import { scopedSourceRecords } from './scopedSource';
import { scopedVolumeErrors } from './scopedVolume';
import { downloadLocalFile } from '../repository/attachmentRepository';
import {scopedVolumeRules} from './scopedVolume';
import {useEffect,useState} from 'react';
import type {OperationalWorkflowState,SurveyType} from '../model';
import {scopedEvidenceFor,scopedEvidenceHistory,type ScopedEvidenceInput} from './scopedEvidence';
import {acceptanceScopes,type AcceptanceScope,type BaIdentity} from './documentIdentity';
export function ScopedEvidencePanel({state,kind,onSave,onOpen,editable:canEdit,draftOnly=false}:{editable?:boolean;draftOnly?:boolean;state:OperationalWorkflowState;kind:'bertahap'|'penerimaan';onSave:(input:ScopedEvidenceInput)=>void;onOpen:(identity:BaIdentity)=>void}){
 const [survey,setSurvey]=useState<SurveyType>(state.project.surveyTypes[0]??'IRI');
 const [scope,setScope]=useState<AcceptanceScope>('T1');
 const [reference,setReference]=useState(''),[recordIds,setIds]=useState<string[]>([]),[volume,setVolume]=useState(''),[bridgeLength,setBridgeLength]=useState(''),[decision,setDecision]=useState<''|'Sesuai'|'Temuan'>(''),[note,setNote]=useState('');
 const rows=(state.baScopedEvidence??[]).filter(x=>x.identity.kind===kind&&x.identity.packageId===state.project.id);
 const [correction,setCorrection]=useState<{identity:BaIdentity;revision:number}|undefined>(),[reason,setReason]=useState('');
 useEffect(()=>{if(correction&&scopedEvidenceHistory(state,correction.identity).length>correction.revision){setCorrection(undefined);setReference('');setIds([]);setVolume('');setBridgeLength('');setDecision('');setNote('');setReason('');}},[state.baScopedEvidence,correction]);
 const records=state.dailyRecords.filter(r=>r.surveyType===survey&&r.state==='Tercatat'&&state.project.routes.includes(r.road));
 const editable=state.role==='PIC Balai / Pengguna Jasa' && (canEdit ?? true);
 const candidates=kind==='penerimaan'?acceptanceRecordCandidates(state,survey):records;
 const identity:BaIdentity=correction?.identity??{packageId:state.project.id,kind,period:0,survey,auditLevel:1,...(kind==='bertahap'?{activityRef:reference.trim()}:{acceptanceScope:scope})};
 const input: ScopedEvidenceInput = {
  identity, reference: reference.trim(), recordIds, note,
  volume: kind==='penerimaan'?volume.trim():'',
  unit: kind==='penerimaan'?scopedVolumeRules[survey]?.unit??'':'',
  ...(correction?{supersedesRevision:correction.revision,correctionReason:reason}:{}),
  ...(kind==='bertahap'&&decision?{decision}:{}),
  ...(kind==='penerimaan'&&survey==='Jembatan'?{bridgeLength:bridgeLength.trim()}:{}),
 };
 const problems = recordIds.length && reference.trim()
  ? [...scopedSourceRecords(state,identity,input).errors,...(kind==='penerimaan'?scopedVolumeErrors(input):[])] : [];
 function save() {
  if (!editable || problems.length || !recordIds.length || !reference.trim() || !note.trim()) return;
  if (!draftOnly) { onSave(input); return; }
  const selected = candidates.filter(record=>recordIds.includes(record.id));
  const dates = selected.map(record=>record.date).sort();
  const roads = [...new Set(selected.map(record=>record.road))].sort();
  const withObject = selected.filter(record=>record.objectId !== undefined).length;
  const at = new Date().toISOString();
  const label = kind==='bertahap'?'Pemeriksaan V&V bertahap':scope==='final'?'Penerimaan akhir':`Penerimaan parsial terkait ${scope}`;
  const name = `Draf-cakupan-${kind==='bertahap'?'bertahap':scope}-${at.replace(/[:.]/g,'-')}.txt`;
  const text = [
   'DRAF BUKTI CAKUPAN — belum dicatat pada server',
   `Paket: ${state.project.packageName} (${state.project.id})`,
   `Lingkup: ${label} · ${survey}`,
   `Waktu ekspor (UTC): ${at}`,
   `Referensi: ${input.reference}`,
   ...(kind==='penerimaan' ? [`Volume yang diusulkan: ${input.volume} ${input.unit}`] : [`Hasil yang diusulkan: ${decision}`]),
   ...(input.bridgeLength ? [`Total panjang jembatan (m): ${input.bridgeLength}`] : []),
   `Ruas terpilih: ${roads.join(', ')}`,
   `Rekaman dengan ID objek: ${withObject}/${selected.length}`,
   `Periode rekaman terpilih: ${dates[0]} s.d. ${dates.at(-1)}`,
   `Catatan: ${note.trim()}`, '', 'Rekaman sumber:', ...selected.map(describeAcceptanceRecord),
  ].join('\n');
  downloadLocalFile({ name, savedAt: at, file: new File([text],name,{type:'text/plain;charset=utf-8'}) });
 }
 return <section className="wf-panel"><div className="wf-panel-head"><h3>{kind==='bertahap'?'Bukti kegiatan pemeriksaan':'Bukti cakupan penerimaan'}</h3></div><div className="wf-body">
 {draftOnly&&editable&&<p className="wf-note">Gunakan draf unduhan untuk menelaah cakupan. Pencatatan bukti cakupan dan riwayat resmi menunggu dukungan server.</p>}
 {rows.length===0&&<p>Belum ada bukti tercatat.</p>}{rows.map(row=><div className="wf-row" key={`${JSON.stringify(row.identity)}:${row.supersedesRevision??0}`}><span><strong>{row.reference} · {row.identity.survey}</strong><small>{row.identity.acceptanceScope??row.identity.activityRef} · {row.records.length} rekaman{row.volume?` · ${row.volume} ${row.unit}`:''}</small><small>Versi bukti {(row.supersedesRevision??0)+1}{scopedEvidenceFor(state,row.identity)===row?" · Aktif":" · Riwayat"}{row.correctionReason?` · ${row.correctionReason}`:""}</small><small>{row.decision?`${row.decision} · `:''}{row.note}</small>{kind==='penerimaan'&&row.records.length>0&&<small>Ruas: {[...new Set(row.records.map(r=>r.road))].join(', ')} · Periode: {[...row.records.map(r=>r.date)].sort()[0]} s.d. {[...row.records.map(r=>r.date)].sort().at(-1)}</small>}</span>{scopedEvidenceFor(state,row.identity)===row&&<><button type="button" className="wf-button" onClick={()=>onOpen(row.identity)}>Lihat BA</button>{editable&&!draftOnly&&<button type="button" className="wf-button" onClick={()=>{setCorrection({identity:row.identity,revision:scopedEvidenceHistory(state,row.identity).length});setSurvey(row.identity.survey as SurveyType);setScope(row.identity.acceptanceScope??'T1');setReference(row.reference);setIds(row.recordIds.filter(id=>state.dailyRecords.some(r=>r.id===id&&r.state==='Tercatat'&&r.surveyType===row.identity.survey&&state.project.routes.includes(r.road))));setVolume(row.volume);setBridgeLength(row.bridgeLength??'');setDecision(row.decision??'');setNote(row.note);setReason('');}}>Koreksi bukti</button>}</>}</div>)}
 {editable&&<details open={correction?true:undefined}><summary>{correction?'Koreksi bukti':draftOnly?'Siapkan draf cakupan':'Catat bukti baru'}</summary>{correction&&<div className="wf-fields"><label className="wf-field">Alasan koreksi<textarea value={reason} onChange={e=>setReason(e.target.value)}/></label><button type="button" className="wf-button" onClick={()=>{setCorrection(undefined);setReference('');setIds([]);setVolume('');setBridgeLength('');setDecision('');setNote('');setReason('');}}>Batal koreksi</button></div>}<div className="wf-fields"><label className="wf-field">Jenis survei<select disabled={!!correction} value={survey} onChange={e=>{setSurvey(e.target.value as SurveyType);setIds([]);}}>{state.project.surveyTypes.map(t=><option key={t}>{t}</option>)}</select></label>{kind==='penerimaan'&&<label className="wf-field">Cakupan<select disabled={!!correction} value={scope} onChange={e=>setScope(e.target.value as AcceptanceScope)}>{acceptanceScopes.map(t=><option key={t} value={t}>{t==='final'?'Penerimaan akhir':`Parsial terkait ${t}`}</option>)}</select></label>}<label className="wf-field">{kind==='bertahap'?'Kode kegiatan (huruf, angka, garis bawah)':'Referensi bukti penerimaan'}<input readOnly={!!correction} value={reference} onChange={e=>setReference(e.target.value)}/></label>{kind==='penerimaan'&&<><label className="wf-field">{draftOnly?'Volume yang diusulkan':'Volume diterima'}<input value={volume} onChange={e=>setVolume(e.target.value)}/></label><label className="wf-field">Satuan<input readOnly value={scopedVolumeRules[survey]?.unit??''}/></label>{survey==='Jembatan'&&<label className="wf-field">Total panjang diterima (m)<input value={bridgeLength} onChange={e=>setBridgeLength(e.target.value)}/></label>}</>}{kind==='bertahap'&&<label className="wf-field">Hasil pemeriksaan kegiatan<select value={decision} onChange={e=>setDecision(e.target.value as ''|'Sesuai'|'Temuan')}><option value="">Pilih hasil pemeriksaan</option><option>Sesuai</option><option>Temuan</option></select></label>}<label className="wf-field">Catatan cakupan dan hasil pemeriksaan<textarea value={note} onChange={e=>setNote(e.target.value)}/></label></div><p>Pilih rekaman sumber yang tercakup.</p>
 {kind==='penerimaan'?<AcceptanceRecordPicker key={survey} records={candidates} selected={recordIds} onSelect={(id,checked)=>setIds(old=>checked?[...old,id]:old.filter(item=>item!==id))}/>:
 records.map(r=><label key={r.id} className="wf-row"><input type="checkbox" checked={recordIds.includes(r.id)} onChange={e=>setIds(old=>e.target.checked?[...old,r.id]:old.filter(id=>id!==r.id))}/>{r.road} · {r.date} · {r.id}</label>)}
 {!!problems.length&&<p role="status">{problems.join(' ')}</p>}
 <button type="button" className="wf-button" disabled={!!problems.length||!recordIds.length||!reference.trim()||!note.trim()||(kind==='bertahap'&&!decision)||!!correction&&!reason.trim()} onClick={save}>{correction?'Simpan koreksi bukti':draftOnly?'Unduh draf cakupan':'Simpan bukti'}</button></details>}
 </div></section>;
}
