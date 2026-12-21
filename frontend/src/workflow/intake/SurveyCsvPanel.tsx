import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { GapmanCsvReview } from './GapmanCsvReview';
import { ApiError, MutationOutcomeUnknown, apiRequest } from '../../auth/client';
import { parseWorkObjects, type WorkObjectsSnapshot } from '../../pages/serverWorkObjects';
import { checkOrSaveSurveyCsv, readImportBatches, type ImportBatch, type ImportResult } from './serverSurveyCsv';
import { gapmanCsvAdapter } from './gapmanCsv';
import { downloadCsv } from '../../lib/csv';
import {
  defaultColumnMapping, mappingProblem, maxSurveyCsvBytes, surveyCsvAdapter, surveyCsvFields, surveyCsvIssues,
  type ColumnMapping, type CsvRecord, type CsvCheck, type SurveyCsv, type SurveyScope,
} from './surveyCsv';

type Preview = { file: string; raw: string; csv: SurveyCsv; mapping: ColumnMapping };
type HistoryItem = { at: string; total: number; issues: number };

export function SurveyCsvPanel({ scope, openEvidence, serverWrite=false }: { scope: SurveyScope; openEvidence?: () => void; serverWrite?: boolean }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [gapman, setGapman] = useState<{file: string; rows: CsvRecord[]}>();
  const [objects, setObjects] = useState<WorkObjectsSnapshot>();
  const [loadingObjects, setLoadingObjects] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [checks, setChecks] = useState<CsvCheck[] | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const attempt = useRef(0);
  const [serverPanel, setServerPanel] = useState(false);
  const [batches, setBatches] = useState<ImportBatch[]>();
  const [serverError, setServerError] = useState('');
  const [serverResult, setServerResult] = useState<ImportResult>();
  const [serverBusy, setServerBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const inFlight = useRef(false);
  useEffect(()=>{
    if (!serverPanel) return;
    const controller=new AbortController();
    setBatches(undefined);
    setServerError('');
    void readImportBatches(scope.packageId,controller.signal)
      .then(data=>{if(!controller.signal.aborted)setBatches(data);})
      .catch(error=>{if(!controller.signal.aborted)setServerError(error instanceof ApiError && error.status===503&&error.message==='Impor CSV belum diaktifkan'
        ? 'Impor resmi belum diaktifkan. Pemeriksaan lokal tetap tersedia.'
        : error instanceof Error?error.message:'Riwayat impor gagal dimuat.');});
    return ()=>controller.abort();
  },[serverPanel,scope.packageId,refresh]);

  async function checkServer(save:boolean) {
    if (!serverWrite || !preview || !batches || inFlight.current || (save && (!serverResult || serverResult.disimpan || serverResult.jumlah_bermasalah))) return;
    inFlight.current=true; setServerBusy(true); setServerError('');
    try {
      const result=await checkOrSaveSurveyCsv(scope.packageId,preview.file,preview.raw,preview.mapping,save);
      setServerResult(result);
      if(result.disimpan){
        const history=await readImportBatches(scope.packageId);
        setBatches(history);
        if(!history.some(batch=>batch.impor_id===result.impor_id))setServerError('Server melaporkan impor tersimpan. Batch belum terlihat pada pembacaan ulang.');
      }
    } catch(error) {
      setServerResult(undefined);
      setServerError(error instanceof Error?error.message:'Hasil impor gagal diperiksa.');
      if(error instanceof MutationOutcomeUnknown){
        setBatches(undefined);
        try {setBatches(await readImportBatches(scope.packageId));} catch { /* keep import disabled until history can be read */ }
      }
    } finally {inFlight.current=false; setServerBusy(false);}
  }

  const selectFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    const current = ++attempt.current;
    setPreview(null);
    setGapman(undefined);
    setConfirmed(false);
    setChecks(null);
    setServerResult(undefined);
    setError('');
    setReading(Boolean(file));
    if (!file) return;
    try {
      if (!/\.csv$/i.test(file.name) || file.size > maxSurveyCsvBytes) throw new Error('Pilih berkas .csv berukuran maksimal 2 MB.');
      const bytes = await file.arrayBuffer();
      if (current !== attempt.current) return;
      let text: string;
      try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
      catch { throw new Error('Simpan berkas dalam format CSV UTF-8, lalu pilih kembali.'); }
      if (gapmanCsvAdapter.matches(text)) {
        setGapman({file: file.name, rows: gapmanCsvAdapter.parse(text)});
        return;
      }
      const csv = surveyCsvAdapter.parse(text);
      setPreview({ file: file.name, raw: text, csv, mapping: defaultColumnMapping(csv.headers) });
    } catch (failure) {
      if (current === attempt.current) setError(failure instanceof Error ? failure.message : 'Berkas tidak dapat dibaca.');
    } finally {
      if (current === attempt.current) setReading(false);
    }
  };

  const needsObjects = (preview?.mapping.object ?? -1) >= 0;
  useEffect(() => {
    if (!needsObjects) return;
    const controller = new AbortController();
    const { signal } = controller;
    setObjects(undefined);
    setLoadingObjects(true);
    void apiRequest<unknown>(`/paket/${scope.packageId}/objek-pekerjaan`, { signal })
      .then(value => { if (!signal.aborted) setObjects(parseWorkObjects(value, scope.packageId)); })
      .catch(() => { if (!signal.aborted) setObjects(undefined); })
      .finally(() => { if (!signal.aborted) setLoadingObjects(false); });
    return () => controller.abort();
  }, [scope.packageId, needsObjects]);

  const problem = preview ? mappingProblem(preview.mapping, preview.csv.headers.length) : '';
  const flaggedRows = checks?.filter(row => row.issues.length) ?? [];
  const issueCount = flaggedRows.length;
  const visibleRows = (issueCount ? flaggedRows : checks ?? preview?.csv.records ?? []).slice(0, 10);

  const validate = () => {
    if (!preview || problem) return;
    const result = surveyCsvAdapter.validate(preview.csv, preview.mapping, {...scope, objects});
    setChecks(result);
    setConfirmed(false);
    setHistory(previous => [{
      at: new Intl.DateTimeFormat('id-ID', { timeStyle: 'medium' }).format(new Date()),
      total: result.length, issues: result.filter(row => row.issues.length).length,
    }, ...previous].slice(0, 10));
  };

  return <details className="wf-note" data-testid="survey-csv-panel">
    <summary>Periksa cakupan dari CSV</summary>
    <div className="wf-body">
      <p className="wf-note">Cocokkan identitas di berkas dengan penugasan paket dan lokasi tercatat. Pemeriksaan ini berlangsung di halaman ini. Berkas dan hasil tidak dikirim ke server.</p>
      <p className="wf-note">ID paket {scope.packageId} · ID Balai {scope.balaiId}. Siapkan kolom ID paket, Balai, ruas dan jenis survei. Gunakan ID dari daftar resmi.</p>
      <details>
        <summary>Lihat ID ruas dan jenis survei yang ditugaskan</summary>
        <div className="wf-table" tabIndex={0} aria-label="Identitas lokasi yang ditugaskan">
          <table><thead><tr><th>ID ruas</th><th>Ruas</th><th>ID jenis survei</th><th>Survei</th><th>Semester</th></tr></thead>
            <tbody>{scope.locations.filter(row => row.ruas_id !== null && row.jenis_survei_id !== null).map(row => <tr key={row.lokasi_id}>
              <td>{row.ruas_id}</td><td>{[row.nomor_ruas, row.nama_ruas].filter(Boolean).join(' ') || '—'}</td>
              <td>{row.jenis_survei_id}</td><td>{row.nama_survei || row.kode_survei || '—'}</td><td>{row.semester ?? '—'}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </details>
      <label className="wf-field">Berkas CSV UTF-8<input type="file" accept=".csv,text/csv" disabled={serverBusy} onChange={selectFile}/></label>
      {reading && <p role="status">Membaca berkas…</p>}
      {error && <p role="alert" className="wf-callout warn">{error}</p>}
      {gapman && <><p>{gapman.file}</p><GapmanCsvReview scope={scope} records={gapman.rows} openEvidence={openEvidence} /></>}
      {preview && <>
        <p className="wf-note">{preview.file} · {preview.csv.records.length} baris</p>
        <div className="wf-fields">
          {surveyCsvFields.map(([field, label]) => <label key={field} className="wf-field">{label}
            <select aria-label={label} disabled={serverBusy} value={preview.mapping[field]} onChange={event => {
              const value = Number(event.target.value);
              setPreview({ ...preview, mapping: { ...preview.mapping, [field]: value } });
              setChecks(null);
              setServerResult(undefined);
              setConfirmed(false);
            }}>
              <option value={-1}>Pilih kolom</option>
              {preview.csv.headers.map((header, index) => <option key={index} value={index}>{index + 1}. {header || 'Tanpa judul'}</option>)}
            </select>
          </label>)}
        </div>
        {needsObjects && loadingObjects && <p role="status">Memuat objek paket…</p>}
        {problem && <p className="wf-note">{problem}</p>}
        <div className="wf-toolbar">
          <button type="button" className="wf-button primary" disabled={Boolean(problem) || needsObjects && loadingObjects} onClick={validate}>Periksa CSV</button>
          {checks && issueCount === 0 && <button type="button" className="wf-button" disabled={confirmed} onClick={() => setConfirmed(true)}>Konfirmasi pemeriksaan lokal</button>}
          {confirmed && checks && <button type="button" className="wf-button" onClick={() => downloadCsv('hasil-pemeriksaan-cakupan.csv', [
            ['Status', 'Baris diperiksa', 'Baris bermasalah'], ['Dikonfirmasi lokal', String(checks.length), '0'],
          ])}>Unduh hasil pemeriksaan</button>}
          {checks && issueCount > 0 && <button type="button" className="wf-button" onClick={() => downloadCsv('masalah-cakupan-csv.csv', surveyCsvIssues(checks))}>Unduh daftar masalah</button>}
        </div>
        {confirmed && <p role="status">Pemeriksaan dikonfirmasi di halaman ini. Belum ada rekaman yang diimpor ke server.</p>}
        {checks && <p role="status" className="wf-note">{checks.length - issueCount} baris tanpa masalah identitas atau format · {issueCount} baris perlu diperiksa. Hasil ini belum menilai mutu teknis data.</p>}
        <div className="wf-table" tabIndex={0} aria-label="Pratinjau berkas CSV">
          <table>
            <caption>Pratinjau {visibleRows.length} baris {issueCount ? 'bermasalah' : 'pertama'}</caption>
            <thead><tr><th>Baris CSV</th>{surveyCsvFields.map(([field, label]) => <th key={field}>{label}</th>)}{checks && <th>Hasil cek</th>}</tr></thead>
            <tbody>{visibleRows.map(row =>
              <tr key={row.line}><td>{row.line}</td>{surveyCsvFields.map(([field]) => <td key={field}>{row.cells[preview.mapping[field]]?.slice(0, 80) || '—'}</td>)}
                {checks && <td>{checks.find(check => check.line === row.line)?.issues.join(' ') || 'Sesuai untuk pemeriksaan cakupan'}</td>}</tr>,
            )}</tbody>
          </table>
        </div>
      </>}
      <details onToggle={event=>setServerPanel(event.currentTarget.open)}>
        <summary>Impor resmi dan riwayat server</summary>
        {!batches&&!serverError&&<p role="status">Memuat riwayat impor…</p>}
        {serverError&&<p role="status">{serverError}</p>}
        <button className="wf-button" type="button" disabled={serverBusy} onClick={()=>setRefresh(n=>n+1)}>Muat ulang riwayat</button>
        {batches&&<><p>Impor menyimpan berkas sumber. Rekaman kegiatan survei dibuat melalui tahapan kerja yang berlaku.</p>
          {batches.length?<ul>{batches.map(row=><li key={row.impor_id}>Batch {row.impor_id} · {row.nama_file} · {row.jumlah_baris} baris · {row.diimpor_pada.slice(0,10)}</li>)}</ul>:<p>Belum ada batch impor pada paket ini.</p>}
          {serverWrite&&preview&&<button className="wf-button" type="button" disabled={!!problem||serverBusy} onClick={()=>void checkServer(false)}>Periksa di server</button>}
          {serverResult&&<div role="status">
            <p>{serverResult.disimpan?`Server mencatat batch ${serverResult.impor_id}.`:`Server memeriksa ${serverResult.jumlah_baris} baris; ${serverResult.jumlah_bermasalah} perlu diperbaiki.`}</p>
            {serverResult.masalah.length>0&&<><ul>{serverResult.masalah.slice(0,10).map(row=><li key={row.baris}>Baris {row.baris} · {row.masalah.join(' ')}</li>)}</ul>
              <button className="wf-button" type="button" onClick={()=>downloadCsv('masalah-impor-server.csv',[['Baris','Masalah'],...serverResult.masalah.map(row=>[String(row.baris),row.masalah.join(' ')])])}>Unduh masalah dari server</button></>}
            {!serverResult.disimpan&&serverResult.jumlah_bermasalah===0&&<button className="wf-button primary" type="button" disabled={serverBusy} onClick={()=>void checkServer(true)}>Simpan berkas sebagai batch impor</button>}
          </div>}
        </>}
      </details>
      {history.length > 0 && <details>
        <summary>Riwayat pemeriksaan selama halaman terbuka</summary>
        <ul>{history.map((item, index) => <li key={index}>{item.at} · {item.total} baris · {item.issues} perlu diperiksa</li>)}</ul>
      </details>}
    </div>
  </details>;
}


export function SurveyCsvReadOnlyHistory({packageId}:{packageId:number}) {
  const [open,setOpen]=useState(false);
  const [rows,setRows]=useState<ImportBatch[]>();
  const [error,setError]=useState('');
  useEffect(()=>{
    if(!open)return;
    const controller=new AbortController();
    setRows(undefined);setError('');
    void readImportBatches(packageId,controller.signal)
      .then(data=>{if(!controller.signal.aborted)setRows(data);})
      .catch(failure=>{if(!controller.signal.aborted)setError(failure instanceof Error?failure.message:'Riwayat impor belum dapat dibaca.');});
    return ()=>controller.abort();
  },[open,packageId]);
  return <details className="wf-note" onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary>Riwayat impor resmi</summary>
    {open&&(error?<p role="status">{error}</p>:!rows?<p role="status">Memuat riwayat impor…</p>:
      rows.length?<ul>{rows.map(row=><li key={row.impor_id}>Batch {row.impor_id} · {row.nama_file} · {row.jumlah_baris} baris · {row.diimpor_pada.slice(0,10)}</li>)}</ul>:
      <p>Belum ada batch impor pada paket ini.</p>)}
  </details>;
}
