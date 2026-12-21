import {InlineItemEvidence} from './InlineItemEvidence';
import {preparationSupportingTargets} from './preparationEvidencePolicy';
import {useState} from 'react';
import type {OperationalWorkflowState,PreparationAnswer} from './model';
import {preparationAnswerChoices, serverDocumentTarget} from '../pages/serverPreparation';
import {ServerStage0Documents} from './ServerStage0Documents';
import './preparationItemRows.css';
type Group = 'sourceReviews' | 'fieldPlan' | 'coordination' | 'documents';
export function PreparationItemRows({state, group, items, editable, onSave}: {state: OperationalWorkflowState; group: Group; items: readonly string[]; editable: boolean; onSave?: (label: string, answer: PreparationAnswer, note: string) => void}) {
  const [drafts, setDrafts] = useState<Record<string,{answer?:PreparationAnswer; note?:string}>>({});
  const meta = state.serverPreparation;
  return <div className="stage0-item-table">
    <div className="stage0-item-head"><span>Checklist</span><span>Catatan</span><span>Lampiran</span></div>
    {items.map(label=>{
      const key = `${group}:${label}`;
      const target = group === 'documents' ? serverDocumentTarget(label) : null;
      const supporting = preparationSupportingTargets(group,label);
      const persisted = meta?.answers?.[key];
      const draft = drafts[key];
      const answer = draft?.answer !== undefined ? draft.answer : persisted?.answer ?? null;
      const note = persisted?.note ?? '';
      const text = draft?.note ?? note;
      const changed = answer !== (persisted?.answer ?? null) || text !== note;
      const requiresReason = answer !== null && answer !== 'Ya';
      const choices = preparationAnswerChoices(state,group,label);
      const save = (value: PreparationAnswer) => onSave?.(label,value,text);
      return <div className="stage0-item-row" key={key}>
        <label className="stage0-item-check"><span>{label}</span>{editable ? <select aria-label={`Jawaban ${label}`} value={answer ?? ''} disabled={!meta?.itemIds[key]} onChange={event=>{
          const value = (event.target.value || null) as PreparationAnswer;
          setDrafts(old=>({...old,[key]:{...old[key],answer:value}}));
          if (value === null || value === 'Ya' || text.trim()) save(value);
        }}>{!choices.includes(answer)&&<option value={answer??''} disabled>{answer??'Belum diisi'}</option>}{choices.map(choice=><option key={choice??''} value={choice??''}>{choice??'Belum diisi'}</option>)}</select> : <strong>{persisted?.answer??'Belum diisi'}</strong>}</label>
        <div className="stage0-item-note">{editable ? <><textarea aria-label={`Catatan ${label}`} rows={1} maxLength={2000} placeholder={requiresReason?'Alasan wajib diisi':'Tulis catatan…'} value={text} disabled={!meta?.itemIds[key]} onChange={e=>setDrafts(old=>({...old,[key]:{...old[key],note:e.target.value}}))}/>{changed && <button type="button" className="wf-button" disabled={(requiresReason&&!text.trim())||!choices.includes(answer)} onClick={()=>save(answer)}>Simpan jawaban dan catatan</button>}</> : <span>{note || '—'}</span>}</div>
        <div>{target && <ServerStage0Documents state={state} categories={[label]} editable={editable && !!meta?.evidence[target.kode]} inline/>}{supporting.map(artifact=><div key={artifact.id} className="stage0-supporting-evidence">{artifact.label!==label&&<strong>{artifact.label}</strong>}<InlineItemEvidence scope={`${state.project.id}:stage0:preparation-support`} target={artifact} editable={editable&&!!meta?.itemIds[key]}/></div>)}{!target&&!supporting.length&&<span className="stage0-item-muted">—</span>}</div>
      </div>;
    })}
  </div>;
}
