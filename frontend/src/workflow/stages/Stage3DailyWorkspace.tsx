import { dailyWorkContextError, eligibleWorkLocations, selectableWorkObjects, selectedObjectTechnicalData, workObjectRule, workLocationLabel, workObjectLabel } from '../../pages/serverWorkObjects';
import { dailyAssignedPeople } from '../dailyAssignedPeople';
import { effectiveProductionApproval } from '../productionReadiness';
import { useState } from 'react';
import { Archive, ClipboardCheck, FileText, MapPinned, Plus, Save } from 'lucide-react';
import { dailyNoteKey, dailyCheckNote, unconfirmedDailyChecks, resetDailyObservations, dailyCheckEvidence } from '../p3DailyEvidence';
import { DailyBridgeElements } from '../DailyBridgeElements';
import { usePersistedDraft } from '../../hooks/usePersistedDraft';
import { recordDailyChange } from '../workflowRevisions';
import { BackupSnapshot, DailySurveyRecord, daysBetween, SurveyType } from '../model';
import { dailyChecks, dailyFields, dailyProductionMethodError, evaluateDailySurvey, legacyRoutineFields } from '../surveyStandards';
import { VALIDATION_SOURCE_OPTIONS, STAGE3_SOURCE_MODE_PRESENTATION } from '../workflowConfig';
import { Stage3DailyRecordsTable } from './Stage3DailyRecordsTable';
import type { WorkflowStageProps } from './stageSupport';
import { Badge, Button, CheckRow, dailyEquipment, defaultDaily, Field, idNow, Select, testId } from './stageSupport';
import { useWorkflowStage } from './useWorkflowStage';
import './stage3a-redesign.css';

type Section = 'identitas' | 'hasil' | 'pemeriksaan';
const SECTIONS: { key: Section; title: string }[] = [
  { key: 'identitas', title: 'Kegiatan & lokasi' },
  { key: 'hasil', title: 'Data survei' },
  { key: 'pemeriksaan', title: 'Pemeriksaan & bukti' },
];
const BACKUP_MEDIA = ['Perangkat kerja', 'Media eksternal', 'Penyimpanan jaringan'];
// A new entry must not inherit sample staff identities from demo fixtures.
const emptyDaily = (date: string, road: string, survey: SurveyType) => ({
  ...defaultDaily(date, road, survey), ...unconfirmedDailyChecks, operator: '', driver: '',
});

export function Stage3DailyWorkspace(props: WorkflowStageProps) {
  const { state, setNotice } = props;
  const { commit } = useWorkflowStage(props);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [section, setSection] = useState<Section>('identitas');
  const [daily, setDaily] = usePersistedDraft(`jala-ui-draft:${state.project.id}:${state.role}:daily`, () =>
    emptyDaily(state.simulationDate, state.project.routes[0] || '', state.project.surveyTypes[0] || 'IRI'),
  );
  const [dailyTool, setDailyTool] = usePersistedDraft<Record<string, boolean>>(`jala-ui-draft:${state.project.id}:${state.role}:dailyTool`, {});
  const [dailySource, setDailySource] = useState<(typeof VALIDATION_SOURCE_OPTIONS)[number]>('Pencatatan manual');
  const [backupMedia, setBackupMedia] = useState<string[]>([]);
  const canWrite = state.role === 'Penyedia Jasa / Ketua Tim';
  const sourceReadOnly = STAGE3_SOURCE_MODE_PRESENTATION[dailySource].sourceReadOnly;

  // Existing stage guards and validation remain authoritative; UI state never grants approval.
  const preparationReady = state.project.preparation.reportApproval === 'Disetujui';
  const calibrationReady = state.calibrations.length > 0 && state.calibrations.every(c =>
    daysBetween(state.simulationDate, c.dueDate) >= 0 && c.qualificationValid && c.trainingVerified && c.condition === 'Baik',
  ) && state.project.surveyTypes.length > 0 && state.project.surveyTypes.every(type => state.calibrationChecklist[type]);
  const methodApproved = effectiveProductionApproval(state);
  const bridgeReady = daily.surveyType !== 'Jembatan' || state.bridgeInspectionPermit;
  const stageReady = preparationReady && calibrationReady && methodApproved && bridgeReady;
  const assignedPeople = dailyAssignedPeople(state.calibrations, daily.surveyType);
  const checks = dailyChecks(daily);
  const methodError = dailyProductionMethodError(daily, state.productionTests);
  const technicalErrors = sourceReadOnly ? [] : [...evaluateDailySurvey({ ...daily, dailyToolCheck: dailyTool }, state.dailyRecords.filter(r => r.id !== editingId)), ...(methodError ? [methodError] : [])];
  const essentialComplete = !!daily.road && !!daily.operator.trim() && !!daily.rawValue.trim() && !!daily.date && !!daily.time && !!daily.lane.trim() && daily.date <= state.simulationDate && Number.isFinite(daily.lengthKm) && daily.lengthKm >= 0;
  const workSnapshot = state.serverWorkObjects;
  const workData = workSnapshot?.enabled ? workSnapshot.data : undefined;
  const workLocations = workData ? eligibleWorkLocations(workData,daily.surveyType,state.serverRoutes?.[daily.road]) : [];
  const workObjects = workData ? selectableWorkObjects(workData,daily.locationId,state.dailyRecords.find(r=>r.id===editingId)?.objectId) : [];
  const selectedWork = workObjects.find(o=>o.objek_id===daily.objectId);
  const selectedRule = workObjectRule(workLocations.find(l=>l.lokasi_id===daily.locationId)?.kode_survei);
  const contextError = state.serverDaily ? dailyWorkContextError(workSnapshot,state.serverRoutes?.[daily.road],daily,state.dailyRecords.find(r=>r.id===editingId)) : undefined;
  const canSave = !contextError && canWrite && stageReady && !sourceReadOnly && essentialComplete && (technicalErrors.length === 0 || (daily.state === 'Survei Ulang' && !!daily.eventNotes.trim()));
  const scopedRecords = state.dailyRecords.filter(r => state.project.routes.includes(r.road) && state.project.surveyTypes.includes(r.surveyType));
  const recorded = scopedRecords.filter(r => r.state === 'Tercatat').length;
  const held = scopedRecords.filter(r => r.state === 'Ditahan').length;
  const resurvey = scopedRecords.filter(r => r.state === 'Survei Ulang').length;

  const setValue = <K extends keyof Omit<DailySurveyRecord, 'id'>>(key: K, value: Omit<DailySurveyRecord, 'id'>[K]) => {
    setDaily(d => ({ ...d, [key]: value }));
  };
  const changeSurvey = (type: SurveyType) => {
    setDaily(d => ({ ...d, surveyType: type, locationId: undefined, objectId: undefined, tool: dailyEquipment[type][0], technicalData: {}, ...unconfirmedDailyChecks }));
    setDailyTool({});
  };
  const changeTechnical = (key: string, value: string) => {
    setDaily(d => ({
      ...d,
      technicalData: { ...d.technicalData, [key]: value },
      ...(key === 'method' ? { tool: value === 'LWD' ? 'LWD' : 'FWD Dynatest' } : {}),
      ...(key === 'iriClass' ? { tool: value === 'Kelas 3' ? 'IRI Tipe Respon' : 'Profilometer Laser' } : {}),
    }));
    if (key === 'method' || key === 'iriClass' || key === 'pciMethod' || key === 'inspection') setDailyTool({});
  };
  const editRecord = (record: DailySurveyRecord) => {
    const { id, ...draft } = record;
    setEditingId(id);
    setDaily(draft);
    setDailyTool({ ...record.dailyToolCheck });
    setDailySource('Pencatatan manual');
    setSection('identitas');
    setOpen(true);
  };
  const saveRecord = () => {
    if (!canWrite || sourceReadOnly) return;
    if (contextError) { setNotice(contextError, 'error'); return; }
    if (!essentialComplete) { setNotice('Lengkapi tanggal, waktu, ruas, lajur, operator, hasil, dan panjang kegiatan.', 'error'); return; }
    if (!state.project.routes.includes(daily.road) || !state.project.surveyTypes.includes(daily.surveyType)) {
      setNotice('Ruas dan jenis survei harus sesuai paket.', 'error'); return;
    }
    if (!daily.date || daily.date > state.simulationDate || !Number.isFinite(daily.lengthKm) || daily.lengthKm < 0) {
      setNotice('Periksa tanggal dan panjang kegiatan.', 'error'); return;
    }
    if (daily.surveyType === 'Lereng' && !daily.slopeFailureType?.trim()) {
      setNotice('Lengkapi jenis keruntuhan lereng.', 'error'); return;
    }
    if (!stageReady) { setNotice('Prasyarat Tahap 0–2 atau izin jembatan belum terpenuhi.', 'error'); return; }
    if (daily.state === 'Survei Ulang' && !daily.eventNotes.trim()) { setNotice('Isi alasan survei ulang.', 'error'); return; }
    if (daily.state !== 'Survei Ulang' && technicalErrors.length) {
      setNotice(technicalErrors[0], 'error'); return;
    }
    const record: DailySurveyRecord = {
      ...daily, id: editingId || idNow('HARIAN'), dailyToolCheck: { ...dailyTool }, cleanedValue: daily.rawValue, cleaningReason: '',
    };
    commit('Catat survei harian', record.id, s => recordDailyChange(s, record), 'Kegiatan harian tersimpan.');
    setDaily(emptyDaily(state.simulationDate, state.project.routes[0] || '', state.project.surveyTypes[0] || 'IRI'));
    setDailyTool({});
    setOpen(false);
    setEditingId(null);
    setSection('identitas');
  };
  const makeBackup = () => {
    if (!canWrite || !scopedRecords.length) return;
    if (backupMedia.length < 2) { setNotice('Pilih minimal dua media penyimpanan.', 'error'); return; }
    const backup: BackupSnapshot = {
      id: idNow('BKP'), createdAt: `${state.simulationDate} ${daily.time || '08:00'}`,
      media: backupMedia, includesRaw: true, includesProcessed: true, note: 'Catatan pengamanan data rekaman lapangan',
    };
    commit('Catat pengamanan data', backup.id, s => ({ ...s, backups: [backup, ...s.backups] }), 'Catatan pengamanan tersimpan.');
  };
  const readyLabels = [
    { label: 'Persiapan', good: preparationReady },
    { label: 'Kalibrasi', good: calibrationReady },
    { label: 'Uji produksi', good: methodApproved },
    ...(daily.surveyType === 'Jembatan' ? [{ label: 'Izin jembatan', good: bridgeReady }] : []),
  ];
  const roleHeading = state.role === 'PIC Balai / Pengguna Jasa' ? 'Pantauan pelaksanaan survei'
    : state.role === 'Direktorat / Pusat' ? 'Pemantauan survei harian'
    : state.role === 'Admin' ? 'Status pencatatan survei' : 'Survei harian';

  return (
    <div className="stage3a-redesign">
      <header className="stage3a-title"><span>Tahap 3A · pelaksanaan harian</span><h1>{roleHeading}</h1></header>
      <div className="stage3a-head">
        <div className="stage3a-stats" aria-label="Ringkasan rekaman">
          <span><strong>{recorded}</strong> tercatat</span>
          <span><strong>{held}</strong> tertahan</span>
          <span><strong>{resurvey}</strong> survei ulang</span>
        </div>
        {canWrite && <button type="button" className="wf-button primary" onClick={() => { setOpen(value => !value); if(editingId){setDaily(emptyDaily(state.simulationDate,state.project.routes[0]||'',state.project.surveyTypes[0]||'IRI'));setDailyTool({});} setEditingId(null); setSection('identitas'); }}>
          <Plus size={16} aria-hidden="true" /> {open ? 'Tutup formulir' : 'Catat kegiatan'}
        </button>}
      </div>

      {canWrite && open && <section className="stage3a-entry" aria-label="Formulir kegiatan harian">
        <div className="stage3a-entry-head">
          <div><h3>{editingId ? 'Perbarui kegiatan' : 'Catat kegiatan'}</h3><p>Isian sementara tersimpan di perangkat ini.</p></div>
          <Badge tone={stageReady ? 'good' : 'warn'}>{stageReady ? 'Prasyarat siap' : 'Prasyarat belum lengkap'}</Badge>
        </div>
        <nav className="stage3a-steps" aria-label="Bagian formulir">
          {SECTIONS.map((item, index) => <button key={item.key} type="button" className={section === item.key ? 'active' : ''}
            aria-current={section === item.key ? 'step' : undefined} onClick={() => setSection(item.key)}>
            <span>{index + 1}</span>{item.title}
          </button>)}
        </nav>
        {!stageReady && <details className="stage3a-prerequisites">
          <summary>Periksa prasyarat pencatatan</summary>
          <div className="stage3a-prereq-items">
            {readyLabels.map(item => <span key={item.label}><Badge tone={item.good ? 'good' : 'warn'}>{item.good ? 'Siap' : 'Belum'}</Badge> {item.label}</span>)}
          </div>
        </details>}

        {section === 'identitas' && <div className="stage3a-section">
          <h4><MapPinned size={17} aria-hidden="true" /> Kegiatan dan lokasi</h4>{editingId&&<p className="wf-note">Identitas kegiatan yang sudah tercatat dipertahankan agar bukti tidak berpindah ke tanggal atau objek lain.</p>}
          <div className="stage3a-fields">
            <Field label="Tanggal kegiatan"><input type="date" data-testid="input-daily-date" max={state.simulationDate} disabled={!!editingId} value={daily.date} onChange={e => setValue('date', e.target.value)} /></Field>
            <Field label="Waktu"><input type="time" data-testid="input-daily-time" disabled={!!editingId} value={daily.time} onChange={e => setValue('time', e.target.value)} /></Field>
            <Field label="Jenis survei"><Select id="select-daily-survey" disabled={!!editingId} value={daily.surveyType} options={[...state.project.surveyTypes]} onChange={v => changeSurvey(v as SurveyType)} /></Field>
            <Field label="Ruas"><Select id="select-daily-road" disabled={!!editingId} value={daily.road} options={[...state.project.routes]} onChange={v => {setDaily(d=>({...d,road:v,locationId:undefined,objectId:undefined,...(!editingId?{...unconfirmedDailyChecks,technicalData:resetDailyObservations(d.technicalData)}:{})}));setDailyTool({});}} /></Field>
            {workData && <>
              <Field label="Lokasi pekerjaan"><select disabled={!!editingId} value={daily.locationId??''} onChange={e=>setDaily(d=>({...d,locationId:e.target.value?Number(e.target.value):undefined,objectId:undefined}))}><option value="">Pilih lokasi</option>{workLocations.map(l=><option key={l.lokasi_id} value={l.lokasi_id}>{workLocationLabel(l)}</option>)}</select></Field>
              <Field label="Objek pekerjaan"><select disabled={!!editingId} value={daily.objectId??''} onChange={e=>{const obj=workObjects.find(o=>o.objek_id===Number(e.target.value));setDaily(d=>({...d,objectId:obj?.objek_id,technicalData:obj&&selectedRule?selectedObjectTechnicalData(obj,selectedRule,editingId?d.technicalData:resetDailyObservations(d.technicalData)):d.technicalData,...(!editingId?unconfirmedDailyChecks:{}),...(obj?.varian==='Kelas 3'?{tool:'IRI Tipe Respon'}:obj?.varian==='Kelas 1'?{tool:'Profilometer Laser'}:obj?.varian==='LWD'?{tool:'LWD'}:obj?.varian==='FWD'?{tool:'FWD Dynatest'}:{})}));setDailyTool({});}}><option value="">Pilih objek</option>{workObjects.map(o=><option key={o.objek_id} value={o.objek_id}>{workObjectLabel(o)}</option>)}</select></Field>
            </>}
            {daily.road && workData && !workLocations.length && <p role="status" className="wf-note">Belum ada lokasi untuk ruas dan survei ini. Minta PIC Balai menautkan lokasi pekerjaan ke paket.</p>}
            {daily.locationId && workData && !workObjects.length && <p role="status" className="wf-note">Belum ada objek yang dapat dipilih pada lokasi ini. Minta PIC Balai mendaftarkan atau mengaktifkan objek pekerjaan.</p>}
            {state.serverDaily && workSnapshot===undefined && <p role="status" className="wf-note">Referensi objek belum dapat diperiksa. Muat ulang paket sebelum mencatat kegiatan.</p>}
            {contextError&&<p role="alert" className="wf-note">{contextError}</p>}
            <Field label={daily.surveyType==='Jembatan'||daily.surveyType==='Lereng'||daily.surveyType==='Drainase'||daily.surveyType==='Lalu Lintas'?'Panjang kegiatan (km, jika ada)':'Panjang kegiatan (km)'}><input type="number" step="any" min="0" data-testid="input-daily-length" value={daily.lengthKm} onChange={e => setValue('lengthKm', Number(e.target.value))} /></Field>
            {daily.surveyType === 'Lalu Lintas' && <Field label="Durasi pengamatan (menit)"><input type="number" min="0" data-testid="input-daily-traffic-duration" value={daily.trafficDurationMinutes} onChange={e => setValue('trafficDurationMinutes', Number(e.target.value))} /></Field>}
            <Field label={daily.surveyType==='Jembatan'||daily.surveyType==='Lereng'||daily.surveyType==='Drainase'?'Posisi pemeriksaan':'Lajur / posisi'}><input data-testid="input-daily-lane" value={daily.lane} onChange={e => setValue('lane', e.target.value)} /></Field>
            <Field label="Arah"><Select id="select-daily-direction" value={daily.direction} options={['Normal', 'Opposite']} onChange={v => setValue('direction', v as DailySurveyRecord['direction'])} /></Field>
            <Field label="Cuaca"><Select id="select-daily-weather" value={daily.weather} options={['Cerah', 'Berawan', 'Hujan']} onChange={v => setValue('weather', v as DailySurveyRecord['weather'])} /></Field>
            <Field label="Alat"><Select id="select-daily-tool" value={daily.tool} options={dailyEquipment[daily.surveyType]} onChange={v => { setValue('tool', v); setDailyTool({}); }} /></Field>
            <Field label="Operator"><input data-testid="input-daily-operator" list="daily-assigned-people" value={daily.operator} onChange={e => setValue('operator', e.target.value)} /><datalist id="daily-assigned-people">{assignedPeople.map(name => <option key={name} value={name} />)}</datalist></Field>
            {(daily.surveyType==='IRI'||daily.driver.trim()||!['Jembatan','Lereng','Drainase','Lalu Lintas'].includes(daily.surveyType))&&<Field label={daily.surveyType==='IRI'?'Pengemudi':'Pengemudi (jika ada)'}><input data-testid="input-daily-driver" value={daily.driver} onChange={e => setValue('driver', e.target.value)} /></Field>}
            <Field label="Lokasi penting (POI)"><input data-testid="input-daily-poi" value={daily.poi} onChange={e => setValue('poi', e.target.value)} /></Field>
          </div>
          <div className="stage3a-actions"><button className="wf-button primary" type="button" onClick={() => setSection('hasil')}>Lanjut ke data survei</button></div>
        </div>}

        {section === 'hasil' && <div className="stage3a-section">
          <h4><FileText size={17} aria-hidden="true" /> Data {daily.surveyType}</h4>
          <div className="stage3a-fields">
            <Field label="Sumber kegiatan"><Select id="select-daily-source" value={dailySource} options={[...VALIDATION_SOURCE_OPTIONS]} onChange={v => setDailySource(v as (typeof VALIDATION_SOURCE_OPTIONS)[number])} /></Field>
            {sourceReadOnly ? <div className="stage3a-field-note">Data sumber belum terhubung. Gunakan pencatatan manual untuk memasukkan kegiatan.</div> : <>
              {daily.surveyType === 'Lereng' && <Field label="Jenis keruntuhan lereng"><input data-testid="input-daily-slope-failure" value={daily.slopeFailureType || ''} onChange={e => setValue('slopeFailureType', e.target.value)} /></Field>}
              {daily.surveyType === 'IRI' && <CheckRow id="daily-speed-lane" label="Kecepatan dan jejak roda sesuai" checked={daily.speedAndLaneCompliant} onChange={v => setValue('speedAndLaneCompliant', v)} />}
              {(daily.surveyType === 'IRI' || daily.surveyType === 'PCI') && <CheckRow id="daily-surface-dry" label="Permukaan kering" checked={daily.surfaceDry} onChange={v => setValue('surfaceDry', v)} />}
              {daily.surveyType === 'PCI' && daily.technicalData?.pciMethod === 'AI' && <CheckRow id="daily-glare-free" label="Pencahayaan citra memadai" checked={daily.glareFree} onChange={v => setValue('glareFree', v)} />}
              {legacyRoutineFields(daily).map(field => <Field key={field.key} label={field.label}><textarea readOnly value={daily.technicalData?.[field.key] ?? ''} /></Field>)}
              {dailyFields(daily).map(field => <Field key={field.key} label={field.label.replace(' (simulasi)', '').replace(' (acuan teknis belum dilampirkan)', '')}>
                {selectedWork && (field.key==='assetId'||field.key===selectedRule?.variantKey) ? <input readOnly value={daily.technicalData?.[field.key]??''}/> : field.options ? <select data-testid={`input-daily-technical-${field.key}`} value={daily.technicalData?.[field.key] ?? ''} onChange={e => changeTechnical(field.key, e.target.value)}>
                  <option value="">Pilih</option>{field.options.map(value => <option key={value} value={value}>{value}</option>)}
                </select> : field.multiline ? <textarea data-testid={`input-daily-technical-${field.key}`} rows={3} value={daily.technicalData?.[field.key] ?? ''} onChange={e => changeTechnical(field.key, e.target.value)} /> : <input data-testid={`input-daily-technical-${field.key}`} type={field.numeric ? 'number' : 'text'} step={field.numeric ? 'any' : undefined} value={daily.technicalData?.[field.key] ?? ''} onChange={e => changeTechnical(field.key, e.target.value)} />}
              </Field>)}
              <Field label="Ringkasan hasil / referensi data mentah"><input data-testid="input-daily-raw" value={daily.rawValue} onChange={e => setValue('rawValue', e.target.value)} /></Field>
              <Field label="Faktor pengganggu"><input data-testid="input-daily-disturbances" value={daily.disturbances} onChange={e => setValue('disturbances', e.target.value)} /></Field>
              <Field label="Catatan kejadian"><input data-testid="input-daily-events" value={daily.eventNotes} onChange={e => setValue('eventNotes', e.target.value)} /></Field>
            </>}
          </div>
          <div className="stage3a-actions"><button className="wf-button" type="button" onClick={() => setSection('identitas')}>Kembali</button><button className="wf-button primary" type="button" onClick={() => setSection('pemeriksaan')}>Lanjut ke pemeriksaan</button></div>
        </div>}

        {section === 'pemeriksaan' && <div className="stage3a-section">
          <h4><ClipboardCheck size={17} aria-hidden="true" /> Pemeriksaan harian</h4>
          <div className="stage3a-checks">
            {checks.map(key => <div className="stage3a-check-note" key={key}><CheckRow id={`daily-tool-${testId(key)}`} label={key} checked={!!dailyTool[key]} disabled={sourceReadOnly}
              onChange={value => setDailyTool(prev => ({ ...prev, [key]: value }))} /><textarea rows={1} maxLength={1000} aria-label={`Catatan ${key}`} placeholder="Tulis catatan..." disabled={sourceReadOnly} value={dailyCheckNote(daily,key)} onChange={e=>changeTechnical(dailyNoteKey(key),e.target.value)}/>{dailyCheckEvidence(daily,key)&&<small className="stage3a-check-note-text">Lampiran: {dailyCheckEvidence(daily,key)?.label} (setelah disimpan)</small>}</div>)}
          </div>
          {daily.surveyType==='Jembatan'&&!sourceReadOnly&&<DailyBridgeElements data={daily.technicalData} onChange={changeTechnical} editing={!!editingId}/>}
          <p className="wf-note">Tambahkan foto dan dokumen pada detail kegiatan setelah kegiatan tersimpan.</p>
          <div className="stage3a-subsection">
            <h4>Pengamanan data</h4><p className="wf-note">Pilih media yang benar-benar telah digunakan untuk menyimpan data mentah dan hasil olahan.</p>
            <div className="stage3a-media">{BACKUP_MEDIA.map(media => <label key={media}><input type="checkbox" data-testid={`check-backup-media-${testId(media)}`}
              checked={backupMedia.includes(media)} onChange={e => setBackupMedia(prev => e.target.checked ? [...prev, media] : prev.filter(item => item !== media))} />{media}</label>)}</div>
            <div className="stage3a-actions"><Button id="button-create-daily-backup" disabled={!scopedRecords.length} onClick={makeBackup}><Archive size={15} /> Catat pengamanan</Button><span className="wf-note">{state.backups.length} catatan</span></div>
          </div>
          {!!technicalErrors.length && !sourceReadOnly && <details className="stage3a-errors" role="status"><summary>{technicalErrors.length} isian perlu dilengkapi</summary><ul>{technicalErrors.map((error, i) => <li key={`${i}-${error}`}>{error.replace(' (simulasi)', '')}</li>)}</ul></details>}
          <div className="stage3a-actions">
            <button className="wf-button" type="button" onClick={() => setSection('hasil')}>Kembali</button>
            <Button id="button-daily-resurvey" disabled={!stageReady || sourceReadOnly} onClick={() => setDaily(d => ({ ...d, state: 'Survei Ulang' }))}>Tandai survei ulang</Button>
            <Button id="button-daily-save" kind="primary" disabled={!canSave} onClick={saveRecord}><Save size={15} />{daily.state === 'Survei Ulang' ? 'Catat survei ulang' : editingId ? 'Simpan perubahan' : 'Simpan kegiatan'}</Button>
          </div>
        </div>}
      </section>}

      <Stage3DailyRecordsTable state={state} onEdit={canWrite ? editRecord : undefined} />
    </div>
  );
}
