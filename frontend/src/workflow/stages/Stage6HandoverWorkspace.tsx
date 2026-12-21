import { MutationOutcomeUnknown } from '../../auth/client';
import { auditLevelPassed } from '../auditCompletion';
import { useEffect, useRef, useState } from 'react';
import { HANDOVER_CHANGED, readHandovers, writeHandovers } from '../stage6HandoverStore';
import { serverAttachmentsOn } from '../repository/serverAttachments';
import { stage6HandoverKey, submissionProblems, canSubmitHandover, canReviewHandover, applyHandoverSubmission, applyHandoverReview, type HandoverRecord } from '../stage6Handover';
import type { OperationalWorkflowState, SurveyType } from '../model';

type Props = {state: OperationalWorkflowState; onNavigate: (route: string) => void; mode: 'provider' | 'balai'; editable: boolean};
export function Stage6HandoverWorkspace({state,onNavigate,mode,editable}:Props){
  const key=stage6HandoverKey(state.project.id), pkg=state.project.id;
  const [items,setItems]=useState<HandoverRecord[]>(()=>readHandovers(pkg));
  const [survey,setSurvey]=useState<SurveyType>(state.project.surveyTypes[0] ?? 'IRI');
  const [scope,setScope]=useState('');
  const [evidence,setEvidence]=useState('');
  const [reason,setReason]=useState('');
  const [selectedId,setSelectedId]=useState('');
  const saving = useRef(false);
  const [busy,setBusy] = useState(false);
  const [feedback,setFeedback]=useState('');
  useEffect(()=>{
    setItems(readHandovers(pkg));
    setSurvey(state.project.surveyTypes[0] ?? 'IRI');setScope('');setEvidence('');setReason('');setSelectedId('');setFeedback('');
    const sync=(event: StorageEvent)=>{if(event.key===key||event.key===null)setItems(readHandovers(pkg));};
    const loaded=()=>setItems(readHandovers(pkg));window.addEventListener('storage',sync);window.addEventListener(HANDOVER_CHANGED,loaded);return ()=>{window.removeEventListener('storage',sync);window.removeEventListener(HANDOVER_CHANGED,loaded);};
  },[key, state.role]);
  const records=items.filter(item=>item.packageId===state.project.id && state.project.surveyTypes.includes(item.survey));
  const matching=records.filter(r=>r.survey===survey);
  const current=matching.length===1?matching[0]:undefined;
  const ambiguous=(item:HandoverRecord)=>records.filter(r=>r.survey===item.survey||r.id===item.id).length!==1;
  const count=state.dailyRecords.filter(r=>r.surveyType===survey&&r.state==='Tercatat'&&state.project.routes.includes(r.road)).length;
  const internalAuditPassed=auditLevelPassed(state.audits, 1);
  const problems=submissionProblems(survey,scope,evidence,count,internalAuditPassed);
  if (matching.length>1 || (current && ambiguous(current))) problems.push('Riwayat penyerahan duplikat; perlu rekonsiliasi.');
  if (!state.project.surveyTypes.includes(survey)) problems.push('Jenis survei tidak termasuk lingkup paket.');
  async function persist(next: HandoverRecord[]) {
    if (!editable || saving.current) return false;
    saving.current = true;
    setBusy(true);
    setFeedback('');
    try {
      await writeHandovers(pkg, next, items);
      setItems(readHandovers(pkg));
      return true;
    } catch (error) {
      setFeedback(error instanceof MutationOutcomeUnknown ? error.message : error instanceof Error ? `Gagal menyimpan: ${error.message}` : 'Gagal menyimpan penyerahan.');
      setItems(readHandovers(pkg));
      return false;
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  function submit(){
    if(!editable || saving.current) return;
    if(!canSubmitHandover(state.role,problems,current)){setFeedback(problems.join(' · ')||'Penyerahan belum dapat diajukan.');return;}
    try {
      const next=applyHandoverSubmission({
        role:state.role, packageId:state.project.id, survey, scope, evidence,
        problems, previous:current, at:new Date().toISOString(),
        eventId:crypto.randomUUID(), recordId:crypto.randomUUID(),
      });
      const scopedItems=items.filter(item=>item.packageId===pkg);
      persist(current?scopedItems.map(item=>item.id===current.id&&item.survey===survey?next:item):[...scopedItems,next]);
    } catch(error) {setFeedback(error instanceof Error?error.message:'Pengajuan tidak dapat dicatat.');}
  }
  async function review(record:HandoverRecord, action:'Periksa'|'Kembalikan'){
    if(!editable || saving.current || ambiguous(record)||!canReviewHandover(state.role,record))return;
    const reviewNote = selectedId === record.id ? reason : '';
    if (action === 'Kembalikan' && reviewNote.trim().length < 5) { setFeedback('Alasan pengembalian wajib dijelaskan.'); return; }
    try {
      const updated=applyHandoverReview({role:state.role, record, action, reason:reviewNote, at:new Date().toISOString(), eventId:crypto.randomUUID()});
      if(await persist(items.filter(item=>item.packageId===pkg).map(item=>item.id===record.id&&item.survey===record.survey?updated:item))){setSelectedId('');setReason('');}
    } catch(error) {setFeedback(error instanceof Error?error.message:'Pemeriksaan gagal.');}
  }
  const latest=records.slice().reverse();
  return <section className="stage6-panel stage6-handover" aria-label="Penyerahan data Tahap 6">
    <div className="stage6-section-heading"><h3>{mode==='provider'?'Ajukan penyerahan data':'Penyerahan menunggu pemeriksaan'}</h3><span>{mode==='provider'?(serverAttachmentsOn()?'Tersimpan di server':'Pencatatan lokal'):'Pemeriksaan Pengguna Jasa'}</span></div>
    {mode==='provider' && editable && <div className="stage6-handover-form">
      <div className="stage6-form-grid">
        <label>Jenis survei<select value={survey} onChange={e=>{const next=e.target.value as SurveyType;const prior=records.filter(r=>r.survey===next).at(-1);setSurvey(next);setScope(prior?.scope??'');setEvidence(prior?.evidence??'');setFeedback('');}}>{state.project.surveyTypes.map(s=><option value={s} key={s}>{s}</option>)}</select></label>
        <label>Cakupan data / ruas<input value={scope} onChange={e=>setScope(e.target.value)} placeholder="Ruas, segmen, atau periode hasil survei" /></label>
      </div>
      <label>Referensi data dan bukti QA/QC<input value={evidence} onChange={e=>setEvidence(e.target.value)} placeholder="Nomor dokumen, lokasi berkas, BA audit" /></label>
      {current && <p className="stage6-handover-status">Penyerahan {survey}: <strong>{current.status}</strong> · versi {current.version}</p>}
      {problems.length>0 && <details className="stage6-inline-help"><summary>{problems.length} syarat belum lengkap</summary><ul>{problems.map(p=><li key={p}>{p}</li>)}</ul></details>}
      <div className="stage6-actions"><button type="button" className="wf-button" onClick={()=>onNavigate('/verification:Audit tingkat 1–3')}>Buka audit</button><button type="button" className="wf-button primary" disabled={busy || !canSubmitHandover(state.role,problems,current)} onClick={submit}>{current?.status==='Perlu Perbaikan'?'Ajukan ulang':'Ajukan penyerahan'}</button></div>
      <small className="stage6-inline-muted">{serverAttachmentsOn()?'Pengajuan tersimpan di server dan terlihat oleh Balai.':'Pengajuan hanya tercatat di perangkat ini. Belum terkirim ke server Balai.'}</small>
    </div>}
    {latest.length===0?<p className="stage6-empty">Belum ada penyerahan yang dicatat untuk paket ini.</p>:<div className="stage6-handover-list">{latest.map(item=><article key={item.id} className="stage6-handover-item">
      <div className="stage6-handover-item-head"><strong>{item.survey} · {item.status}</strong><span>Versi {item.version} · {new Date(item.submittedAt).toLocaleDateString('id-ID')}</span></div>
      <div className="stage6-details-grid"><div><span>Cakupan</span><strong>{item.scope}</strong></div><div><span>Bukti QA/QC</span><strong>{item.evidence}</strong></div></div>
      {ambiguous(item)&&<p className="stage6-inline-warning">Riwayat penyerahan duplikat; perlu rekonsiliasi.</p>}
      {item.status==='Perlu Perbaikan'&&<div className="stage6-inline-warning">{item.events.at(-1)?.note}</div>}
      {mode==='balai'&&editable&&!ambiguous(item)&&canReviewHandover(state.role,item)&&<div className="stage6-handover-review">
        <label>Catatan pemeriksaan (wajib jika dikembalikan)<textarea disabled={busy} value={selectedId===item.id?reason:''} onChange={e=>{setSelectedId(item.id);setReason(e.target.value);}} rows={2} placeholder="Ketidaksesuaian dan tindak lanjut" /></label>
        <div className="stage6-actions"><button type="button" className="wf-button" disabled={busy} onClick={()=>review(item,'Kembalikan')}>Kembalikan</button><button type="button" className="wf-button" disabled={busy} onClick={()=>review(item,'Periksa')}>Tandai telah diperiksa</button></div>
      </div>}
      <details className="stage6-inline-help"><summary>Riwayat ({item.events.length})</summary><ol>{item.events.map(e=><li key={e.id}>{new Date(e.at).toLocaleString('id-ID')} · {e.actor} · {e.action}{e.submissionVersion!==undefined ? ` · v${e.submissionVersion}` : ''}: {e.note}</li>)}</ol></details>
    </article>)}</div>}
    {feedback&&<p role="alert" className="stage6-error">{feedback}</p>}
    <small className="stage6-inline-muted">Pemeriksaan penyerahan bukan persetujuan akhir. Hanya Balai dapat mencatat keputusan penerimaan dan BA yang sah.</small>
  </section>;
}

/** Monitoring only; never exposes mutation controls to Directorate/Admin. */
export function Stage6HandoverStatus({packageId}:{packageId:string}){
  const key=stage6HandoverKey(packageId), pkg=packageId;
  const [items,setItems]=useState<HandoverRecord[]>(()=>readHandovers(pkg));
  useEffect(()=>{
    setItems(readHandovers(pkg));
    const sync=(event:StorageEvent)=>{if(event.key===key||event.key===null)setItems(readHandovers(pkg));};
    const loaded=()=>setItems(readHandovers(pkg));window.addEventListener('storage',sync);window.addEventListener(HANDOVER_CHANGED,loaded);return ()=>{window.removeEventListener('storage',sync);window.removeEventListener(HANDOVER_CHANGED,loaded);};
  },[key]);
  const scoped=items.filter(item=>item.packageId===packageId);
  return <div className="stage6-panel" aria-label="Penyerahan data tercatat">
    <div className="stage6-section-heading"><h3>Status penyerahan data</h3><span>{serverAttachmentsOn()?'Dari server':'Catatan lokal'}</span></div>
    {scoped.length===0?<p className="stage6-empty">Belum ada pengajuan penyerahan tercatat.</p>:
      <div className="stage6-audit-list">{scoped.map(item=><div key={item.id} className="stage6-audit-row"><div><strong>{item.survey} · {item.status}</strong><span>{item.scope}</span></div><span>Versi {item.version}</span></div>)}</div>}
  </div>;
}
