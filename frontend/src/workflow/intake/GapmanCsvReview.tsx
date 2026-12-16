import { useEffect, useState } from 'react';
import { apiRequest } from '../../auth/client';
import { downloadCsv } from '../../lib/csv';
import { parseWorkObjects, type WorkObjectsSnapshot } from '../../pages/serverWorkObjects';
import { gapmanCsvAdapter } from './gapmanCsv';
import { surveyCsvIssues, type CsvRecord, type SurveyScope } from './surveyCsv';

export function GapmanCsvReview({ scope, records, openEvidence }: {
  scope: SurveyScope;
  records: CsvRecord[];
  openEvidence?: () => void;
}) {
  const [snapshot, setSnapshot] = useState<WorkObjectsSnapshot>();
  const [unavailable, setUnavailable] = useState(false);
  const [locationId, setLocationId] = useState('');
  const [objectId, setObjectId] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void apiRequest<unknown>(`/paket/${scope.packageId}/objek-pekerjaan`, { signal })
      .then(value => { if (!signal.aborted) setSnapshot(parseWorkObjects(value, scope.packageId)); })
      .catch(() => { if (!signal.aborted) setUnavailable(true); });
    return () => controller.abort();
  }, [scope.packageId]);
  const data = snapshot?.enabled ? snapshot.data : undefined;
  const locations = (data?.locations ?? []).filter(location => location.selectable && location.kode_survei === 'IRI' &&
    scope.locations.some(assigned => assigned.lokasi_id === location.lokasi_id && assigned.ruas_id === location.ruas_id && assigned.jenis_survei_id === location.jenis_survei_id && assigned.semester === location.semester));
  const location = locations.find(item => String(item.lokasi_id) === locationId);
  const objects = location ? data?.objects.filter(item => item.lokasi_id === location.lokasi_id && item.aktif) ?? [] : [];
  const object = objects.find(item => String(item.objek_id) === objectId);
  const checked = gapmanCsvAdapter.validate(records);
  const flagged = checked.filter(row => row.issues.length);
  const ready = !!object && checked.length > 0 && !flagged.length;
  return <section aria-label="Pemeriksaan hasil alat GAPMAN">
    <h4>Hasil pengukuran IRI dari alat GAPMAN</h4>
    <p>Berkas alat tidak memuat identitas paket, Balai, ruas, atau objek. Cocokkan pekerjaan dengan referensi penugasan sebelum menyiapkan lampiran.</p>
    <div className="wf-fields">
      <label className="wf-field">Ruas dan lokasi IRI<select aria-label="Ruas dan lokasi IRI" value={locationId} onChange={event => {
        setLocationId(event.target.value); setObjectId(''); setConfirmed(false);
      }}>
        <option value="">Pilih ruas dan lokasi</option>
        {locations.map(row => <option key={row.lokasi_id} value={row.lokasi_id}>{[row.nomor_ruas, row.nama_ruas, row.semester ? `Semester ${row.semester}` : null, `Lokasi ${row.lokasi_id}`].filter(Boolean).join(' · ')}</option>)}
      </select></label>
      <label className="wf-field">Objek pengukuran<select aria-label="Objek pengukuran" disabled={!location} value={objectId} onChange={event => { setObjectId(event.target.value); setConfirmed(false); }}>
        <option value="">Pilih objek</option>
        {objects.map(row => <option key={row.objek_id} value={row.objek_id}>{[row.referensi_objek, row.varian, `Objek ${row.objek_id}`].filter(Boolean).join(' · ')}</option>)}
      </select></label>
    </div>
    {(unavailable || snapshot?.enabled === false) && <p role="status">Referensi objek belum tersedia. Pratinjau pengukuran tetap dapat dibaca.</p>}
    {data && !locations.length && <p role="status">Tidak ada lokasi IRI yang dapat dicocokkan dengan penugasan paket.</p>}
    {location && !objects.length && <p role="status">Lokasi terpilih belum memiliki objek aktif.</p>}
    <p>{checked.length} pengukuran · {flagged.length} baris perlu diperiksa. Pemeriksaan format belum menjadi penilaian mutu survei.</p>
    <div className="wf-table" tabIndex={0} aria-label="Pratinjau pengukuran GAPMAN">
      <table><thead><tr>{['Baris', 'Jarak (m)', 'Elevasi (mm)', 'IRI (mm/m)', 'Lintang', 'Bujur', 'Masalah'].map(label => <th key={label}>{label}</th>)}</tr></thead>
      <tbody>{(flagged.length ? flagged : checked).slice(0, 10).map(row => <tr key={row.line}><td>{row.line}</td>
        {Array.from({ length: 5 }, (_, i) => <td key={i}>{row.cells[i]?.slice(0, 80) || '—'}</td>)}<td>{row.issues.join(' ') || '—'}</td></tr>)}</tbody></table>
    </div>
    <div className="wf-toolbar">
      {!!flagged.length && <button className="wf-button" type="button" onClick={() => downloadCsv('masalah-pengukuran-iri.csv', surveyCsvIssues(checked))}>Unduh daftar masalah</button>}
      <button className="wf-button" type="button" disabled={!ready || confirmed} onClick={() => setConfirmed(true)}>Konfirmasi pemeriksaan lokal</button>
      {confirmed && openEvidence && <button className="wf-button" type="button" onClick={openEvidence}>Buka lampiran data sumber</button>}
    </div>
    {confirmed && object && <p role="status">Pemeriksaan lokal dikonfirmasi untuk {object.referensi_objek}. Kontrak lampiran saat ini menerima PDF, JPG, atau PNG sebagai bukti pendukung. CSV asli tetap di perangkat ini dan rekaman survei belum tersimpan.</p>}
  </section>;
}
