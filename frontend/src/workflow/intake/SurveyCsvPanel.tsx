import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { GapmanCsvReview } from './GapmanCsvReview';
import { apiRequest } from '../../auth/client';
import { parseWorkObjects, type WorkObjectsSnapshot } from '../../pages/serverWorkObjects';
import { gapmanCsvAdapter } from './gapmanCsv';
import { downloadCsv } from '../../lib/csv';
import {
  defaultColumnMapping, mappingProblem, maxSurveyCsvBytes, surveyCsvAdapter, surveyCsvFields, surveyCsvIssues,
  type ColumnMapping, type CsvRecord, type CsvCheck, type SurveyCsv, type SurveyScope,
} from './surveyCsv';

type Preview = { file: string; csv: SurveyCsv; mapping: ColumnMapping };
type HistoryItem = { at: string; total: number; issues: number };

export function SurveyCsvPanel({ scope, openEvidence }: { scope: SurveyScope; openEvidence?: () => void }) {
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

  const selectFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    const current = ++attempt.current;
    setPreview(null);
    setGapman(undefined);
    setConfirmed(false);
    setChecks(null);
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
      setPreview({ file: file.name, csv, mapping: defaultColumnMapping(csv.headers) });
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
      <label className="wf-field">Berkas CSV UTF-8<input type="file" accept=".csv,text/csv" onChange={selectFile}/></label>
      {reading && <p role="status">Membaca berkas…</p>}
      {error && <p role="alert" className="wf-callout warn">{error}</p>}
      {gapman && <><p>{gapman.file}</p><GapmanCsvReview scope={scope} records={gapman.rows} openEvidence={openEvidence} /></>}
      {preview && <>
        <p className="wf-note">{preview.file} · {preview.csv.records.length} baris</p>
        <div className="wf-fields">
          {surveyCsvFields.map(([field, label]) => <label key={field} className="wf-field">{label}
            <select aria-label={label} value={preview.mapping[field]} onChange={event => {
              const value = Number(event.target.value);
              setPreview({ ...preview, mapping: { ...preview.mapping, [field]: value } });
              setChecks(null);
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
      {history.length > 0 && <details>
        <summary>Riwayat pemeriksaan selama halaman terbuka</summary>
        <ul>{history.map((item, index) => <li key={index}>{item.at} · {item.total} baris · {item.issues} perlu diperiksa</li>)}</ul>
      </details>}
    </div>
  </details>;
}
