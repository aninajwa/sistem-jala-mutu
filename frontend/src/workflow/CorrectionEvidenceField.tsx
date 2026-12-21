import { useEffect, useState } from 'react';
import {attachmentPlace} from './repository/serverAttachments';
import { ATTACHMENT_CHANGED, attachmentRepository, downloadLocalFile, type LocalFile } from './repository/attachmentRepository';
import { EVIDENCE_LINK_CHANGED, readEvidenceLinks, saveEvidenceLinkEdits } from './repository/evidenceLinks';
import './correctionEvidence.css';

type EvidenceFile = { key: string; name: string; size: number; record: LocalFile | null };
type Props = {
  scope: string;
  editable: boolean;
  note: string;
  onNoteChange?: (value: string) => void;
  noFile?: boolean;
  allowNoFile?: boolean;
  onNoFileChange?: (checked: boolean) => void;
  onChanged?: () => void;
};

export function CorrectionEvidenceField({scope, editable, note, onNoteChange, noFile = false, onNoFileChange, onChanged,
allowNoFile = true}: Props) {
  const [files, setFiles] = useState<EvidenceFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const prefix = `${scope}:documents:`;

  useEffect(() => {
    let live = true, generation = 0;
    const load = async () => {
      const request = ++generation;
      const links = readEvidenceLinks(scope);
      const metadata = attachmentRepository.metadata();
      const keys = [...new Set([...Object.keys(metadata).filter(key => key.startsWith(prefix)), ...Object.keys(links)])]
        .filter(key => key.startsWith(prefix) && !links[key]?.detached);
      const results = await Promise.all(keys.map(async key => {
        const fileKey = links[key]?.fileKey ?? key;
        const meta = metadata[fileKey];
        if (!meta) return null;
        const record = await attachmentRepository.get(fileKey).catch(() => null);
        return { key, name: meta.name, size: meta.size, record };
      }));
      if (live && request === generation) setFiles(results.filter((item): item is EvidenceFile => item !== null));
    };
    void load();
    const changed = () => { void load(); };
    window.addEventListener(ATTACHMENT_CHANGED, changed);
    window.addEventListener(EVIDENCE_LINK_CHANGED,changed);
    return () => { live = false; window.removeEventListener(ATTACHMENT_CHANGED, changed); window.removeEventListener(EVIDENCE_LINK_CHANGED,changed); };
  }, [scope, prefix]);

  async function upload(selected: FileList | null) {
    if (!editable || busy || !selected?.length) return;
    setBusy(true);
    try {
      const selectedFiles = Array.from(selected);
      for (const file of selectedFiles) {
        if (file.size > 25 * 1024 * 1024) throw new Error('Maksimum 25 MB per file.');
        const allowed = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
        if (!allowed.includes(file.type)) throw new Error('Gunakan PDF, JPG, PNG, atau WEBP.');
      }
      for (const file of selectedFiles) {
        const key = prefix + crypto.randomUUID();
        await attachmentRepository.put(key, file);
        await saveEvidenceLinkEdits(scope,[{key,patch:{category:'Bukti foto/video',categories:['Bukti foto/video'],status:'Tersedia'},action:'Tambahkan bukti koreksi'}]);
      }
      setNotice(`Berkas tersimpan di ${attachmentPlace()}.`);
      onChanged?.();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Berkas belum berhasil disimpan.');
    } finally { setBusy(false); }
  }

  async function detach(key: string) {
    if (!editable || busy) return;
    setBusy(true);
    try {
      await saveEvidenceLinkEdits(scope,[{key,patch:{detached:true},action:'Lepaskan bukti koreksi'}]);
      setFiles(current => current.filter(item => item.key !== key));
      onChanged?.();
    } catch(error) { setNotice(error instanceof Error?error.message:'Berkas belum berhasil dilepaskan.'); }
    finally{setBusy(false);}
  }

  return <section className="corr-evidence" aria-label="Bukti pendukung">
    <div className="corr-evidence-head"><strong>Dokumen dan foto pendukung</strong><span>{files.length} lampiran</span></div>
    <label className="corr-evidence-note-label">Keterangan bukti dan referensi sumber
      {editable
        ? <textarea value={note} onChange={e => onNoteChange?.(e.target.value)} placeholder="Jelaskan lokasi, hasil pemeriksaan, dan bukti yang mendukung tindakan" rows={3}/>
        : <p className="corr-evidence-readonly">{note || 'Belum ada catatan.'}</p>}
    </label>
    {files.length > 0 && <div className="corr-evidence-list">
      {files.map(file => <div className="corr-evidence-item" key={file.key}>
        <div className="corr-evidence-file"><strong>{file.name}</strong><small>{(file.size / 1024).toFixed(0)} KB · {file.record ? `Tersimpan di ${attachmentPlace()}` : 'Belum dapat dibuka'}</small></div>
        <div className="corr-evidence-buttons">
          <button type="button" className="wf-button" disabled={!file.record} onClick={() => { if (file.record) downloadLocalFile(file.record); }}>Unduh</button>
          {editable && <button type="button" className="wf-button" onClick={() => void detach(file.key)}>Lepaskan</button>}
        </div>
      </div>)}
    </div>}
    {editable && <div className="corr-evidence-actions">
      <label className="corr-evidence-upload">+ Unggah foto / PDF
        <input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" multiple disabled={busy || noFile} onChange={e => { void upload(e.currentTarget.files); e.currentTarget.value = ''; }}/>
      </label>
      {allowNoFile && files.length === 0 && (
  <label className="corr-evidence-no-file"><input type="checkbox" checked={noFile} onChange={e => onNoFileChange?.(e.target.checked)}/> Tanpa file pendukung — alasan wajib dicatat</label>
)}
    </div>}
    {files.length === 0 && <small className="corr-evidence-muted">{editable ? "Belum ada lampiran. Tambahkan file jika diperlukan untuk jenis tindakan ini." : "Belum ada lampiran yang tersedia pada perangkat ini."}</small>}

    {notice && <p role="status" className="corr-evidence-notice">{notice}</p>}
  </section>;
}
