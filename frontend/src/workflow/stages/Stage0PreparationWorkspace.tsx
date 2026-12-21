import {Stage0StepForm} from '../Stage0StepForm';
import '../stage0Workspace.css';
import { canEditPreparationChecklist } from '../preparationChecklistLock';
import {BalaiDecisionHistory} from '../BalaiDecisionHistory';
import {DocumentAttachments} from '../DocumentAttachments';
import {editPreparationAnswer} from '../../pages/serverPreparation';
import {PreparationItemRows} from '../PreparationItemRows';
import {ServerStage0Documents} from '../ServerStage0Documents';
import {usePersistedDraft} from '../../hooks/usePersistedDraft';
import {
  Activity,
  ArrowRight,
  BookOpen,
  Check,
  ClipboardCheck,
  FileCheck2,
  FileText,
  MapPinned,
} from "lucide-react";
import { useState } from "react";

import {
  ApprovalState,
  PreparationAnswer,
  CYCLE_PROTOCOLS,
  CYCLE_SHARED_PROTOCOLS,
  PREPARATION_COORDINATION,
  PREPARATION_DOCUMENTS,
  PREPARATION_FIELD_PLAN,
  PREPARATION_SOURCE_REVIEWS,
  SurveyType,
} from "../model";

import type { WorkflowStageProps } from "./stageSupport";
import { Badge, Button, Field, Panel, resetAuditLevels } from "./stageSupport";
import { useWorkflowStage } from "./useWorkflowStage";

import { preparationSubmissionEligibility } from '../preparationSubmissionPolicy';
export function Stage0PreparationWorkspace(props: WorkflowStageProps) {
  const { selection, state, onUpdate, setNotice, onNavigate } = props;
  const { commit, setPreparation, setCheck, heading, renderChecklist, goToBA } =
    useWorkflowStage(props);
  const [draft,setDraft]=usePersistedDraft<Record<string,string>>(`jala-ui-draft:${state.project.id}:${state.role}:Stage0PreparationWorkspace`,{});
  const saveText = (key: string, value: string) =>
    setDraft((old) => ({ ...old, [key]: value }));

  const saveAnswer = (group: Parameters<typeof editPreparationAnswer>[1], label:string, answer:PreparationAnswer, note:string) =>
    onUpdate(current=>editPreparationAnswer(current,group,label,answer,note), "Simpan checklist persiapan",label);
  const prep = state.project.preparation;
  const canPrepareInput = state.role === "Penyedia Jasa / Ketua Tim";
  const canReviewPreparation = state.role === "PIC Balai / Pengguna Jasa";
  const canEditChecklist = canEditPreparationChecklist(state.role, prep.reportApproval);
  const allItems = [
    ...PREPARATION_SOURCE_REVIEWS.map((x) => prep.sourceReviews[x]),
    ...PREPARATION_FIELD_PLAN.map((x) => prep.fieldPlan[x]),
    ...PREPARATION_COORDINATION.map((x) => prep.coordination[x]),
    ...PREPARATION_DOCUMENTS.map((x) => prep.documents[x]),
  ];
  const complete = allItems.filter(Boolean).length;
  const approve = (status: ApprovalState) => {
    if (status === "Diajukan" && state.role !== "Penyedia Jasa / Ketua Tim") {
      setNotice(
        "Peran Penyedia Jasa / Ketua Tim diperlukan untuk mengajukan laporan.", "error",
      );
      return;
    }
    if (status !== "Diajukan" && state.role !== "PIC Balai / Pengguna Jasa") {
      setNotice(
        "Peran PIC Balai / Pengguna Jasa diperlukan untuk meninjau laporan.", "error",
      );
      return;
    }
    if (status !== "Diajukan" && prep.reportApproval !== "Diajukan") {
      setNotice(
        "Ajukan laporan terlebih dahulu sebelum revisi atau persetujuan.", "error",
      );
      return;
    }
    if (status === "Diajukan") {
      const eligibility = preparationSubmissionEligibility(prep.reportApproval, complete, allItems.length);
      if (!eligibility.allowed) { setNotice(eligibility.reason, "error"); return; }
    }
    if (status === 'Perlu Revisi' && !(draft.reviewerNote ?? prep.reviewerNote).trim()) {
      setNotice('Alasan perbaikan persiapan wajib diisi.', 'error'); return;
    }
    setPreparation(
      (p) => ({
        ...p,
        reportApproval: status,
        reviewerNote: draft.reviewerNote ?? p.reviewerNote,
      }),
      `Status laporan pendahuluan: ${status}`,
      state.project.packageName,
      `Status persiapan menjadi ${status}`,
    );
  };
  const savePackage = () => {
    if (state.role !== "Penyedia Jasa / Ketua Tim") {
      setNotice(
        "Peran Penyedia Jasa diperlukan untuk mengubah ruang lingkup paket.",
      );
      return;
    }
    const packageName = draft.packageName ?? state.project.packageName;
    const spmkDate = draft.spmkDate ?? state.project.spmkDate;
    const contractor = draft.contractor ?? state.project.contractor;
    const satker = draft.satker ?? state.project.satker;
    const ppk = draft.ppk ?? state.project.ppk;
    const balai = draft.balai ?? state.project.balai;
    const semester =
      (draft.semester as "Semester I" | "Semester II") ??
      state.project.semester;
    const surveyTypes = (draft.types ?? state.project.surveyTypes.join("|"))
      .split("|")
      .filter(Boolean) as SurveyType[];
    const routes = (draft.routes ?? state.project.routes.join(", "))
      .split(",")
      .map((route) => route.trim())
      .filter(Boolean);
    if (!surveyTypes.length || !routes.length) {
      setNotice("Paket memerlukan minimal satu jenis survei dan satu ruas.");
      return;
    }
    const packageChanged =
      packageName !== state.project.packageName ||
      spmkDate !== state.project.spmkDate ||
      contractor !== state.project.contractor ||
      satker !== state.project.satker ||
      ppk !== state.project.ppk ||
      balai !== state.project.balai ||
      semester !== state.project.semester ||
      routes.join("|") !== state.project.routes.join("|") ||
      surveyTypes.join("|") !== state.project.surveyTypes.join("|");
    const scopeChanged =
      routes.join("|") !== state.project.routes.join("|") ||
      surveyTypes.join("|") !== state.project.surveyTypes.join("|");
    // Perubahan administratif tidak membatalkan pemeriksaan teknis. Perubahan lingkup harus ditinjau ulang.
    commit(
      "Simpan konfigurasi paket",
      state.project.id,
      (s) => {
        const allowedProtocolKeys = new Set(
          surveyTypes.flatMap((type) =>
            CYCLE_PROTOCOLS[type].map((protocol) => `${type} · ${protocol}`),
          ),
        );
        const checkedProtocols = Object.fromEntries(
          Object.entries(s.cycle.checkedProtocols).filter(
            ([key]) =>
              CYCLE_SHARED_PROTOCOLS.includes(key) ||
              allowedProtocolKeys.has(key),
          ),
        );
        const cycle = scopeChanged
          ? {
              ...s.cycle,
              selectedTypes: s.cycle.selectedTypes.filter((type) =>
                surveyTypes.includes(type),
              ),
              checkedProtocols: Object.fromEntries([
                ...surveyTypes.flatMap((type) =>
                  CYCLE_PROTOCOLS[type].map((protocol) => [
                    `${type} · ${protocol}`,
                    false,
                  ]),
                ),
                ...CYCLE_SHARED_PROTOCOLS.map((protocol) => [protocol, false]),
              ]),
              iriCoefficientVariation: null,
              pciAiStandardDeviation: null,
              reRatingStatus: "Belum Diperiksa" as const,
              consistency: "Belum Diperiksa" as const,
              bridgeFieldValidation: false,
              finalPeriodValidation: false,
              certificateId: "",
            }
          : {
              ...s.cycle,
              selectedTypes: s.cycle.selectedTypes.filter((type) =>
                surveyTypes.includes(type),
              ),
              checkedProtocols,
            };
        return {
          ...s,
          project: {
            ...s.project,
            packageName,
            spmkDate,
            contractor,
            satker,
            ppk,
            balai,
            semester,
            routes,
            surveyTypes,
            preparation: {
              ...s.project.preparation,
              reportApproval: scopeChanged
                ? "Draft"
                : s.project.preparation.reportApproval,
            },
          },
          cycle,
          calibrationChecklist: scopeChanged
            ? ({
                ...s.calibrationChecklist,
                ...Object.fromEntries(surveyTypes.map((type) => [type, false])),
              } as Record<SurveyType, boolean>)
            : s.calibrationChecklist,
          productionApproval: scopeChanged ? "Draft" : s.productionApproval,
          productionApprovalBa: scopeChanged ? "" : s.productionApprovalBa,
          bridgeInspectionPermit: scopeChanged
            ? false
            : s.bridgeInspectionPermit,
          submission: scopeChanged
            ? {
                ...s.submission,
                validationStatus: "Draft",
                validationMessage:
                  "Ruang lingkup paket berubah; jalankan ulang validasi dan audit.",
              }
            : s.submission,
          audits: scopeChanged ? resetAuditLevels() : s.audits,
          acceptance: scopeChanged
            ? {
                ...s.acceptance,
                terms: s.acceptance.terms.map((term) => ({
                  ...term,
                  complete: false,
                })),
                semesterTwoRevalidation: false,
                finalReport: false,
                finalAcceptance: false,
              }
            : s.acceptance,
        };
      },
      scopeChanged
        ? "Lingkup teknis berubah; pemeriksaan dan keputusan terkait perlu diulang."
        : packageChanged
          ? "Identitas paket diperbarui tanpa menghapus persetujuan teknis."
          : "Ruang lingkup paket tersimpan tanpa perubahan",
    );
  };
  return (
    <>
      {heading(
        "Tahap 0 · persiapan",
        "Survei pendahuluan & persiapan QA/QC",
        "",
      )}
      <div className="stage0-compact-status" role="status">
        <span><strong>Status</strong> {prep.reportApproval}</span>
        <span><strong>Persiapan</strong> {complete}/{allItems.length}</span>

      </div>
      <div id="stage0-role-work" />
      <button type="button" className="wf-button" onClick={()=>goToBA("penerimaan",0,{survey:"Survei Pendahuluan"})}>BA Penerimaan Survei Pendahuluan</button>
      {state.role === "Penyedia Jasa / Ketua Tim" ? (
        <div className="workflow-role-block provider">




          {!canEditChecklist && <div className="stage0-status-message" role="status">{prep.reportApproval === 'Diajukan' ? 'Menunggu pemeriksaan Balai.' : 'Persiapan telah disetujui.'}</div>}
          <Stage0StepForm locked={!canEditChecklist} status={prep.reportApproval} steps={[
              {id:'source',title:'Telaah data awal',complete:PREPARATION_SOURCE_REVIEWS.filter(item=>!!prep.sourceReviews[item]).length,total:PREPARATION_SOURCE_REVIEWS.length,content:state.serverPreparation ? <PreparationItemRows key={state.project.id} state={state} group="sourceReviews" items={PREPARATION_SOURCE_REVIEWS} editable={canEditChecklist} onSave={(k,v,n)=>saveAnswer("sourceReviews",k,v,n)}/> : renderChecklist(
              "Telaah data awal",
              BookOpen,
              PREPARATION_SOURCE_REVIEWS,
              prep.sourceReviews,
              (k, v) => setCheck("sourceReviews", k, v),
              !canEditChecklist,
              true,
            )},
              {id:'plan',title:'Rencana survei lapangan',complete:PREPARATION_FIELD_PLAN.filter(item=>!!prep.fieldPlan[item]).length,total:PREPARATION_FIELD_PLAN.length,content:state.serverPreparation ? <PreparationItemRows key={state.project.id} state={state} group="fieldPlan" items={PREPARATION_FIELD_PLAN} editable={canEditChecklist} onSave={(k,v,n)=>saveAnswer("fieldPlan",k,v,n)}/> : renderChecklist(
              "Rencana survei lapangan",
              MapPinned,
              PREPARATION_FIELD_PLAN,
              prep.fieldPlan,
              (k, v) => setCheck("fieldPlan", k, v),
              !canEditChecklist,
              true,
            )},
              {id:'coordination',title:'Koordinasi & uji kesiapan',complete:PREPARATION_COORDINATION.filter(item=>!!prep.coordination[item]).length,total:PREPARATION_COORDINATION.length,content:state.serverPreparation ? <PreparationItemRows key={state.project.id} state={state} group="coordination" items={PREPARATION_COORDINATION} editable={canEditChecklist} onSave={(k,v,n)=>saveAnswer("coordination",k,v,n)}/> : renderChecklist(
              "Koordinasi & uji kesiapan",
              Activity,
              PREPARATION_COORDINATION,
              prep.coordination,
              (k, v) => setCheck("coordination", k, v),
              !canEditChecklist,
              true,
            )},
              {id:'documents',title:'Dokumen pendahuluan',complete:PREPARATION_DOCUMENTS.filter(item=>!!prep.documents[item]).length,total:PREPARATION_DOCUMENTS.length,content:state.serverPreparation ? <PreparationItemRows key={state.project.id} state={state} group="documents" items={PREPARATION_DOCUMENTS} editable={canEditChecklist} onSave={(k,v,n)=>saveAnswer("documents",k,v,n)}/> : renderChecklist(
              "Dokumen pendahuluan",
              FileCheck2,
              PREPARATION_DOCUMENTS,
              prep.documents,
              (k, v) => setCheck("documents", k, v),
              !canEditChecklist,
              true,
            )}
            ]} />

          {!state.serverPreparation && <section id="stage0-attachments" className="stage0-section-anchor"><h3>Dokumen pendukung</h3>

          {state.serverPreparation?<ServerStage0Documents state={state} categories={['Laporan Pendahuluan','Program Mutu / Quality Management Plan','RMPK','RKK','RMLLP','Bukti Koordinasi']} editable={canEditChecklist}/>:<DocumentAttachments scope={`${state.project.id}:stage0`} categories={['Laporan Pendahuluan','Program Mutu / Quality Management Plan','RMPK','RKK','RMLLP','Bukti Koordinasi']} legacyEvidenceIds={['stage0-laporan-pendahuluan','stage0-program-mutu','stage0-rmpk','stage0-rkk','stage0-rmllp','stage0-koordinasi']} editable={canEditChecklist}/>}

          </section>}
          <div id="stage0-decision" className="stage0-section-anchor" />
          <Panel title="Pengajuan ke PIC Balai" icon={ArrowRight}>
            <div className="workflow-action-copy">
              <strong>{complete === allItems.length ? 'Checklist lengkap' : `${allItems.length - complete} butir belum lengkap`}</strong>
            </div>

            {prep.reviewerNote && (
              <div className="review-note important">
                <small>CATATAN PIC BALAI</small>
                <strong>Hasil review: {prep.reportApproval}</strong>
                <p>{prep.reviewerNote}</p>
              </div>
            )}

            <div className="wf-toolbar" style={{ marginTop: 12 }}>
              <Button
                id="button-prep-submit"
                kind="primary"
                disabled={!preparationSubmissionEligibility(prep.reportApproval, complete, allItems.length).allowed}
                onClick={() => approve("Diajukan")}
              >
                <ArrowRight size={13} />
                {prep.reportApproval === "Disetujui"
                   ? "Sudah Disetujui Balai"
                   : prep.reportApproval === "Diajukan"
                     ? "Menunggu Review"
                     : "Ajukan untuk Review"}
              </Button>
            </div>
          </Panel>
        </div>
      ) : (
        <div className="workflow-role-block reviewer" data-stage0-view={canReviewPreparation ? 'balai' : state.role === 'Direktorat / Pusat' ? 'direktorat' : 'admin'}>
          <div id="stage0-decision" className="stage0-section-anchor" />
          {canReviewPreparation ? (
            <Panel title="Pemeriksaan persiapan" icon={ClipboardCheck}>
              {prep.reportApproval !== 'Diajukan' ? (
                <div className="stage0-status-message" role="status">
                  {prep.reportApproval === 'Draft' ? 'Belum ada pengajuan Penyedia.' : `Status terakhir: ${prep.reportApproval}.`}
                </div>
              ) : (
                <div className="stage0-review-summary">
                  <strong>Pengajuan siap diperiksa</strong>
                  <span>{complete}/{allItems.length} butir persiapan tercatat</span>
                </div>
              )}
              {prep.reportApproval === 'Diajukan' && (
                <Field label="Hasil pemeriksaan" full>
                  <textarea
                    data-testid="input-prep-review-note"
                    value={draft.reviewerNote ?? prep.reviewerNote}
                    onChange={(e) => saveText('reviewerNote', e.target.value)}
                    placeholder="Catatan keputusan atau alasan perbaikan"
                  />
                </Field>
              )}
              {prep.reportApproval !== 'Diajukan' && prep.reviewerNote && (
                <div className="review-note"><strong>Hasil terakhir</strong><p>{prep.reviewerNote}</p></div>
              )}
              <div className="wf-toolbar stage0-review-actions">
                {prep.reportApproval === 'Diajukan' && (
                  <Button id="button-prep-save-note" onClick={() => setPreparation(p => ({...p, reviewerNote: draft.reviewerNote ?? p.reviewerNote}), 'Simpan catatan persiapan', state.project.id, 'Catatan tersimpan tanpa mengubah keputusan.')}>Simpan Catatan</Button>
                )}
                <Button id="button-prep-revise" kind="danger" disabled={prep.reportApproval !== 'Diajukan'} onClick={() => approve('Perlu Revisi')}>Minta Perbaikan</Button>
                <Button id="button-prep-approve" disabled={complete !== allItems.length || prep.reportApproval !== 'Diajukan'} onClick={() => approve('Disetujui')}><Check size={13} /> Setujui Persiapan</Button>
              </div>
            </Panel>
          ) : state.role === 'Direktorat / Pusat' ? (
            <section className="stage0-monitor" aria-label="Pemantauan persiapan">
              <h3>Hasil persiapan</h3>
              <dl>
                <div><dt>Paket</dt><dd>{state.project.packageName}</dd></div>
                <div><dt>Hasil Balai</dt><dd>{prep.reportApproval}</dd></div>
                <div><dt>Checklist tercatat</dt><dd>{complete}/{allItems.length}</dd></div>
              </dl>
              {prep.reviewerNote && <p className="stage0-review-result"><strong>Catatan Balai</strong> {prep.reviewerNote}</p>}
            </section>
          ) : (
            <section className="stage0-monitor" aria-label="Administrasi persiapan">
              <h3>Administrasi paket</h3>
              <dl>
                <div><dt>Paket</dt><dd>{state.project.packageName}</dd></div>
                <div><dt>Balai</dt><dd>{state.project.balai || 'Belum tercatat'}</dd></div>
                <div><dt>SPMK</dt><dd>{state.project.spmkDate || 'Belum tercatat'}</dd></div>
                <div><dt>Status persiapan</dt><dd>{prep.reportApproval}</dd></div>
              </dl>
            </section>
          )}
          {!state.serverPreparation && (canReviewPreparation || state.role === 'Direktorat / Pusat') ? (
            <section id="stage0-attachments" className="stage0-section-anchor">
              <h3>Bukti persiapan</h3>
              {state.serverPreparation?<ServerStage0Documents state={state} categories={['Laporan Pendahuluan','Program Mutu / Quality Management Plan','RMPK','RKK','RMLLP','Bukti Koordinasi']} editable={false}/>:<DocumentAttachments scope={`${state.project.id}:stage0`} categories={['Laporan Pendahuluan','Program Mutu / Quality Management Plan','RMPK','RKK','RMLLP','Bukti Koordinasi']} legacyEvidenceIds={['stage0-laporan-pendahuluan','stage0-program-mutu','stage0-rmpk','stage0-rkk','stage0-rmllp','stage0-koordinasi']} editable={false}/>}
            </section>
          ) : null}
          <details className="stage0-readonly-checklists">
            <summary>Rincian persiapan ({complete}/{allItems.length})</summary>
            <div className="stage0-review-groups" aria-label="Rincian isian Penyedia">
              {([
                ['Telaah data awal', PREPARATION_SOURCE_REVIEWS, prep.sourceReviews, 'sourceReviews'],
                ['Rencana survei lapangan', PREPARATION_FIELD_PLAN, prep.fieldPlan, 'fieldPlan'],
                ['Koordinasi dan uji kesiapan', PREPARATION_COORDINATION, prep.coordination, 'coordination'],
                ['Dokumen pendahuluan', PREPARATION_DOCUMENTS, prep.documents, 'documents'],
              ] as const).map(([title, items, answers, group]) => (
                <section key={title} className="stage0-review-group">
                  <details className="stage0-review-group-detail">
                    <summary><span>{title}</span><span className="stage0-group-count">{items.filter((item) => answers[item]).length}/{items.length} terisi</span></summary>
                    {state.serverPreparation && (canReviewPreparation || state.role === "Direktorat / Pusat") ? <PreparationItemRows key={state.project.id} state={state} group={group} items={items} editable={false}/> : <ul className="v2-checklist-results stage0-compact-results">
                      {items.map((item) => <li key={item}><span>{item}</span><strong className={answers[item] ? 'is-complete' : 'is-pending'}>{answers[item] ? 'Terisi' : 'Belum'}</strong></li>)}
                    </ul>}
                  </details>
                </section>
              ))}
            </div>
          </details>
        </div>
      )}
      <BalaiDecisionHistory state={state} stage="Tahap 0"/>
    </>
  );
}
