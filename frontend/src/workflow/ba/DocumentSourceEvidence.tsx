import {AttachmentPreview} from '../AttachmentPreview';
import { scopedEvidenceFor } from './scopedEvidence';
import { baAttachmentScope } from './documentIdentity';
import { useState } from 'react';
import type { OperationalWorkflowState } from '../model';
import type { BaIdentity } from './documentRepository';
import { documentSourceSnapshot } from './documentSourceSnapshot';
import { attachmentRepository, downloadLocalFile } from '../repository/attachmentRepository';

/** Only use evidence linked to the selected document source. */
export function DocumentSourceEvidence({ state, identity }: { state: OperationalWorkflowState; identity: BaIdentity }) {
  const [notice, setNotice] = useState('');
  if (identity.activityRef !== undefined || identity.acceptanceScope !== undefined) {
    const evidence = scopedEvidenceFor(state, identity);
    return <section className="wf-panel">
      <div className="wf-panel-head"><h3>Bukti kegiatan</h3></div>
      <div className="wf-body">
        {evidence ? <>
          <p><strong>{evidence.reference}</strong> · {evidence.records.length} rekaman survei</p>
          {evidence.volume && <p>Volume: {evidence.volume} {evidence.unit}</p>}
          {evidence.note && <p>{evidence.note}</p>}
          {evidence.records.map(record => <div className="wf-row" key={record.id}><span>{record.road}<small>{record.date} · {record.id}</small></span></div>)}
        </> : <p>Belum ada bukti untuk kegiatan ini.</p>}
      </div>
    </section>;
  }
  const snapshot = documentSourceSnapshot(state, identity);
  const prefix = `${baAttachmentScope(identity)}:documents:`;
  const metadata = attachmentRepository.metadata();
  const linkedSourceKeys = Object.values({ ...snapshot.attachmentLinks.form, ...snapshot.attachmentLinks.lendutan } as Record<string, { fileKey?: string; detached?: boolean }>).filter(link => !link.detached && !!link.fileKey).map(link => link.fileKey!);
  const files = Object.entries({ ...snapshot.attachments, ...Object.fromEntries(linkedSourceKeys.map(key => [key, metadata[key]])) }).filter(([key, meta]) => !key.startsWith(prefix) && !!meta);
  const answerCount = Object.keys({ ...snapshot.answers, ...snapshot.legacyAnswers }).length;
  return <section className="wf-panel">
    <div className="wf-panel-head"><h3>Data dan bukti dari tahap asal</h3></div>
    <div className="wf-body">
      {!answerCount && !files.length ? <p>Belum ada hasil pemeriksaan atau berkas dari tahap asal.</p> : <>
        <p>{answerCount} isian pemeriksaan · {files.length} berkas</p>
        {!files.length && <p>Belum ada berkas pendukung.</p>}
        {files.map(([key, meta]) => <div className="wf-row" key={key}>
          <span>{meta!.name}<small>{key.includes(':form-') || linkedSourceKeys.includes(key) ? 'Bukti pemeriksaan' : 'Berkas tahap asal · cek kesesuaian survei'} · {Math.max(1, Math.ceil(meta!.size / 1024))} KB</small></span>
          <div className="wf-toolbar"><AttachmentPreview fileKey={key}/><button type="button" className="wf-button" onClick={async () => {
            setNotice('');
            try {
              const file = await attachmentRepository.get(key);
              if (file) downloadLocalFile(file);
              else setNotice('Berkas belum tersedia untuk diunduh.');
            } catch { setNotice('Berkas tidak dapat dibuka.'); }
          }}>Unduh</button></div>
        </div>)}
      </>}
      {notice && <p role="status">{notice}</p>}
    </div>
  </section>;
}
