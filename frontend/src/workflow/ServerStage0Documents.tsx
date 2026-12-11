import {Download, Paperclip} from 'lucide-react';
import {useEffect, useState} from 'react';
import './documents/attachmentClean.css';
import {apiBlob} from '../auth/client';
import {FileUploadButton} from './FileUploadButton';
import type {OperationalWorkflowState} from './model';
import {
  PREPARATION_CHANGED, listPreparationDocuments, serverDocumentTarget, uploadPreparationDocument,
  type ServerPreparationDocument,
} from '../pages/serverPreparation';

/** Server-mode twin of DocumentAttachments for Tahap 0: same look, files go to /paket/:id/dokumen. */
export function ServerStage0Documents({state, categories, editable, title = 'Dokumen & Lampiran', inline = false}: {
  state: OperationalWorkflowState; categories: string[]; editable: boolean; title?: string; inline?: boolean;
}) {
  const packageId = state.project.id;
  const [category, setCategory] = useState(categories[0]);
  const [documents, setDocuments] = useState<ServerPreparationDocument[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [revision, setRevision] = useState(0);
  const target = serverDocumentTarget(category);
  const linkedIds = new Set(Object.values(state.serverPreparation?.evidence ?? {}).map(slot => slot.documentId));

  useEffect(() => {
    const controller = new AbortController();
    listPreparationDocuments(packageId, controller.signal)
      .then(rows => { if (!controller.signal.aborted) setDocuments(rows); })
      .catch(error => { if (!controller.signal.aborted) setNotice(error instanceof Error ? error.message : 'Daftar dokumen gagal dimuat.'); });
    return () => controller.abort();
  }, [packageId, revision]);

  async function upload(files: File[]) {
    if (!editable || busy) return;
    if (files.length !== 1) { setNotice('Unggah satu file PDF setiap kali.'); return; }
    setBusy(true); setNotice('');
    try {
      await uploadPreparationDocument(state, category, files[0]);
      setNotice('Bukti terunggah dan checklist diperbarui.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Unggahan gagal.');
    } finally {
      setBusy(false);
      setRevision(value => value + 1);
      window.dispatchEvent(new Event(PREPARATION_CHANGED));
    }
  }

  async function download(doc: ServerPreparationDocument) {
    try {
      const blob = await apiBlob(`/paket/${packageId}/dokumen/${doc.dokumen_id}/download`);
      const url = URL.createObjectURL(blob);
      const link = Object.assign(document.createElement('a'), {href: url, download: activeFile(doc)?.nama_file ?? `${doc.judul}.pdf`});
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Dokumen gagal diunduh.');
    }
  }

  const shown = documents.filter(doc => target && doc.jenis_dokumen?.kode === target.jenis && (!inline || linkedIds.has(doc.dokumen_id)));
  return <section className={inline ? "stage0-inline-document" : "wf-panel documents-area"}>
    {!inline && <div className="wf-panel-head"><h3>{title}</h3><span>{documents.length} berkas</span></div>}
    <div className={inline ? "" : "wf-body"}>
      <div className="document-upload-flow">
        {!inline && <label className="document-category-label">Jenis dokumen<select value={category} onChange={event => setCategory(event.target.value)}>{categories.map(item => <option key={item}>{item}</option>)}</select></label>}
        {editable && target && <div className="document-upload-actions"><FileUploadButton disabled={busy} label="Pilih dan unggah PDF" inputLabel={`Unggah ${category}`} onFiles={files => void upload(files)}/></div>}
        {!target && <p className="wf-note">Jenis ini belum didukung server. Saat ini server menerima Laporan Pendahuluan dan Program Mutu.</p>}
        {editable && target && !inline && <p className="wf-note">PDF, maksimal 10 MB. Berkas disimpan di server dan ditautkan sebagai bukti checklist.</p>}
      </div>
      {target && shown.length === 0 && <p className="wf-note">Belum ada dokumen untuk kategori ini.</p>}
      {shown.map(doc => {
        const file = activeFile(doc);
        return <article className="document-file" key={doc.dokumen_id}>
          <div className="wf-row">
            <div className="document-file-info"><Paperclip size={16} aria-hidden="true"/><div><strong>{file?.nama_file ?? doc.judul}</strong><small>{file ? fileSize(file.ukuran_byte) + ' · ' : ''}Versi {doc.versi_aktif}{linkedIds.has(doc.dokumen_id) ? ' · Ditautkan ke checklist' : ''}</small></div></div>
            <div className="wf-toolbar document-file-actions"><button type="button" className="wf-button" onClick={() => void download(doc)}><Download size={14} aria-hidden="true"/> Unduh</button></div>
          </div>
        </article>;
      })}
      {notice && <p role="status">{notice}</p>}
    </div>
  </section>;
}

const activeFile = (doc: ServerPreparationDocument) => doc.dokumen_versi.find(version => version.versi_ke === doc.versi_aktif);

const fileSize = (bytes: number) => bytes < 1024 * 1024
  ? `${Math.max(1, Math.round(bytes / 1024)).toLocaleString('id-ID')} KB`
  : `${(bytes / 1024 / 1024).toLocaleString('id-ID', {maximumFractionDigits: 2})} MB`;
