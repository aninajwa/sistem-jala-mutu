import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { MapPinned } from 'lucide-react';
import { apiRequest } from '../auth/client';
import { SurveyCsvPanel, SurveyCsvReadOnlyHistory } from '../workflow/intake/SurveyCsvPanel';
import { PREPARATION_CHANGED } from './serverPreparation';
import {
  assignmentPayload, emptyAssignment, hasAssignment, parseAssignmentOptions, parseLocationRows,
  roadChoiceLabel, surveyChoiceLabel, verifyAssignmentReceipt,
  type AssignmentOptions, type LocationRow,
} from './serverPackageLocations';

/** Server-only panel. No fake locations or implicit default semester. */
export function PackageLocationPanel({ packageId, canAssign, csvBalaiId, openEvidence, csvServerWrite=false }: { packageId: string; canAssign: boolean; csvBalaiId?: number; openEvidence?: () => void; csvServerWrite?: boolean }) {
  const [rows, setRows] = useState<LocationRow[] | null>(null);
  const [options, setOptions] = useState<AssignmentOptions | null>(null);
  const [selection, setSelection] = useState(emptyAssignment);
  const [readError, setReadError] = useState('');
  const [optionError, setOptionError] = useState('');
  const [message, setMessage] = useState('');
  const [writeError, setWriteError] = useState('');
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [reload, setReload] = useState(0);
  const mounted = useRef(false);
  const submission = useRef(false);
  const base = `/paket/${encodeURIComponent(packageId)}`;
  const loadRows = useCallback(async (signal?: AbortSignal) => {
    const result = await apiRequest<{ data: unknown }>(`${base}/lokasi-pekerjaan`, { signal });
    return parseLocationRows(result.data, Number(packageId));
  }, [base, packageId]);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    setBusy(true);
    setRows(null); setOptions(null); setReadError(''); setOptionError('');
    const read = loadRows(signal).then(data => { if (!signal.aborted) setRows(data); })
      .catch(error => { if (!signal.aborted) setReadError(error instanceof Error ? error.message : 'Lokasi pekerjaan gagal dimuat.'); });
    const choices = canAssign ? apiRequest<{ data: unknown }>(`${base}/ruas-jalan/assignment`, { signal })
      .then(result => { if (!signal.aborted) setOptions(parseAssignmentOptions(result.data, Number(packageId))); })
      .catch(error => { if (!signal.aborted) setOptionError(error instanceof Error ? error.message : 'Penetapan ruas belum tersedia.'); }) : Promise.resolve();
    void Promise.all([read, choices]).finally(() => { if (!signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [base, canAssign, loadRows, packageId, reload]);

  let payload: ReturnType<typeof assignmentPayload> | null = null;
  try { if (options) payload = assignmentPayload(options, selection); } catch { /* incomplete form */ }
  const duplicate = !!(payload && rows && hasAssignment(rows, payload));
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !rows || submission.current || !canAssign || !options || !payload || duplicate) return;
    submission.current = true;
    setSaving(true); setWriteError(''); setMessage('');
    let returnedId: number | null = null;
    try {
      const result = await apiRequest<{ data: unknown }>(`${base}/ruas-jalan/assignment`, {
        method: 'POST', body: JSON.stringify(payload),
      });
      returnedId = verifyAssignmentReceipt(result.data, Number(packageId), payload);
      const fresh = await loadRows();
      if (!fresh.some(row => row.lokasi_id === returnedId && hasAssignment([row], payload!))) {
        throw new Error('Lokasi belum terlihat pada pembacaan ulang.');
      }
      if (mounted.current) {
        setMessage('Lokasi pekerjaan berhasil ditetapkan.');
        setSelection(emptyAssignment());
      }
      // Reuse the existing package refresh path, not an optimistic local workflow write.
      if (mounted.current) window.dispatchEvent(new Event(PREPARATION_CHANGED));
    } catch (error) {
      if (mounted.current) setWriteError(`${error instanceof Error ? error.message : 'Penetapan belum dapat dikonfirmasi.'} Periksa daftar terbaru sebelum mencoba lagi.`);
      // A timed-out POST can have committed; never retry a mutation automatically.
      if (mounted.current) window.dispatchEvent(new Event(PREPARATION_CHANGED));
    } finally {
      submission.current = false;
      if (mounted.current) {
        setOptions(null); setRows(null); setBusy(true); setSaving(false);
        setReload(value => value + 1);
      }
    }
  };

  return <section className="wf-panel" aria-label="Lokasi pekerjaan" data-testid="package-locations">
    <div className="wf-panel-head"><h3><MapPinned size={14}/> Lokasi Pekerjaan</h3>
      <button className="wf-button" type="button" disabled={busy || saving} onClick={() => setReload(value => value + 1)}>Muat ulang</button>
    </div>
    <div className="wf-body" aria-busy={busy || saving}>
      {message && <p role="status" className="wf-callout">{message}</p>}
      {writeError && <p role="alert" className="wf-callout warn">{writeError}</p>}
      {readError && <p role="alert" className="wf-callout warn">{readError}</p>}
      {rows === null && !readError && <p role="status" className="wf-note">Memuat lokasi pekerjaan…</p>}
      {rows !== null && (rows.length ? <div className="wf-table" tabIndex={0} aria-label="Daftar lokasi pekerjaan">
        <table><thead><tr><th>ID lokasi</th><th>Ruas</th><th>Jenis survei</th><th>Semester</th><th>Objek tercatat</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.lokasi_id}>
          <td>#{row.lokasi_id}</td>
          <td>{[row.nomor_ruas, row.nama_ruas].filter(Boolean).join(' ') || (row.ruas_id === null ? '—' : `Ruas #${row.ruas_id}`)}</td>
          <td>{row.nama_survei || row.kode_survei || (row.jenis_survei_id === null ? '—' : `Survei #${row.jenis_survei_id}`)}</td>
          <td>{row.semester ?? '—'}</td><td>{[row.jembatan_id !== null ? `Jembatan #${row.jembatan_id}` : '', row.lereng_id !== null ? `Lereng #${row.lereng_id}` : ''].filter(Boolean).join(' · ') || 'Belum tercatat'}</td>
        </tr>)}</tbody></table>
      </div> : <p className="wf-note">Belum ada lokasi pekerjaan yang tercatat.</p>)}
      {csvBalaiId !== undefined && !busy && (rows?.some(row => row.ruas_id !== null && row.jenis_survei_id !== null) ?
        <SurveyCsvPanel serverWrite={csvServerWrite} openEvidence={openEvidence} scope={{ packageId: Number(packageId), balaiId: csvBalaiId, locations: rows }} /> :
        <><p className="wf-note">Pemeriksaan CSV memerlukan penugasan ruas dan jenis survei yang tercatat.</p><SurveyCsvReadOnlyHistory packageId={Number(packageId)}/></>)}
      {csvBalaiId===undefined && <SurveyCsvReadOnlyHistory packageId={Number(packageId)}/>}
      {canAssign && optionError && <p role="status" className="wf-note">Penetapan ruas belum dapat digunakan. {optionError}</p>}
      {canAssign && options && rows !== null && !busy && (options.scope_version === null ?
        <p className="wf-note">Tetapkan lingkup survei dalam informasi kontrak sebelum menambah ruas.</p> :
        !options.survei.length || !options.ruas_tersedia.length ? <p className="wf-note">Belum ada pilihan ruas dan jenis survei dalam lingkup paket.</p> :
        <form onSubmit={save} style={{ marginTop: 14 }}>
          <div className="wf-fields">
            <label className="wf-field">Ruas<select required value={selection.road} disabled={saving} onChange={event => setSelection(current => ({ ...current, road: event.target.value }))}>
              <option value="">Pilih ruas</option>{options.ruas_tersedia.map(road => <option key={road.ruas_id} value={road.ruas_id}>{roadChoiceLabel(road)}{options.ruas_tersedia.filter(item => roadChoiceLabel(item) === roadChoiceLabel(road)).length > 1 ? ` [#${road.ruas_id}]` : ''}</option>)}
            </select></label>
            <label className="wf-field">Jenis survei<select required value={selection.survey} disabled={saving} onChange={event => setSelection(current => ({ ...current, survey: event.target.value }))}>
              <option value="">Pilih jenis survei</option>{options.survei.map(survey => <option key={survey.jenis_survei_id} value={survey.jenis_survei_id}>{surveyChoiceLabel(survey)}{options.survei.filter(item => surveyChoiceLabel(item) === surveyChoiceLabel(survey)).length > 1 ? ` [#${survey.jenis_survei_id}]` : ''}</option>)}
            </select></label>
            <label className="wf-field">Semester<select required value={selection.semester} disabled={saving} onChange={event => setSelection(current => ({ ...current, semester: event.target.value }))}>
              <option value="">Pilih semester</option><option value="none">Tanpa semester</option>{options.semester_tersedia.map(semester => <option key={semester} value={String(semester)}>{semester}</option>)}
            </select></label>
          </div>
          {duplicate && <p className="wf-note">Ruas, jenis survei dan semester tersebut sudah ditetapkan.</p>}
          <div className="wf-toolbar" style={{ marginTop: 12 }}><button type="submit" className="wf-button primary" disabled={saving || !payload || duplicate}>{saving ? 'Menyimpan…' : 'Tetapkan ruas'}</button></div>
        </form>)}
    </div>
  </section>;
}
