import { useState } from 'react';
import { downloadLocalFile } from '../repository/attachmentRepository';
import type { OperationalWorkflowState } from '../model';
import type { TermOutput } from '../termOutputChecklist';

export function Stage6TermReviewDraft({ state, termId, output }: {
  state: OperationalWorkflowState;
  termId: string;
  output: TermOutput;
}) {
  const [decision, setDecision] = useState('');
  const [note, setNote] = useState('');
  const [evidence, setEvidence] = useState('');
  const [reviewedSource, setReviewedSource] = useState('');
  const source = JSON.stringify([output.status, output.reference]);
  const stale = !!reviewedSource && reviewedSource !== source;
  const canExport = !!decision && !!note.trim() && !!(evidence.trim() || output.reference) && !stale;
  function download() {
    if (!canExport || state.role !== 'PIC Balai / Pengguna Jasa') return;
    const at = new Date().toISOString();
    const name = `Draf-pemeriksaan-${termId}-${output.id}-${at.replace(/[:.]/g, '-')}.txt`.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
    const text = [
      'DRAF PEMERIKSAAN KELUARAN TERMIN — belum dicatat pada server',
      `Paket: ${state.project.packageName} (${state.project.id})`,
      `Termin: ${termId} · ${output.label} [${output.id}]`,
      `Waktu ekspor (UTC): ${at}`,
      `Checklist otomatis: ${output.status}`,
      `Referensi otomatis: ${output.reference || 'Belum tersedia'}`,
      `Referensi bukti yang diperiksa: ${evidence.trim() || 'Lihat referensi otomatis'}`,
      `Usulan hasil: ${decision}`,
      `Catatan: ${note.trim()}`,
    ].join('\n');
    downloadLocalFile({ name, savedAt: at, file: new File([text], name, { type: 'text/plain;charset=utf-8' }) });
  }
  if (state.role !== 'PIC Balai / Pengguna Jasa' || output.status === 'Tidak berlaku') return null;
  return <details className="stage6-inline-help">
    <summary>Draf pemeriksaan Balai</summary>
    <div className="wf-fields">
      <label className="wf-field">Usulan hasil pemeriksaan
        <select value={decision} onChange={event => { setDecision(event.target.value); setReviewedSource(source); }}>
          <option value="">Pilih hasil</option><option>Sesuai</option><option>Perlu perbaikan</option>
        </select>
      </label>
      <label className="wf-field">Referensi bukti yang diperiksa<input value={evidence} onChange={event => setEvidence(event.target.value)}/></label>
      <label className="wf-field">Catatan pemeriksaan<textarea value={note} onChange={event => setNote(event.target.value)}/></label>
    </div>
    {stale && <p role="status">Status atau referensi checklist berubah. Periksa sumber dan pilih kembali usulan hasil.</p>}
    <button type="button" className="wf-button" disabled={!canExport} onClick={download}>Unduh draf pemeriksaan</button>
  </details>;
}
