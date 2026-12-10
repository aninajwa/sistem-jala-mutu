import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { FileText } from 'lucide-react';
import { apiRequest } from '../auth/client';
import { PREPARATION_CHANGED } from './serverPreparation';
import { contractForm, contractPayload, parseContractDetails, sameContractValues, type ContractDetails, type ContractForm } from './serverContractDetails';

export function PackageContractPanel({ packageId, canEdit }: { packageId: string; canEdit: boolean }) {
  const [snapshot, setSnapshot] = useState<ContractDetails | null>(null);
  const [form, setForm] = useState<ContractForm>({ start: '', end: '', days: '' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);
  const mounted = useRef(false);
  const submitting = useRef(false);
  const path = `/paket/${encodeURIComponent(packageId)}`;
  const read = useCallback(async (signal?: AbortSignal) => parseContractDetails(await apiRequest<unknown>(path, { signal }), Number(packageId)), [path, packageId]);
  const accept = (data: ContractDetails) => { setSnapshot(data); setForm(contractForm(data)); };
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setSnapshot(null); setError('');
    void read(controller.signal).then(data => { if (!controller.signal.aborted) accept(data); })
      .catch(cause => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Informasi kontrak gagal dimuat.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [read, reload]);
  const editable = !!snapshot && canEdit && snapshot.editableCapability && snapshot.status === 'DRAFT';
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!snapshot || !editable || loading || submitting.current) return;
    let payload: ReturnType<typeof contractPayload>;
    try { payload = contractPayload(snapshot, form); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Informasi kontrak tidak valid.'); return; }
    if (sameContractValues(payload, snapshot)) { setError(''); setNotice('Tidak ada perubahan.'); return; }
    submitting.current = true; setSaving(true); setError(''); setNotice('');
    try {
      await apiRequest(path, { method: 'PATCH', body: JSON.stringify(payload) });
      const fresh = await read();
      if (!sameContractValues(fresh, payload)) throw new Error('Perubahan belum dapat dikonfirmasi pada pembacaan ulang.');
      if (mounted.current) { accept(fresh); setNotice('Informasi kontrak tersimpan.'); window.dispatchEvent(new Event(PREPARATION_CHANGED)); }
    } catch (cause) {
      if (mounted.current) {
        // A request may have committed before its response was lost; never retry PATCH automatically.
        setSnapshot(null);
        setError(`${cause instanceof Error ? cause.message : 'Penyimpanan gagal.'} Muat ulang sebelum mengubah kembali.`);
        window.dispatchEvent(new Event(PREPARATION_CHANGED));
      }
    } finally { submitting.current = false; if (mounted.current) setSaving(false); }
  };
  return <section className="wf-panel" aria-label="Informasi kontrak" data-testid="package-contract-details">
    <div className="wf-panel-head"><h3><FileText size={14}/> Informasi Kontrak</h3><button type="button" className="wf-button" disabled={loading || saving} onClick={() => { setNotice(''); setReload(n => n + 1); }}>Muat ulang</button></div>
    <div className="wf-body" aria-busy={loading || saving}>
      {loading && <p role="status" className="wf-note">Memuat informasi kontrak…</p>}
      {error && <p role="alert" className="wf-callout warn">{error}</p>}
      {notice && <p role="status" className="wf-callout">{notice}</p>}
      {snapshot && <form onSubmit={save}>
        <div className="wf-fields">
          <label className="wf-field">Tanggal SPMK<input type="date" value={form.start} disabled={!editable || saving} onChange={e => setForm(f => ({...f, start: e.target.value}))}/></label>
          <label className="wf-field">Durasi (hari kalender)<input type="number" min="1" max="2147483647" step="1" value={form.days} placeholder={snapshot.editableCapability ? 'Belum tercatat' : 'Belum tersedia'} disabled={!editable || saving} onChange={e => setForm(f => ({...f, days: e.target.value}))}/></label>
          <label className="wf-field">Tanggal selesai kontrak<input type="date" value={form.end} disabled={!editable || saving} onChange={e => setForm(f => ({...f, end: e.target.value}))}/></label>
        </div>
        <p className="wf-note">Tanggal dan durasi mengikuti dokumen kontrak. Jadwal survei dan termin diperiksa secara terpisah.</p>
        {editable ? <button type="submit" className="wf-button primary" disabled={saving}>{saving ? 'Menyimpan…' : 'Simpan informasi kontrak'}</button> : <p className="wf-note">{!snapshot.editableCapability ? 'Penyimpanan durasi kontrak belum tersedia pada server ini.' : 'Informasi kontrak hanya dapat diubah oleh Penyedia pada persiapan yang masih dapat diedit.'}</p>}
      </form>}
    </div>
  </section>;
}
