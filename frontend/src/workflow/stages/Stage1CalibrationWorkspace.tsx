import {calibrationMethod, pciCalibrationFormKey, pciCalibrationDraftKey, submittedCalibrationAnswers} from '../pciCalibrationMethod';
import {writeLocal} from '../repository/localPersistence';
import {PersonnelQualificationCheck} from '../PersonnelQualificationCheck';
import {PersonnelQualificationGuide} from '../PersonnelQualificationGuide';
import { CalibrationEvidenceReview } from '../CalibrationEvidenceReview';
import { packageAssignmentOptions, assignmentToolSnapshot, assignmentPersonSnapshot, assignmentReferenceError, changeAssignmentEquipment } from "../../admin/masterOperational";
import { MASTER_REGISTRY_KEY, parseRegistry, registryRows } from "../../admin/masterRegistry";
import { balais, surveiTypes, loadDemoStore } from "../../lib/demoData";
import {usePersistedDraft} from '../../hooks/usePersistedDraft';
import {
  ArrowRight,
  ClipboardCheck,
  FileText,
  Plus,
  ShieldCheck,
} from "lucide-react";
import { useEffect, useState } from "react";
import { apiRequest } from '../../auth/client';
import { completeMasterTool, masterAssignmentError, masterStatusLabel, parseMasterAssignmentOptions, positiveMasterId, selectMasterPerson, selectMasterTool, toolsForSurvey, type MasterAssignmentOptions } from '../../pages/serverAssignmentMaster';
import { surveyKode } from '../../pages/serverCalibration';

import { EvidenceAttachment } from "../EvidenceAttachment";
import { CalibrationRecord, CalibrationReview, CalibrationReviewSubject, CalibrationReviewEntry, daysBetween, SurveyType } from "../model";
import {defaultCase} from '../correctionDefaults';
import {localPersistence} from '../repository/localPersistence';
import {pendingCalibrationFinding,calibrationFindingCases,shownCalibrationCase} from '../calibrationCorrectionBridge';
import {calibrationSourceSignature, calibrationEntryIsCurrent, calibrationReviewIsCurrent, calibrationReviewEntries, CALIBRATION_REVIEW_SUBJECTS, calibrationSubjectEvidenceReady, canRespondToCalibrationReview, calibrationReviewUnchanged} from '../calibrationReview';
import {surveyCalibrationDone} from '../productionReadiness';
import { SourceAlignmentChecklist } from "../SourceAlignmentChecklist";
import { sourceDocument, sourceDocumentKey } from "../sourceDocumentModel";
import { validateSourceDocument } from "../sourceFormValidation";
import { readLocal } from "../repository/localPersistence";
import { SOURCE_FORM_CHANGED } from "../repository/workflowReconciliation";

import type { WorkflowStageProps } from "./stageSupport";
import {
  Badge,
  Button,
  dailyEquipment,
  Field,
  idNow,
  invalidateDependentStages,
  Panel,
} from "./stageSupport";
import { useWorkflowStage } from "./useWorkflowStage";

import '../stage1Workspace.css';
export function Stage1CalibrationWorkspace(props: WorkflowStageProps) {
  const { selection, state, onUpdate, setNotice, onNavigate } = props;
  const { baAccess, commit, heading } = useWorkflowStage(props);
  const serverMode=props.principal?.source==='server'||!!state.serverCalibration;
  const referenceScope=`${props.principal?.id??props.principalId??'unresolved'}:${state.project.id}:${state.role}`;
  const [masterLookup,setMasterLookup]=useState<{scope:string;options?:MasterAssignmentOptions;error?:string}>({scope:''});
  const [masterReload,setMasterReload]=useState(0);
  const [draft,setDraft]=usePersistedDraft<Record<string,string>>(`jala-ui-draft:${state.project.id}:${state.role}:Stage1CalibrationWorkspace`,{});
  const [newCalibration, setNewCalibration] = usePersistedDraft<Partial<CalibrationRecord>>(`jala-ui-draft:${serverMode?`server:${referenceScope}`:`${state.project.id}:${state.role}`}:newCalibration`,{});
  const [calEditId, setCalEditId] = useState("");
  const [calibrationSurvey, setCalibrationSurvey] = useState<SurveyType>(
    state.project.surveyTypes[0] || "IRI",
  );
  const [reviewFormOpen,setReviewFormOpen]=useState(false);
  const [findingSubject,setFindingSubject]=useState<CalibrationReviewSubject|null>(null);
  const [findingRoad,setFindingRoad]=useState(state.project.routes[0] || '');
  const [findingSeverity,setFindingSeverity]=useState<'Kritis'|'Mayor'|'Minor'>('Mayor');
  const [findingError,setFindingError]=useState('');
  const [reviewError,setReviewError]=useState('');
  const [responseSubject,setResponseSubject]=useState<CalibrationReviewSubject|null>(null);
  const [responseNote,setResponseNote]=useState('');
  const [responseReference,setResponseReference]=useState('');
  const [responseError,setResponseError]=useState('');
  const [reviewResult,setReviewResult]=useState<CalibrationReview['result']>('Sesuai');
  const [reviewSubject,setReviewSubject]=useState<CalibrationReview['subject']>('Alat dan personel');
  const [reviewNote,setReviewNote]=useState('');
  const [reviewEvidence,setReviewEvidence]=useState('');
  const [calFormOpen, setCalFormOpen] = useState(false);
  const [calFormRecordId, setCalFormRecordId] = useState("");

  /*
   * Tahap 1:
   * - Penyedia melengkapi penugasan alat/personel dan bukti.
   * - Checklist mengikuti lampiran Kalibrasi & Validasi.
   * - Kesiapan dihitung sistem.
   * - PIC Balai / Direktorat membaca secara read-only.
   *
   * Tidak ada approval Balai khusus di Tahap 1.
   */

  const canEditCalibration = state.role === "Penyedia Jasa / Ketua Tim";

  const scopedSurveyTypes = state.project.surveyTypes;

  const activeSurvey = scopedSurveyTypes.includes(calibrationSurvey)
    ? calibrationSurvey
    : scopedSurveyTypes[0] || "IRI";

  const equipmentForSurvey = dailyEquipment[activeSurvey] || [];
  const readAssignmentOptions = () => {
    let entries: ReturnType<typeof parseRegistry> = [];
    try { entries = parseRegistry(localPersistence.getItem(MASTER_REGISTRY_KEY)); } catch { /* manual entry remains available */ }
    return packageAssignmentOptions(registryRows(balais, surveiTypes, loadDemoStore().docs, entries), state.project, newCalibration.surveyType || activeSurvey);
  };
  const assignmentOptions = serverMode ? {tools:[],people:[]} : readAssignmentOptions();
  const currentLookup=masterLookup.scope===referenceScope?masterLookup:undefined;
  const masterOptions=currentLookup?.options;
  const masterEnabled=masterOptions?.enabled===true?masterOptions:undefined;
  const legacyServerEntry=masterOptions?.enabled===false;
  const masterTools=masterEnabled?toolsForSurvey(masterEnabled,surveyKode(newCalibration.surveyType||activeSurvey)):[];
  const lookupPending=serverMode&&!currentLookup?.options&&!currentLookup?.error;
  const existingCalibration=state.calibrations.find(r=>r.id===calEditId);
  const existingIdentity=calEditId?state.serverCalibration?.identities?.[calEditId]:undefined;
  // A failed/unknown response never falls back to browser master records.
  useEffect(()=>{
    if(!serverMode||!canEditCalibration||!calFormOpen)return;
    const controller=new AbortController();
    setMasterLookup({scope:referenceScope});
    apiRequest<unknown>(`/paket/${state.project.id}/kalibrasi-r28/opsi-master`,{signal:controller.signal})
      .then(response=>{if(!controller.signal.aborted)setMasterLookup({scope:referenceScope,options:parseMasterAssignmentOptions(response,Number(state.project.id))});})
      .catch(error=>{if(!controller.signal.aborted)setMasterLookup({scope:referenceScope,error:error instanceof Error?error.message:'Referensi penugasan tidak dapat dimuat.'});});
    return ()=>controller.abort();
  },[serverMode,canEditCalibration,calFormOpen,referenceScope,state.project.id,masterReload]);

  const surveyRecords = state.calibrations.filter(
    (record) => record.surveyType === activeSurvey,
  );

  const isCalibrationRecordReady = (record: CalibrationRecord) =>
    record.condition === "Baik" &&
    daysBetween(state.simulationDate, record.dueDate) >= 0 &&
    record.qualificationValid &&
    record.trainingVerified;

  const [sourceCompletion,setSourceCompletion]=useState<Record<string,boolean>>({});
  const [sourceRevision, setSourceRevision] = useState(0);
  useEffect(() => {
    const changed = () => setSourceRevision((previous) => previous + 1);
    window.addEventListener(SOURCE_FORM_CHANGED, changed);
    window.addEventListener("storage", changed);
    return () => {
      window.removeEventListener(SOURCE_FORM_CHANGED, changed);
      window.removeEventListener("storage", changed);
    };
  }, []);
  // Check the actual required source-form fields rather than trusting the saved
  // checklist flag alone. The flag records a submission; form validity is separate.
  const isDetailedFormComplete = (type: SurveyType) => {
    void sourceRevision;
    const method=type==='PCI'?calibrationMethod(state):undefined;
    if(type==='PCI'&&!method)return false;
    const document = sourceDocument(type, "calibration", type==='PCI'?method==='manual':state.productionTests.PCI.pciManual !== false);
    if (!document) return false;
    const answers = readLocal<Record<string, string>>(
      serverMode&&type==='PCI'?pciCalibrationFormKey(state.project.id,document.id):sourceDocumentKey(state.project.id, document.id),
      type!=='PCI' && document.derivedFrom
        ? readLocal<Record<string, string>>(sourceDocumentKey(state.project.id, document.derivedFrom), {})
        : {},
    );
    return validateSourceDocument(document, answers, state.project).complete;
  };
  const activeReview=state.calibrationReviews?.[activeSurvey];
  const activeEntries=calibrationReviewEntries(state,activeSurvey);
  const activeReviewCurrent=calibrationReviewIsCurrent(state,activeSurvey);
  const currentSection=activeEntries[reviewSubject];
  const openReview=(subject:CalibrationReviewSubject = 'Alat dan personel')=>{
    const current=calibrationEntryIsCurrent(state,activeSurvey,subject)?activeEntries[subject]:undefined;
    setReviewSubject(subject);
    setReviewResult(current?.result ?? 'Sesuai');
    setReviewNote(current?.note ?? '');
    setReviewEvidence(current?.evidenceReference ?? '');
    setReviewError('');
    setReviewFormOpen(true);
  };
  useEffect(() => {
    const key=`jala-notification-calibration:${state.project.id}`;
    const raw=sessionStorage.getItem(key);
    if(!raw)return;
    let requested:{survey?:SurveyType;subject?:CalibrationReviewSubject};
    try { requested=JSON.parse(raw); } catch { sessionStorage.removeItem(key);return; }
    if(!requested || !requested.survey || !scopedSurveyTypes.includes(requested.survey)){sessionStorage.removeItem(key);return;}
    if(activeSurvey!==requested.survey){setCalibrationSurvey(requested.survey);return;}
    sessionStorage.removeItem(key);
    const subject=requested.subject;
    if(!subject||!CALIBRATION_REVIEW_SUBJECTS.includes(subject))return;
    if(state.role==='PIC Balai / Pengguna Jasa')openReview(subject);
    else if(canEditCalibration){
      const entry=activeEntries[subject];
      if(calibrationEntryIsCurrent(state,activeSurvey,subject)&&canRespondToCalibrationReview(entry)&&!entry?.response&&!pendingCalibrationFinding(state,activeSurvey,subject)){
        setResponseSubject(subject);setResponseNote('');setResponseReference('');setResponseError('');
      }
    }
  },[state.project.id,state.role,activeSurvey]);
  const saveReview=()=>{
    if(state.role!=='PIC Balai / Pengguna Jasa')return;
    if(!reviewNote.trim()){setReviewError('Isi catatan pemeriksaan sebelum menyimpan.');return;}
    if(reviewResult==='Ada ketidaksesuaian'&&!reviewEvidence.trim()){setReviewError('Cantumkan referensi bukti ketidaksesuaian.');return;}
    if(reviewResult==='Sesuai'&&pendingCalibrationFinding(state,activeSurvey,reviewSubject)){setReviewError('Tindakan Perbaikan pada bagian ini belum ditutup. Selesaikan pemeriksaan hasilnya dahulu.');return;}
    if(reviewResult==='Sesuai'&&!calibrationSubjectEvidenceReady(state,activeSurvey,reviewSubject)){
      setReviewError(`Bukti ${reviewSubject.toLowerCase()} untuk ${activeSurvey} belum memenuhi persyaratan. Lengkapi bagian ini sebelum menyimpan hasil “Sesuai”.`);return;
    }
    if(calibrationReviewUnchanged(currentSection,{result:reviewResult,note:reviewNote,evidenceReference:reviewEvidence,sourceSignature:calibrationSourceSignature(state,activeSurvey)})){
      setReviewError('Tidak ada perubahan. Hasil pemeriksaan ini sudah tersimpan.');return;
    }
    const previousSnapshot: Omit<CalibrationReviewEntry, 'history'> | undefined = currentSection
      ? (({ history: _history, ...snapshot }: CalibrationReviewEntry) => snapshot)(currentSection)
      : undefined;
    const entry:CalibrationReviewEntry={result:reviewResult,note:reviewNote.trim(),evidenceReference:reviewEvidence.trim(),reviewedAt:state.simulationDate,reviewer:'PIC Balai / Pengguna Jasa',sourceSignature:calibrationSourceSignature(state,activeSurvey),
      history:previousSnapshot?[...(currentSection?.history??[]),previousSnapshot]:[]};
    const review:CalibrationReview={...entry,subject:reviewSubject,sections:{...activeEntries,[reviewSubject]:entry}};
    commit('Pemeriksaan kalibrasi Balai',`${activeSurvey} · ${reviewSubject}`,current=>({...current,calibrationReviews:{...current.calibrationReviews,[activeSurvey]:review}}),'Hasil pemeriksaan tersimpan.');
    setReviewError('');setReviewFormOpen(false);
  };
  const saveResponse=()=>{
    if(!responseSubject||state.role!=='Penyedia Jasa / Ketua Tim')return;
    const record=activeEntries[responseSubject];
    if(!record||!canRespondToCalibrationReview(record)||!calibrationEntryIsCurrent(state,activeSurvey,responseSubject)){setResponseError('Hasil pemeriksaan perlu diperbarui oleh Balai.');return;}
    if(!responseNote.trim()){setResponseError('Isi penjelasan atau tindak lanjut terlebih dahulu.');return;}
    if(record.response){setResponseError('Tanggapan sudah dikirim. Menunggu pemeriksaan ulang Balai.');return;}
    const updated={...record,response:{note:responseNote.trim(),reference:responseReference.trim(),respondedAt:state.simulationDate}};
    commit('Tanggapan pemeriksaan kalibrasi',`${activeSurvey} · ${responseSubject}`,current=>({
      ...current,calibrationReviews:{...current.calibrationReviews,[activeSurvey]:{
        ...current.calibrationReviews?.[activeSurvey]!,sections:{...calibrationReviewEntries(current,activeSurvey),[responseSubject]:updated}
      }}
    }),'Tanggapan telah dikirim untuk diperiksa Balai.');
    setResponseSubject(null);setResponseNote('');setResponseReference('');setResponseError('');
  };
  const openCorrectionCase=(caseId:string)=>{
    try {localPersistence.setItem(`jala-correction-selection:${state.project.id}`,caseId);} catch {}
    onNavigate('/actions:Koreksi berbukti');
  };
  const createCalibrationCase=()=>{
    if(!findingSubject || state.role!=='PIC Balai / Pengguna Jasa')return;
    const record=calibrationReviewEntries(state,activeSurvey)[findingSubject];
    if(!record || record.result!=='Ada ketidaksesuaian' || !calibrationEntryIsCurrent(state,activeSurvey,findingSubject)){
      setFindingError('Pemeriksaan sudah berubah. Periksa kembali hasil dan bukti sebelum membuka tindakan.');return;
    }
    if(!state.project.routes.includes(findingRoad)){
      setFindingError('Pilih ruas yang sesuai dengan paket.');return;
    }
    if(pendingCalibrationFinding(state,activeSurvey,findingSubject)){
      setFindingError('Sudah ada tindakan perbaikan aktif untuk bagian ini.');return;
    }
    const id=`KOR-KAL-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,6)}`;
    const item={...defaultCase(state,id),source:'Pemeriksaan kalibrasi',blockedStage:'Kalibrasi',returnStage:'Kalibrasi',surveyType:activeSurvey,road:findingRoad,stationing:'',linkedRecordId:undefined,originalValue:'Tidak berlaku untuk dokumen kalibrasi',severity:findingSeverity,rejectionReason:record.note,evidence:record.evidenceReference,owner:'',dueDate:'',fieldDataValid:'Tidak' as const,calibrationFinding:{surveyType:activeSurvey,subject:findingSubject,sourceSignature:record.sourceSignature,reviewedAt:record.reviewedAt}};
    commit('Buka temuan kalibrasi untuk tindakan perbaikan',`${activeSurvey} · ${findingSubject}`,current=>({...current,corrections:[item,...current.corrections]}),'Kasus tercatat. Penyedia dapat mengusulkan tindakan.');
    setFindingSubject(null);setFindingError('');
  };
  const reviewSummary=(isBalai:boolean)=> <section className="stage1-review-panel" data-testid="calibration-review-panel">
    <div className="stage1-summary-line"><h3>Hasil pemeriksaan Balai · {activeSurvey}</h3><Badge tone={activeReviewCurrent&&CALIBRATION_REVIEW_SUBJECTS.every(subject=>activeEntries[subject]?.result==='Sesuai')?'good':'warn'}>{CALIBRATION_REVIEW_SUBJECTS.filter(subject=>calibrationEntryIsCurrent(state,activeSurvey,subject)).length} dari 4 diperiksa</Badge></div>
    <div className="stage1-review-sections">{CALIBRATION_REVIEW_SUBJECTS.map(subject=>{
      const record=activeEntries[subject],current=calibrationEntryIsCurrent(state,activeSurvey,subject);
      return <div className="stage1-review-section" key={subject} data-testid={`calibration-section-${CALIBRATION_REVIEW_SUBJECTS.indexOf(subject)}`}>
        <div className="stage1-summary-line"><strong>{subject}</strong><Badge tone={current&&record?.result==='Sesuai'?'good':'warn'}>{!record?'Belum diperiksa':!current?'Perlu diperiksa ulang':record.result}</Badge></div>
        {record&&<div className="stage1-review-record"><p>{record.note}</p>{record.evidenceReference&&<p className="stage1-mini-note">Bukti: {record.evidenceReference}</p>}
          {record.response&&<div className="stage1-response-summary"><strong>Tanggapan Penyedia</strong><p>{record.response.note}</p>{record.response.reference&&<p className="stage1-mini-note">Referensi: {record.response.reference}</p>}<p className="stage1-mini-note">Menunggu pemeriksaan ulang Balai.</p></div>}
          <p className="stage1-mini-note">Diperiksa Balai · {record.reviewedAt}</p>
          {!!record.history?.length&&<details><summary>Riwayat pemeriksaan ({record.history.length})</summary>{record.history.map((item,i)=><p className="stage1-mini-note" key={i}>{item.reviewedAt} · {item.result}: {item.note}</p>)}</details>}
        </div>}
        {isBalai&&<button type="button" className="wf-button" data-testid={subject===CALIBRATION_REVIEW_SUBJECTS[0]?'button-open-calibration-review':undefined} onClick={()=>openReview(subject)}>{record?'Perbarui pemeriksaan':'Catat hasil pemeriksaan'}</button>}
        {(()=>{const caseItem=shownCalibrationCase(state,activeSurvey,subject);return caseItem?<div className="stage1-review-record"><p className="stage1-mini-note">Tindakan Perbaikan · {caseItem.id} · {caseItem.status}</p><button type="button" className="wf-button" onClick={()=>openCorrectionCase(caseItem.id)}>Lihat Tindakan Perbaikan</button></div>:null;})()}
        {isBalai&&current&&record?.result==='Ada ketidaksesuaian'&&!pendingCalibrationFinding(state,activeSurvey,subject)&&!calibrationFindingCases(state,activeSurvey,subject).some(c=>c.status==='Ditutup'&&c.calibrationFinding?.sourceSignature===record.sourceSignature&&c.rejectionReason===record.note&&c.evidence===record.evidenceReference)&&<button type="button" className="wf-button" onClick={()=>{setFindingSubject(subject);setFindingRoad(state.project.routes[0]||'');setFindingError('');}}>Buka Tindakan Perbaikan</button>}
        {isBalai&&findingSubject===subject&&<div className="stage1-review-form"><strong>Temuan kalibrasi · {subject}</strong><p className="stage1-mini-note">Uraian dan bukti mengikuti hasil pemeriksaan Balai. Rencana tindakan diisi Penyedia pada menu Tindakan Perbaikan.</p><Field label="Ruas terkait"><select aria-label="Ruas temuan kalibrasi" value={findingRoad} onChange={e=>setFindingRoad(e.target.value)}>{state.project.routes.map(road=><option key={road} value={road}>{road}</option>)}</select></Field><Field label="Tingkat temuan"><select aria-label="Tingkat temuan kalibrasi" value={findingSeverity} onChange={e=>setFindingSeverity(e.target.value as 'Kritis'|'Mayor'|'Minor')}><option>Minor</option><option>Mayor</option><option>Kritis</option></select></Field>{findingError&&<p role="alert" className="stage1-form-error">{findingError}</p>}<div className="wf-toolbar"><button type="button" className="wf-button primary" onClick={createCalibrationCase}>Catat Tindakan Perbaikan</button><button type="button" className="wf-button" onClick={()=>setFindingSubject(null)}>Batal</button></div></div>}
        {canEditCalibration&&current&&record?.result==='Ada ketidaksesuaian'&&pendingCalibrationFinding(state,activeSurvey,subject)&&<p className="stage1-mini-note">Tindak lanjut dilakukan melalui Tindakan Perbaikan. Setelah kasus selesai, Balai memeriksa kembali hasil kalibrasi.</p>}
        {canEditCalibration&&current&&canRespondToCalibrationReview(record)&&!pendingCalibrationFinding(state,activeSurvey,subject)&&!record?.response&&responseSubject!==subject&&<button type="button" className="wf-button" onClick={()=>{setResponseSubject(subject);setResponseError('');setResponseNote('');setResponseReference('');}}>Berikan tanggapan</button>}
        {canEditCalibration&&responseSubject===subject&&<div className="stage1-review-form"><Field label="Penjelasan atau tindak lanjut"><textarea aria-label="Tanggapan kalibrasi" rows={3} value={responseNote} onChange={e=>setResponseNote(e.target.value)}/></Field><Field label="Referensi bukti (jika ada)"><input aria-label="Referensi tanggapan kalibrasi" value={responseReference} onChange={e=>setResponseReference(e.target.value)}/></Field>{responseError&&<p role="alert" className="stage1-form-error">{responseError}</p>}<div className="wf-toolbar"><button type="button" className="wf-button primary" onClick={saveResponse}>Kirim tanggapan</button><button type="button" className="wf-button" onClick={()=>setResponseSubject(null)}>Batal</button></div></div>}
      </div>;
    })}</div>
    {isBalai&&reviewFormOpen&&<div className="stage1-review-form" data-testid="calibration-review-form">
      <h4>Pemeriksaan · {reviewSubject}</h4>
      <Field label="Bagian yang diperiksa"><select aria-label="Bagian kalibrasi yang diperiksa" value={reviewSubject} onChange={e=>openReview(e.target.value as CalibrationReviewSubject)}>{CALIBRATION_REVIEW_SUBJECTS.map(subject=><option key={subject}>{subject}</option>)}</select></Field>
      <Field label="Hasil pemeriksaan"><select aria-label="Hasil pemeriksaan kalibrasi" value={reviewResult} onChange={e=>{setReviewResult(e.target.value as CalibrationReview['result']);setReviewError('');}}><option>Sesuai</option><option>Perlu klarifikasi</option><option>Ada ketidaksesuaian</option></select></Field>
      <Field label="Catatan pemeriksaan"><textarea aria-label="Catatan pemeriksaan kalibrasi" rows={3} value={reviewNote} onChange={e=>{setReviewNote(e.target.value);setReviewError('');}} placeholder="Tuliskan hasil pemeriksaan dan tindak lanjut yang diperlukan"/></Field>
      {(reviewResult==='Ada ketidaksesuaian'||reviewEvidence)&&<Field label="Referensi bukti"><input aria-label="Referensi bukti kalibrasi" value={reviewEvidence} onChange={e=>setReviewEvidence(e.target.value)} placeholder="Nomor dokumen atau bukti pendukung"/></Field>}
      {reviewResult==='Perlu klarifikasi'&&<p className="stage1-mini-note">Penyedia dapat memberikan penjelasan untuk diperiksa kembali.</p>}
      {reviewResult==='Ada ketidaksesuaian'&&<p className="stage1-mini-note">Ketidaksesuaian yang terbukti dapat ditindaklanjuti melalui Tindakan Perbaikan. Tidak dibuat otomatis.</p>}
      {reviewError&&<p role="alert" className="stage1-form-error">{reviewError}</p>}
      <div className="wf-toolbar"><button type="button" className="wf-button primary" data-testid="button-save-calibration-review" onClick={saveReview}>Simpan hasil pemeriksaan</button><button type="button" className="wf-button" onClick={()=>{setReviewFormOpen(false);setReviewError('');}}>Batal</button></div>
    </div>}
  </section>;
  const isSurveyReady = (type: SurveyType) => {
    const records = state.calibrations.filter(
      (record) => record.surveyType === type,
    );

    return (
      records.length > 0 &&
      records.every(isCalibrationRecordReady) &&
      !!state.calibrationChecklist[type] &&
      (serverMode&&!canEditCalibration ? (()=>{const answers=submittedCalibrationAnswers(state,type);const method=calibrationMethod(state);const doc=sourceDocument(type,'calibration',type==='PCI'?method==='manual':state.productionTests.PCI.pciManual!==false);return !!answers&&!!doc&&validateSourceDocument(doc,answers,state.project).complete;})() : isDetailedFormComplete(type))
    );
  };

  const readySurveyCount = scopedSurveyTypes.filter(isSurveyReady).length;

  const allSurveyReady =
    scopedSurveyTypes.length > 0 &&
    readySurveyCount === scopedSurveyTypes.length;

  const setTypeCheck = (type: SurveyType, value: boolean) => {
    if (!canEditCalibration||state.calibrationChecklist[type]===value) return;

    commit(`Checklist kalibrasi & validasi ${type}`, type, (s) => ({
      ...invalidateDependentStages(
        s,
        `Checklist kalibrasi ${type} berubah; validasi dan audit harus diperiksa kembali.`,
      ),
      calibrationChecklist: {
        ...s.calibrationChecklist,
        [type]: value,
      },
    }));
  };

  const beginAddCalibration = () => {
    if (!canEditCalibration) return;

    const id = idNow("CAL");

    if(serverMode&&!state.serverCalibration){setNotice("Data penugasan belum tersedia.","error");return;}
    setMasterLookup({scope:referenceScope});
    setCalEditId("");
    setCalFormRecordId(id);

    setNewCalibration({
      id,
      surveyType: activeSurvey,
      equipment: serverMode ? "" : equipmentForSurvey[0] || "",
      condition: serverMode ? "" : "Baik",
      calibrationKind: "Referensi tahunan",
      lastCalibrated: serverMode ? "" : state.simulationDate,
      dueDate: serverMode ? "" : state.simulationDate,
      qualificationValid: false,
      trainingVerified: false,
    });

    setCalFormOpen(true);
  };

  const beginEditCalibration = (record: CalibrationRecord) => {
    if (!canEditCalibration) return;

    if(serverMode&&(!state.serverCalibration||state.serverCalibration.statuses[record.id]!=="DRAFT")){setNotice("Hanya penugasan yang masih berupa draf dapat diubah.","error");return;}
    setMasterLookup({scope:referenceScope});
    setCalibrationSurvey(record.surveyType || activeSurvey);

    setCalEditId(record.id);
    setCalFormRecordId(record.id);
    const identity=state.serverCalibration?.identities?.[record.id];
    setNewCalibration({
      ...record,
      ...(serverMode?{equipmentMasterRef:undefined,personnelMasterRef:undefined,serverEquipmentId:identity?.alatId,serverPersonId:identity?.personelId}:{}),
    });

    setCalFormOpen(true);
  };

  const cancelCalibrationForm = () => {
    setCalFormOpen(false);
    setCalEditId("");
    setCalFormRecordId("");
    setNewCalibration({});
  };

  const addCalibration = () => {
    if (!canEditCalibration) {
      setNotice(
        "Hanya Penyedia Jasa / Ketua Tim yang dapat mengubah penugasan alat dan personel.",
      );
      return;
    }

    const surveyType = newCalibration.surveyType || activeSurvey;
    if(serverMode&&(!state.serverCalibration||!masterOptions)){setNotice("Referensi penugasan belum tersedia. Muat ulang sebelum menyimpan.","error");return;}
    if(serverMode&&(!Number.isInteger(newCalibration.year)||Number(newCalibration.year)<1900||Number(newCalibration.year)>2100)){setNotice("Tahun perolehan alat yang valid wajib dicatat.","error");return;}

    if (
      !newCalibration.equipment?.trim() ||
      !newCalibration.serialNumber?.trim() ||
      !newCalibration.personInCharge?.trim() ||
      !newCalibration.dueDate?.trim() ||
      !newCalibration.condition?.trim() ||
      !newCalibration.lastCalibrated?.trim()
    ) {
      setNotice(
        "Jenis survei, alat, nomor seri, PIC/personel, dan masa berlaku wajib dilengkapi.",
      );
      return;
    }

    if (!scopedSurveyTypes.includes(surveyType)) { setNotice("Jenis survei tidak berada dalam lingkup paket."); return; }
    const referenceError = serverMode
      ? masterEnabled ? masterAssignmentError({...newCalibration,surveyType},surveyKode(surveyType),masterEnabled,existingCalibration,existingIdentity) : undefined
      : assignmentReferenceError({...newCalibration,surveyType},existingCalibration,readAssignmentOptions());
    if(referenceError){setNotice(referenceError);return;}
    if(newCalibration.equipmentMasterRef && (!Number.isInteger(newCalibration.year)||Number(newCalibration.year)<=0)){setNotice("Tahun alat wajib dicatat.");return;}
    if (!newCalibration.standardReference?.trim()) {
      setNotice("Metode atau standar kalibrasi/validasi wajib dicatat.");
      return;
    }

    const lastCalibrated =
      newCalibration.lastCalibrated || state.simulationDate;

    const dueDate = newCalibration.dueDate || state.simulationDate;

    if (dueDate < lastCalibrated) {
      setNotice(
        "Tanggal berlaku tidak boleh lebih awal dari tanggal kalibrasi.",
      );
      return;
    }

    const recordId = calFormRecordId || calEditId || idNow("CAL");

    const rec: CalibrationRecord = {
      id: recordId,
      equipment: newCalibration.equipment,
      serialNumber: newCalibration.serialNumber,
      year:
        Number(newCalibration.year) ||
        new Date(state.simulationDate).getFullYear(),
      condition: newCalibration.condition || "Baik",
      calibrationKind: newCalibration.calibrationKind || "Referensi tahunan",
      lastCalibrated,
      dueDate,
      personInCharge: newCalibration.personInCharge,
      qualificationValid: !!newCalibration.qualificationValid,
      trainingVerified: !!newCalibration.trainingVerified,
      standardReference: newCalibration.standardReference || "",
      certificateReference: newCalibration.certificateReference || "",
      surveyType,
      ...(!serverMode&&newCalibration.equipmentMasterRef?{equipmentMasterRef:newCalibration.equipmentMasterRef}:{}),
      ...(!serverMode&&newCalibration.personnelMasterRef?{personnelMasterRef:newCalibration.personnelMasterRef}:{}),
      ...(masterEnabled?{serverEquipmentId:newCalibration.serverEquipmentId,serverPersonId:newCalibration.serverPersonId}:{}),
    };

    commit(
      calEditId
        ? "Perbarui penugasan alat & personel"
        : "Tambah penugasan alat & personel",
      `${surveyType} · ${rec.equipment}`,
      (s) => ({
        ...invalidateDependentStages(
          s,
          "Data alat/personel berubah; kesiapan dan validasi produksi perlu diperiksa kembali.",
        ),

        calibrations: calEditId
          ? s.calibrations.map((item) => (item.id === calEditId ? rec : item))
          : [...s.calibrations, rec],
      }),
      serverMode ? undefined : calEditId
        ? "Penugasan alat/personel diperbarui."
        : "Penugasan alat/personel ditambahkan.",
    );

    setCalibrationSurvey(surveyType);

    cancelCalibrationForm();
  };

  const changeSurvey = (type: SurveyType) => {
    setCalibrationSurvey(type);
    setCalFormOpen(false);
    setCalEditId("");
    setCalFormRecordId("");
    setNewCalibration({});
    setReviewFormOpen(false);
    setResponseSubject(null);
    setReviewError('');
  };

  if (!canEditCalibration) {
    const submittedAnswers=submittedCalibrationAnswers(state,activeSurvey);
    const method=calibrationMethod(state);
    const evidenceDocument=activeSurvey==='PCI'&&!method?undefined:sourceDocument(activeSurvey,"calibration",activeSurvey==='PCI'?method==='manual':state.productionTests.PCI.pciManual!==false);
    const isBalai = state.role === "PIC Balai / Pengguna Jasa";
    const isDirectorate = state.role === "Direktorat / Pusat";
    return (
      <section className="stage1-clean stage1-readonly" data-testid="stage1-readonly-workspace">
        {heading("Tahap 1", isBalai ? "Pemeriksaan Kalibrasi" : isDirectorate ? "Pemantauan Kalibrasi" : "Data Kalibrasi Paket", "")}
        <div className="stage1-topline">
          <span>{readySurveyCount} dari {scopedSurveyTypes.length} jenis survei lengkap dan tervalidasi</span>
          <Badge tone={allSurveyReady ? "good" : "warn"}>{allSurveyReady ? "Lengkap" : "Belum lengkap"}</Badge>
        </div>
        <div className="stage1-survey-picker" role="group" aria-label="Pilih jenis survei">
          {scopedSurveyTypes.map((type) => <button type="button" key={type} className={`wf-button ${activeSurvey === type ? "primary" : ""}`} onClick={() => changeSurvey(type)} aria-pressed={activeSurvey === type}>{type}{surveyCalibrationDone(state, type) && " ✓"}</button>)}
        </div>
        <div className="stage1-summary-line">
          <h3>Alat dan personel · {activeSurvey}</h3>
          <Badge tone={isSurveyReady(activeSurvey) ? "good" : "warn"}>{isSurveyReady(activeSurvey) ? "Lengkap" : "Perlu dilengkapi"}</Badge>
        </div>
        <PersonnelQualificationGuide survey={activeSurvey}/>
        {surveyRecords.length ? <div className="stage1-records">
          {surveyRecords.map((record) => <details className="stage1-record" key={record.id}>
            <summary><span><strong>{record.equipment}</strong><small>{record.serialNumber} · {record.personInCharge}</small></span><Badge tone={isCalibrationRecordReady(record) ? "good" : "warn"}>{isCalibrationRecordReady(record) ? "Siap" : "Perlu dilengkapi"}</Badge></summary>
            <dl className="stage1-facts">
              <div><dt>Kondisi</dt><dd>{record.condition}</dd></div>
              <div><dt>Kalibrasi</dt><dd>{record.calibrationKind}</dd></div>
              <div><dt>Tanggal kalibrasi</dt><dd>{record.lastCalibrated}</dd></div>
              <div><dt>Berlaku sampai</dt><dd>{record.dueDate}</dd></div>
              <div><dt>Metode / standar</dt><dd>{record.standardReference || "Belum tercatat"}</dd></div>
              <div><dt>Sertifikat</dt><dd>{record.certificateReference || "Belum tercatat"}</dd></div>
              <div><dt>Kualifikasi</dt><dd>{record.qualificationValid ? "Tercatat" : "Belum tercatat"}</dd></div>
              <div><dt>Pelatihan</dt><dd>{record.trainingVerified ? "Tercatat" : "Belum tercatat"}</dd></div>
            </dl>
            <div className="stage1-evidence-inline">
              <EvidenceAttachment packageId={state.project.id} evidenceId={`calibration-certificate-${record.id}`} label="Bukti kalibrasi" editable={false} compact />
              <EvidenceAttachment packageId={state.project.id} evidenceId={`calibration-person-${record.id}`} label="Bukti personel" editable={false} compact />
            </div>
          </details>)}
        </div> : <p className="stage1-empty">Belum ada penugasan alat atau personel untuk {activeSurvey}.</p>}
        <details className="stage1-inspection">
          <summary>Rincian checklist kalibrasi · {activeSurvey} <Badge tone={state.calibrationChecklist[activeSurvey] ? "good" : "warn"}>{state.calibrationChecklist[activeSurvey] ? "Tercatat" : "Belum lengkap"}</Badge></summary>
          {serverMode ? <>{submittedAnswers?<SourceAlignmentChecklist readOnlyAnswers={submittedAnswers} pciManual={activeSurvey==='PCI'?method==='manual':state.productionTests.PCI.pciManual!==false} projectInfo={state.project} packageId={state.project.id} phase="calibration" surveyTypes={[activeSurvey]} role={state.role} editableRoles={[]} defaultSurvey={activeSurvey} hideSurveySelector/>:<p className="wf-note">{activeSurvey==='PCI'?'Metode PCI pada rincian pemeriksaan perlu dikonfirmasi.':'Belum ada rincian pemeriksaan.'}</p>}{submittedAnswers&&evidenceDocument&&<CalibrationEvidenceReview packageId={state.project.id} document={evidenceDocument}/>}</> : <SourceAlignmentChecklist pciManual={state.productionTests.PCI.pciManual !== false} projectInfo={state.project} packageId={state.project.id} phase="calibration" surveyTypes={[activeSurvey]} role={state.role} editableRoles={["Penyedia Jasa / Ketua Tim"]} title={`Checklist Kalibrasi & Validasi · ${activeSurvey}`} defaultSurvey={activeSurvey} hideSurveySelector />}
        </details>
        {reviewSummary(isBalai)}
        <div className="stage1-document-link">{baAccess("kalibrasi", "Lihat BA Kalibrasi & Validasi", 0, {survey:activeSurvey})}</div>
      </section>
    );
  }

  return (
    <section className="stage1-clean stage1-provider" data-testid="stage1-provider-workspace">
      {heading("Tahap 1", "Kalibrasi & Validasi Awal", "")}
      <div className="stage1-topline"><span>{readySurveyCount} dari {scopedSurveyTypes.length} jenis survei lengkap dan tervalidasi</span><Badge tone={allSurveyReady ? "good" : "warn"}>{allSurveyReady ? "Lengkap" : "Belum lengkap"}</Badge></div>

      {/* ================================================
            JENIS SURVEI
            ================================================ */}

      <div id="stage1-survey-work" />
      <div className="stage1-survey-container" aria-label="Jenis survei">
        <div className="calibration-survey-tabs">
          {scopedSurveyTypes.map((type) => (
            <button
              type="button"
              key={type}
              className={`wf-button ${activeSurvey === type ? "primary" : ""}`}
              onClick={() => changeSurvey(type)}
            >
              {type}

              <span
                className={`calibration-tab-status ${
                  isSurveyReady(type) ? "ready" : ""
                }`}
              >
                {surveyCalibrationDone(state, type) ? "Selesai ✓" : isSurveyReady(type) ? "Lengkap" : "Belum lengkap"}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* ================================================
            ALAT & PERSONEL TERSIMPAN
            ================================================ */}

      <div className="stage1-work-section" aria-label={`Alat dan personel ${activeSurvey}`}><div className="stage1-section-title"><h3>Alat & personel · {activeSurvey}</h3></div>
        <div className="calibration-panel-heading">
          <div>
            <strong>Penugasan yang sudah tersimpan</strong>

          </div>

          {canEditCalibration && !calFormOpen && (
            <Button
              id="button-open-calibration-form"
              kind="primary"
              disabled={serverMode&&!state.serverCalibration}
              onClick={beginAddCalibration}
            >
              <Plus size={13} />
              Tambah penugasan
            </Button>
          )}
        </div>

        {surveyRecords.length === 0 ? (
          <div className="wf-callout warn">
            Belum ada alat/personel yang ditugaskan untuk {activeSurvey}.
          </div>
        ) : (
          <div className="calibration-record-list">
            {surveyRecords.map((record) => {
              const ready = isCalibrationRecordReady(record);

              return (
                <details className="calibration-record-card" key={record.id}>
                  <summary>
                    <div className="calibration-record-summary">
                      <div>
                        <strong>{record.equipment}</strong>

                        <span>
                          {record.serialNumber}
                          {" · "}
                          {record.personInCharge}
                        </span>
                      </div>

                      <Badge tone={ready ? "good" : "warn"}>
                        {ready ? "Siap" : "Perlu dilengkapi"}
                      </Badge>
                    </div>
                  </summary>

                  <div className="calibration-record-detail">
                    <div className="package-readonly-grid">
                      <div>
                        <small>Jenis survei</small>
                        <strong>{record.surveyType}</strong>
                      </div>

                      <div>
                        <small>Kondisi</small>
                        <strong>{record.condition}</strong>
                      </div>

                      <div>
                        <small>Kalibrasi</small>
                        <strong>{record.calibrationKind}</strong>
                      </div>

                      <div>
                        <small>Kalibrasi terakhir</small>
                        <strong>{record.lastCalibrated}</strong>
                      </div>

                      <div>
                        <small>Berlaku sampai</small>
                        <strong>{record.dueDate}</strong>
                      </div>

                      <div>
                        <small>PIC / personel</small>
                        <strong>{record.personInCharge}</strong>
                      </div>
                    </div>

                    <div className="calibration-record-flags">
                      <Badge tone={record.qualificationValid ? "good" : "warn"}>
                        {record.qualificationValid
                          ? "Kualifikasi tercatat"
                          : "Kualifikasi belum tercatat"}
                      </Badge>

                      <Badge tone={record.trainingVerified ? "good" : "warn"}>
                        {record.trainingVerified
                          ? "Pelatihan tercatat"
                          : "Pelatihan belum tercatat"}
                      </Badge>
                    </div>

                    <div className="calibration-record-evidence">
                      <EvidenceAttachment
                        packageId={state.project.id}
                        evidenceId={`calibration-certificate-${record.id}`}
                        label="Sertifikat / bukti kalibrasi"
                        editable={false}
                        compact
                      />

                      <EvidenceAttachment
                        packageId={state.project.id}
                        evidenceId={`calibration-person-${record.id}`}
                        label="Bukti kualifikasi / pelatihan"
                        editable={false}
                        compact
                      />
                    </div>

                    {canEditCalibration && (
                      <div className="wf-toolbar">
                        <Button
                          id={`button-edit-calibration-${record.id}`}
                          disabled={serverMode&&state.serverCalibration?.statuses[record.id]!=="DRAFT"}
                          onClick={() => beginEditCalibration(record)}
                        >
                          Edit penugasan
                        </Button>
                      </div>
                    )}
                  </div>
                </details>
              );
            })}
          </div>
        )}
      </div>

      {/* ================================================
            FORM TAMBAH / EDIT
            hanya muncul ketika user meminta
            ================================================ */}

      {canEditCalibration && calFormOpen && (
        <section className="stage1-edit-form" aria-label="Form penugasan kalibrasi"><h3>{calEditId ? "Edit penugasan" : "Tambah penugasan"}</h3>
          {serverMode&&<div className="wf-callout" role="status">
            {lookupPending?'Memuat referensi alat dan personel…':currentLookup?.error?currentLookup.error:legacyServerEntry?'Referensi alat dan personel belum tersedia. Gunakan pencatatan manual jika diperlukan.':masterEnabled?'Pilih alat dan personel sesuai lingkup paket.':''}
            <button type="button" className="wf-button" disabled={lookupPending} onClick={()=>setMasterReload(n=>n+1)}>Muat ulang referensi</button>
          </div>}

          <div className="wf-fields">
            <Field label="Jenis survei">
              <select
                value={newCalibration.surveyType || activeSurvey}
                disabled={serverMode&&!!calEditId}
                onChange={(e) => {
                  const type = e.target.value as SurveyType;

                  setCalibrationSurvey(type);

                  setNewCalibration((previous) => ({
                    ...changeAssignmentEquipment(previous,dailyEquipment[type]?.[0] || "", ""),
                    lastCalibrated: "",
                    dueDate: "",
                    year: undefined,
                    condition: "",
                    surveyType: type,
                    equipment: serverMode ? "" : dailyEquipment[type]?.[0] || "",
                    equipmentMasterRef: undefined,
                    personnelMasterRef: undefined,
                    serverEquipmentId:undefined,serverPersonId:undefined,personInCharge:serverMode?"":previous.personInCharge,
                    serialNumber: '',
                    standardReference: '',
                    certificateReference: '',
                    qualificationValid: false,
                    trainingVerified: false,

                  }));
                }}
              >
                {scopedSurveyTypes.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </Field>

            {masterEnabled ? <Field label="Alat dari Data Master">
              <select value={newCalibration.serverEquipmentId??""} disabled={!!calEditId} onChange={e=>{
                const item=masterTools.find(t=>t.id===Number(e.target.value));
                if(item&&completeMasterTool(item))setNewCalibration(old=>selectMasterTool(old,item));
                else setNewCalibration(old=>({...changeAssignmentEquipment(old,"",""),serverEquipmentId:undefined}));
              }}>
                <option value="">Pilih alat</option>
                {positiveMasterId(newCalibration.serverEquipmentId)&&!masterTools.some(t=>t.id===newCalibration.serverEquipmentId)&&<option value={newCalibration.serverEquipmentId} disabled>{newCalibration.equipment} · Referensi terdahulu</option>}
                {masterTools.map(t=><option key={t.id} value={t.id} disabled={!completeMasterTool(t)}>{t.nama} · {t.nomor_seri||"Nomor seri belum ada"} · {masterStatusLabel(t.aktif)}{!completeMasterTool(t)?" · Metadata belum lengkap":""}</option>)}
              </select>
              {!calEditId&&!masterTools.some(completeMasterTool)&&<small>Belum ada alat yang lengkap untuk survei ini. Lengkapi Data Master melalui Admin.</small>}
            </Field> : <Field label="Alat">
              <select
                disabled={serverMode&&!legacyServerEntry}
                value={newCalibration.equipment || ""}
                onChange={(e) =>
                  setNewCalibration((previous) => changeAssignmentEquipment(previous,e.target.value,""))
                }
              >
                {serverMode&&<option value="">Pilih jenis alat</option>}
                {(
                  [...new Set([...(dailyEquipment[
                    (newCalibration.surveyType || activeSurvey) as SurveyType
                  ] || []), ...(newCalibration.equipment ? [newCalibration.equipment] : [])])]
                ).map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </Field>}

            {!serverMode&&assignmentOptions.tools.length > 0 && <Field label="Pilih alat dari Data Master">
              <select value="" onChange={e=>{const row=readAssignmentOptions().tools.find(r=>r.id===e.target.value);if(row)setNewCalibration(previous=>({...previous,...assignmentToolSnapshot(row)}));}}>
                <option value="">Pilih alat</option>{assignmentOptions.tools.map(r=><option key={r.id} value={r.id}>{r.name} · {r.fields.nomorSeri}</option>)}
              </select>
            </Field>}
            <Field label="Nomor seri">
              <input
                value={newCalibration.serialNumber || ""}
                readOnly={serverMode&&!legacyServerEntry}
                onChange={(e) =>
                  setNewCalibration((previous) => changeAssignmentEquipment(previous,previous.equipment??"",e.target.value))
                }
              />
            </Field>

            <Field label="Tahun alat">
              <input
                type="number"
                value={newCalibration.year || ""}
                readOnly={serverMode&&!legacyServerEntry}
                onChange={(e) =>
                  setNewCalibration((previous) => ({
                    ...previous,
                    year: Number(e.target.value),
                  }))
                }
              />
            </Field>

            <Field label="Kondisi">
              {masterEnabled?<input value={newCalibration.condition??""} readOnly/>:<select
                disabled={serverMode&&!legacyServerEntry}
                value={newCalibration.condition ?? "Baik"}
                onChange={(e) =>
                  setNewCalibration((previous) => ({
                    ...previous,
                    condition: e.target.value,
                  }))
                }
              >
                <option value="" disabled>Pilih kondisi aktual</option>
                <option>Baik</option>
                <option>Perlu servis</option>
                <option>Tidak layak</option>
              </select>}
            </Field>

            <Field label="Jenis kalibrasi">
              <select
                value={newCalibration.calibrationKind || "Referensi tahunan"}
                onChange={(e) =>
                  setNewCalibration((previous) => ({
                    ...previous,
                    calibrationKind: e.target
                      .value as CalibrationRecord["calibrationKind"],
                  }))
                }
              >
                <option>Referensi tahunan</option>
                <option>Relatif berkala</option>
              </select>
            </Field>

            {masterEnabled?<Field label="PIC / personel dari Data Master">
              <select value={newCalibration.serverPersonId??""} onChange={e=>{
                const person=masterEnabled.people.find(p=>p.id===Number(e.target.value));
                if(person)setNewCalibration(old=>selectMasterPerson(old,person));
                else setNewCalibration(old=>({...old,serverPersonId:undefined,personInCharge:"",qualificationValid:false,trainingVerified:false}));
              }}>
                <option value="">Pilih personel</option>
                {positiveMasterId(newCalibration.serverPersonId)&&!masterEnabled.people.some(p=>p.id===newCalibration.serverPersonId)&&<option value={newCalibration.serverPersonId} disabled>{newCalibration.personInCharge} · Referensi terdahulu</option>}
                {masterEnabled.people.map(p=><option key={p.id} value={p.id}>{p.nama} · {masterStatusLabel(p.aktif)}</option>)}
              </select>
              {!masterEnabled.people.length&&<small>Belum ada referensi personel yang tersedia untuk organisasi paket.</small>}
            </Field>:<Field label="PIC / personel">
              <input
                readOnly={serverMode&&!legacyServerEntry}
                value={newCalibration.personInCharge || ""}
                placeholder="Nama personel"
                onChange={(e) =>
                  setNewCalibration((previous) => ({
                    ...previous,
                    personInCharge: e.target.value,
                    personnelMasterRef: undefined,
                    qualificationValid: false,
                    trainingVerified: false,
                  }))
                }
              />
            </Field>}

            {!serverMode&&assignmentOptions.people.length > 0 && <Field label="Pilih personel dari Data Master">
              <select value="" onChange={e=>{const row=readAssignmentOptions().people.find(r=>r.id===e.target.value);if(row)setNewCalibration(previous=>({...previous,...assignmentPersonSnapshot(row)}));}}>
                <option value="">Pilih personel</option>{assignmentOptions.people.map(r=><option key={r.id} value={r.id}>{r.name} · {r.code}</option>)}
              </select>
            </Field>}
            <Field label="Kalibrasi terakhir">
              <input
                type="date"
                value={newCalibration.lastCalibrated ?? (serverMode?"":state.simulationDate)}
                onChange={(e) =>
                  setNewCalibration((previous) => ({
                    ...previous,
                    lastCalibrated: e.target.value,
                  }))
                }
              />
            </Field>

            <Field label="Berlaku sampai">
              <input
                type="date"
                value={newCalibration.dueDate ?? (serverMode?"":state.simulationDate)}
                onChange={(e) =>
                  setNewCalibration((previous) => ({
                    ...previous,
                    dueDate: e.target.value,
                  }))
                }
              />
            </Field>

            <Field label="Metode / standar kalibrasi">
              <input
                value={newCalibration.standardReference || ""}
                placeholder="Nomor / nama metode atau standar"
                onChange={(e) =>
                  setNewCalibration((previous) => ({
                    ...previous,
                    standardReference: e.target.value,
                  }))
                }
              />
            </Field>

            <Field label="Nomor / referensi sertifikat">
              <input
                value={newCalibration.certificateReference || ""}
                placeholder="Nomor sertifikat / dokumen"
                onChange={(e) =>
                  setNewCalibration((previous) => ({
                    ...previous,
                    certificateReference: e.target.value,
                  }))
                }
              />
            </Field>
          </div>

          <PersonnelQualificationCheck key={`${calFormRecordId}:${newCalibration.surveyType||activeSurvey}:${newCalibration.serverPersonId??newCalibration.personInCharge??''}`} survey={newCalibration.surveyType||activeSurvey} person={newCalibration.personInCharge??''} qualificationValid={!!newCalibration.qualificationValid} trainingVerified={!!newCalibration.trainingVerified} onApply={result=>setNewCalibration(previous=>({...previous,...result}))}/>

          <div className="calibration-form-evidence">
            <EvidenceAttachment
              packageId={state.project.id}
              evidenceId={`calibration-certificate-${calFormRecordId}`}
              label="Sertifikat / bukti kalibrasi"
              description="Unggah dokumen bila tersedia, atau catat nomor/referensi sertifikat pada form."
              editable
              compact
            />

            <EvidenceAttachment
              packageId={state.project.id}
              evidenceId={`calibration-person-${calFormRecordId}`}
              label="Bukti kualifikasi / pelatihan"
              description="Dokumen kualifikasi, kompetensi atau pelatihan personel."
              editable
              compact
            />
          </div>

          <div className="wf-toolbar calibration-form-actions">
            <Button
              id="button-cancel-calibration"
              onClick={cancelCalibrationForm}
            >
              Batal
            </Button>

            <Button
              id="button-save-calibration"
              kind="primary"
              disabled={serverMode&&(!state.serverCalibration||!masterOptions)}
              onClick={addCalibration}
            >
              {calEditId ? "Simpan Perubahan" : "Simpan Penugasan"}
            </Button>
          </div>
        </section>
      )}


      {serverMode&&!state.serverStage1Review&&<p className="wf-note">Rincian kalibrasi belum dapat dimuat. Muat ulang sebelum mengisi.</p>}
      {serverMode&&state.serverStage1Review&&activeSurvey==='PCI'&&<div className="wf-toolbar"><Field label="Metode PCI"><select value={calibrationMethod(state)??''} disabled={!!state.calibrationChecklist.PCI} onChange={e=>{if(e.target.value==='manual'||e.target.value==='ai'){writeLocal(pciCalibrationDraftKey(state.project.id),e.target.value);setSourceRevision(v=>v+1);setSourceCompletion(old=>({...old,PCI:false}));}}}><option value="" disabled>Pilih metode</option><option value="manual">PCI Manual</option><option value="ai">PCI AI</option></select></Field>{state.calibrationChecklist.PCI&&<Button id="button-reset-pci-calibration" onClick={()=>{const method=calibrationMethod(state);if(method)writeLocal(pciCalibrationDraftKey(state.project.id),method);setTypeCheck('PCI',false);}}>Ubah metode / perbarui checklist</Button>}</div>}
      {(!serverMode||state.serverStage1Review)&&(activeSurvey!=='PCI'||calibrationMethod(state))&&<details className="stage1-inspection"><summary>Isi checklist kalibrasi · {activeSurvey} <span className="stage1-inspection-hint">Buka formulir</span></summary><SourceAlignmentChecklist serverCalibrationDraft={serverMode} key={`${activeSurvey}-${calibrationMethod(state)??''}`} pciManual={activeSurvey==='PCI'&&serverMode?calibrationMethod(state)==='manual':state.productionTests.PCI.pciManual!==false}
        projectInfo={state.project}
        packageId={state.project.id}
        phase="calibration"
        surveyTypes={[activeSurvey]}
        role={state.role}
        editableRoles={["Penyedia Jasa / Ketua Tim"]}
        title={`Checklist Kalibrasi & Validasi · ${activeSurvey}`}
        defaultSurvey={activeSurvey}
        hideSurveySelector
        onCompletionChange={(survey,complete)=>setSourceCompletion(old=>old[survey]===complete?old:{...old,[survey]:complete})}
        onAnswersChanged={()=>{if(state.calibrationChecklist[activeSurvey])setTypeCheck(activeSurvey,false);}}
      />
        {canEditCalibration && <div className="wf-toolbar"><button type="button" className="wf-button primary" data-testid="button-save-source-calibration" disabled={!sourceCompletion[activeSurvey]} onClick={() => { if (canEditCalibration && sourceCompletion[activeSurvey]) { setTypeCheck(activeSurvey, true); setNotice(serverMode ? 'Penyimpanan hasil checklist sedang diproses.' : 'Hasil checklist tersimpan pada perangkat ini.'); } }}>Simpan hasil checklist {activeSurvey}</button></div>}
      </details>}

      {reviewSummary(false)}
      <div className="stage1-next-row"><span>{allSurveyReady ? "Persiapan kalibrasi lengkap" : `Masih ada ${scopedSurveyTypes.length - readySurveyCount} jenis survei yang perlu dilengkapi atau divalidasi`}</span>
        <Button id="button-stage1-next" kind="primary" disabled={!allSurveyReady} onClick={() => onNavigate("/entry:Validasi produksi")}>Lanjut ke Tahap 2 <ArrowRight size={13}/></Button>
      </div>

      <div className="stage1-document-link">{baAccess("kalibrasi", "Buka BA Kalibrasi & Validasi", 0, {survey:activeSurvey})}</div>
    </section>
  );
}
