import {InlineItemEvidence} from './InlineItemEvidence';
import {preparationSupportingTargets} from './preparationEvidencePolicy';
import {useState} from 'react';
import type {OperationalWorkflowState} from './model';
import {PREPARATION_CHANGED, savePreparationItemNote, serverDocumentTarget} from '../pages/serverPreparation';
import {ServerStage0Documents} from './ServerStage0Documents';
import './preparationItemRows.css';
type Group = 'sourceReviews' | 'fieldPlan' | 'coordination' | 'documents';
export function PreparationItemRows({state, group, items, editable, onToggle}: {state: OperationalWorkflowState; group: Group; items: readonly string[]; editable: boolean; onToggle?: (label: string, checked: boolean) => void}) {
  const [drafts, setDrafts] = useState<Record<string,string>>({});
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState('');
  const meta = state.serverPreparation;
  async function save(key: string, text: string) {
    setBusy(true); setNotice('');
    try {
      await savePreparationItemNote(state,key,text);
      setNotice('Catatan tersimpan.');
      setDrafts(old=>{const next={...old};delete next[key];return next;});
      window.dispatchEvent(new Event(PREPARATION_CHANGED));
    } catch(error) { setNotice(error instanceof Error ? error.message : 'Catatan gagal disimpan.'); }
    finally { setBusy(false); }
  }
  return <div className="stage0-item-table">
    <div className="stage0-item-head"><span>Checklist</span><span>Catatan</span><span>Lampiran</span></div>
    {items.map(label=>{
      const key = `${group}:${label}`;
      const target = group === 'documents' ? serverDocumentTarget(label) : null;
      const supporting = preparationSupportingTargets(group,label);
      const linked = target ? !!meta?.evidence[target.kode]?.documentId : false;
      const checked = !!state.project.preparation[group][label];
      const note = meta?.answers?.[key]?.note ?? '';
      const text = drafts[key] ?? note;
      return <div className="stage0-item-row" key={key}>
        <label className="stage0-item-check"><input type="checkbox" checked={checked} disabled={!editable || busy || !meta?.itemIds[key] || (!!target && !linked)} onChange={e=>onToggle?.(label,e.target.checked)}/><span>{label}</span></label>
        <div className="stage0-item-note">{editable ? <><textarea aria-label={`Catatan ${label}`} rows={1} maxLength={2000} placeholder="Tulis catatan..." value={text} disabled={busy || !meta?.itemIds[key]} onChange={e=>setDrafts(old=>({...old,[key]:e.target.value}))}/>{text!==note && <button type="button" className="wf-button" disabled={busy} onClick={()=>void save(key,text)}>Simpan catatan</button>}</> : <span>{note || '—'}</span>}</div>
        <div>{target && <ServerStage0Documents state={state} categories={[label]} editable={editable && !busy && !!meta?.evidence[target.kode]} inline/>}{supporting.map(artifact=><div key={artifact.id} className="stage0-supporting-evidence">{artifact.label!==label&&<strong>{artifact.label}</strong>}<InlineItemEvidence scope={`${state.project.id}:stage0:preparation-support`} target={artifact} editable={editable&&!busy&&!!meta?.itemIds[key]}/></div>)}{!target&&!supporting.length&&<span className="stage0-item-muted">—</span>}</div>
      </div>;
    })}
    {notice && <p role="status">{notice}</p>}
  </div>;
}
