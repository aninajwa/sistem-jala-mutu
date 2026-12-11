import { useState } from 'react';
import { ClipboardList } from 'lucide-react';
import type { OperationalWorkflowState, DailySurveyRecord } from '../model';
import { InlineItemEvidence } from '../InlineItemEvidence';
import { DocumentAttachments } from '../DocumentAttachments';
import { dailySessionEvidenceScope, dailyEvidenceTargets, dailyCheckNote, readBridgeElements, bridgeElementFields, dailyCheckEvidence, dailyResultEvidence } from '../p3DailyEvidence';
import { dailyChecks, dailyFields, legacyRoutineFields } from '../surveyStandards';

type Props = { state: OperationalWorkflowState; onEdit?: (record: DailySurveyRecord) => void };

export function Stage3DailyRecordsTable({ state, onEdit }: Props) {
  const [survey, setSurvey] = useState('');
  const [date, setDate] = useState('');
  const [road, setRoad] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);
  const isAdmin = state.role === 'Admin';
  const isProvider = state.role === 'Penyedia Jasa / Ketua Tim';
  const isDirectorate = state.role === 'Direktorat / Pusat';
  const scoped = state.dailyRecords.filter(record =>
    state.project.surveyTypes.includes(record.surveyType) && state.project.routes.includes(record.road),
  );
  const records = scoped.filter(record =>
    (!survey || record.surveyType === survey) && (!date || record.date === date) && (!road || record.road === road),
  ).sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time));
  const detailRecord = records.find(record => record.id === expanded);
  const byType = state.project.surveyTypes.map(type => ({ type, count: records.filter(record => record.surveyType === type).length })).filter(item => item.count);
  return (
    <section className="wf-panel stage3a-records" aria-label="Daftar kegiatan harian">
      <div className="wf-panel-head">
        <h3><ClipboardList size={16} aria-hidden="true" /> {isAdmin ? 'Status rekaman harian' : isDirectorate ? 'Kegiatan per survei' : isProvider ? 'Riwayat kegiatan' : 'Data kegiatan yang tercatat'}</h3>
        <span className="wf-note">{records.length} kegiatan</span>
      </div>
      <div className="wf-body">
        {detailRecord ? <div className="stage3a-detail-nav"><button type="button" className="wf-button" onClick={()=>setExpanded(null)}>← Kembali ke daftar kegiatan</button><h3>Detail kegiatan</h3></div> : <div className="stage3a-filters">
          <label>Tanggal <input aria-label="Filter tanggal kegiatan" type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
          <label>Jenis survei <select aria-label="Filter jenis survei" value={survey} onChange={e => setSurvey(e.target.value)}>
            <option value="">Semua</option>{state.project.surveyTypes.map(type => <option key={type} value={type}>{type}</option>)}
          </select></label>
          <label>Ruas <select aria-label="Filter ruas" value={road} onChange={e => setRoad(e.target.value)}>
            <option value="">Semua</option>{state.project.routes.map(item => <option key={item} value={item}>{item}</option>)}
          </select></label>
          {(date || survey || road) && <button type="button" className="wf-button" onClick={() => { setDate(''); setSurvey(''); setRoad(''); }}>Hapus filter</button>}
        </div>}
        {!detailRecord && isDirectorate && byType.length > 0 && <div className="stage3a-type-summary">{byType.map(item => <span key={item.type}><strong>{item.count}</strong> {item.type}</span>)}</div>}
        {!records.length ? <div className="wf-empty">{scoped.length ? 'Tidak ada kegiatan yang cocok dengan filter.' : 'Belum ada kegiatan yang tercatat pada paket ini.'}</div>
          : <div className="stage3a-record-list" data-testid="table-daily-records">
            {(detailRecord ? [detailRecord] : records).map(record => {
              const checks = dailyChecks(record);
              const completed = checks.filter(key => record.dailyToolCheck?.[key]).length;
              const selected = expanded === record.id;
              const evidenceEditable=isProvider&&(!state.serverDaily||/^SESI-\d+$/.test(record.id)&&!!state.serverDaily.versions[record.id]);
              const resultTarget=dailyResultEvidence(record);
              const work=state.serverWorkObjects?.enabled?state.serverWorkObjects.data:undefined;
              const loc=work?.locations.find(item=>item.lokasi_id===record.locationId);
              const obj=work?.objects.find(item=>item.objek_id===record.objectId);
              const evidenceScope=dailySessionEvidenceScope(state.project.id,record.id);
              return <article className={`stage3a-record${selected?" stage3a-record-selected":""}`} key={record.id} data-testid={`row-daily-${record.id}`}>
                <div className="stage3a-record-main">
                  <div className="stage3a-record-date"><strong>{record.date}</strong><span>{record.time}</span></div>
                  <div className="stage3a-record-subject"><strong>{record.surveyType} · {record.road}</strong><span>{!isAdmin ? `${record.lane} · ${record.direction}` : ''}</span></div>
                  <span className={`stage3a-state ${record.state === 'Tercatat' ? 'good' : 'attention'}`}>{record.state === 'Tercatat' && completed < checks.length ? 'Tersimpan · cek harian belum lengkap' : record.state}</span>
                  <button type="button" className="wf-button" aria-expanded={selected} aria-controls={`stage3a-detail-${record.id}`}
                    onClick={() => setExpanded(selected ? null : record.id)}>{selected ? 'Kembali' : 'Lihat detail'}</button>
                  {onEdit && <button type="button" className="wf-button" onClick={() => onEdit(record)}>Perbarui</button>}
                </div>
                {selected && <div className="stage3a-record-detail" id={`stage3a-detail-${record.id}`}>
                  <div><strong>Pelaksanaan</strong><dl>
                    <dt>Ruas</dt><dd>{record.road}</dd>{state.serverDaily && <><dt>Lokasi pekerjaan</dt><dd>{loc?[loc.nomor_ruas,loc.nama_ruas,loc.semester?`Semester ${loc.semester}`:''].filter(Boolean).join(' · '):'Belum tersedia'}</dd><dt>Objek pekerjaan</dt><dd>{obj?.referensi_objek||record.technicalData?.assetId||'Belum tersedia'}</dd></>}<dt>Alat</dt><dd>{record.tool || '—'}</dd>
                    {(record.surveyType==='IRI'||record.surveyType==='PCI'||record.surveyType==='RNI'||record.lengthKm>0)&&<><dt>Panjang</dt><dd>{record.lengthKm} km</dd></>}
                    {!isAdmin && <><dt>Operator</dt><dd>{record.operator || '—'}</dd><dt>Cuaca</dt><dd>{record.weather}</dd></>}
                  </dl></div>
                  {!isAdmin && <div><strong>Pemeriksaan harian</strong><p>{completed} dari {checks.length} butir diperiksa{completed < checks.length ? ' · perlu dilengkapi' : ''}</p>
                    <ul>{checks.map(key => {const target=dailyCheckEvidence(record,key);return <li key={key}>{record.dailyToolCheck?.[key] ? '✓' : '–'} {key}{dailyCheckNote(record,key)&&<small className="stage3a-check-note-text">{dailyCheckNote(record,key)}</small>}{target&&<InlineItemEvidence scope={evidenceScope} target={target} editable={evidenceEditable}/>}</li>})}</ul>
                  </div>}
                  {!isAdmin && <div><strong>Hasil & catatan</strong>
                    <p>{record.rawValue || 'Hasil belum tersedia'}</p>
                    {record.disturbances && <p>Gangguan: {record.disturbances}</p>}
                    {record.eventNotes && <p>Catatan: {record.eventNotes}</p>}
                    {record.surveyType==='Jembatan'&&readBridgeElements(record.technicalData).map(row=><details key={row.id}><summary>{row.element||'Elemen jembatan'} · {row.checked===true?'Diperiksa':'Belum diperiksa'}</summary><dl>{bridgeElementFields.map(([key,label])=><div key={key}><dt>{label}</dt><dd>{row[key]||'—'}</dd></div>)}</dl><InlineItemEvidence scope={evidenceScope} target={{id:`element-${row.id}`,label:row.element||'Elemen jembatan',category:'Foto elemen / kerusakan'}} editable={evidenceEditable}/></details>)}
                    <div className="stage3a-evidence"><strong>Bukti kegiatan</strong>{resultTarget&&<div><small>{resultTarget.label}</small><InlineItemEvidence scope={evidenceScope} target={resultTarget} editable={evidenceEditable}/></div>}{dailyEvidenceTargets(record).filter(target=>target.id==='activity').map(target=><div key={target.id}><small>{target.label}</small><InlineItemEvidence scope={evidenceScope} target={target} editable={evidenceEditable}/></div>)}</div>
                    </div>}
                  {!isAdmin && <details className="stage3a-technical-detail" open><summary>Data teknis {record.surveyType}</summary><dl>{[...dailyFields(record), ...legacyRoutineFields(record)].map(field => <span className="stage3a-datum" key={field.key}><dt>{field.label.replace(' (simulasi)', '')}</dt><dd>{record.technicalData?.[field.key] || '—'}</dd></span>)}</dl></details>}
                </div>}
              </article>;
            })}
          </div>}
        {!detailRecord&&!isAdmin&&<details className="stage3a-legacy-evidence"><summary>Arsip lampiran berdasarkan jenis survei</summary><p className="wf-note">Lampiran terdahulu belum memiliki hubungan dengan kegiatan tertentu.</p>{state.project.surveyTypes.map(type=><DocumentAttachments key={type} title={`Arsip ${type}`} scope={`${state.project.id}:stage3a-${type}`} categories={[]} editable={false} allowNewUploads={false}/>)}</details>}
      </div>
    </section>
  );
}
export default Stage3DailyRecordsTable;
