import "../documents/documents.css";
import { BA_SAVE_FAILED, BA_SERVER_LOADED } from "./serverBa";
import {scopedAutofill} from './scopedAutofill';
import {canAutofillLiveSource} from './scopedSource';
import type {Principal} from '../repository/contracts';
import {canReadDocument} from './documentAccess';
import {baAttachmentScope, documentIdentityKey, baDownloadFilename} from './documentIdentity';
import { Save, Eye, Download, ArrowLeft } from "lucide-react";
import { documentIdentityErrors } from "./documentContext09";
import { DocumentSourceEvidence } from "./DocumentSourceEvidence";
import { legacyDocumentNotes } from "./legacyDocumentNotes";
import { DocumentReviewSummary } from "./DocumentReviewSummary";
import { documentPurposes, documentTitles } from "../documents/documentCatalog";
import { baFieldErrors } from "./fieldValidation";
import { DocumentAttachments } from "../DocumentAttachments";
import { ATTACHMENT_CHANGED } from "../repository/attachmentRepository";
import { technicalFields } from "./technicalMapping";
import { useEffect, useRef, useState } from "react";
import { renderAsync } from "docx-preview";
import {
  INITIAL_WORKFLOW,
  type OperationalWorkflowState,
  type SurveyType,
} from "../model";
import {
  BA_TEMPLATES,
  fieldsFor,
  automaticFields,
  fillDocx,
  loadTemplate,
} from "./docxEngine";
import {
  documentRepository,
  type BaIdentity,
  type BaVersion,
} from "./documentRepository";
import {
  documentActors,
  DOCUMENT_STATUS_LABELS,
  documentActionErrors,
  documentFingerprint,
  type DocumentAction,
} from "./documentWorkflow";
import {
  saveDocumentDraft,
  saveDraftVersion,
  transitionDocument,
} from "./documentService";
import { BaTemplateFields } from "./BaTemplateFields";
import { periodRange } from "../stages/periodSchedule";
import { attachmentCategories, historicalFields } from "./p5EditorPolicy";
export function saveBlob(bytes: Uint8Array, name: string) {
  const url = URL.createObjectURL(
    new Blob([new Uint8Array(bytes)], {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function AuthorizedBaDocumentEditor({
  state,
  identity,
  principal,
  onBack,
}: {
  state: OperationalWorkflowState;
  identity: BaIdentity;
  principal: Principal;
  onBack: () => void;
}) {
  const [, refreshAttachments] = useState(0);
  useEffect(() => {
    const changed = () => refreshAttachments((old) => old + 1);
    window.addEventListener(ATTACHMENT_CHANGED, changed);
    return () => window.removeEventListener(ATTACHMENT_CHANGED, changed);
  }, []);
  const template = BA_TEMPLATES.find((t) => t.id === identity.kind)!;
  const stored = documentRepository.read(identity);
  const [draft, setDraft] = useState(stored.draft),
    [versions, setVersions] = useState(stored.versions),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [section, setSection] = useState<"isi" | "sumber" | "lampiran" | "pratinjau" | "riwayat">("isi"),
    [note, setNote] = useState("");
  const preview = useRef<HTMLDivElement>(null),
    latest = versions.at(-1);
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key && !event.key.startsWith("jala-ba-source-v1:")) return;
      const next = documentRepository.read(identity);
      setDraft(next.draft);
      setVersions(next.versions);
      setNotice(
        "Dokumen diperbarui dari tab lain. Periksa revisi sebelum melanjutkan.",
      );
      preview.current?.replaceChildren();
    };
    // Logged in: the record arrives from the server after the first render; a failed save shows the server again.
    const loaded = (event: Event) => {
      if ((event as CustomEvent<{ packageId: string }>).detail?.packageId !== identity.packageId) return;
      const next = documentRepository.read(identity);
      setDraft(next.draft);
      setVersions(next.versions);
    };
    const failed = (event: Event) => {
      const detail = (event as CustomEvent<{ packageId: string; message: string }>).detail;
      if (detail?.packageId === identity.packageId) setNotice(`Berita acara gagal disimpan ke server: ${detail.message}. Data dimuat ulang dari server.`);
    };
    window.addEventListener("storage", sync);
    window.addEventListener(BA_SERVER_LOADED, loaded);
    window.addEventListener(BA_SAVE_FAILED, failed);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener(BA_SERVER_LOADED, loaded);
      window.removeEventListener(BA_SAVE_FAILED, failed);
    };
  }, [
    identity.packageId,
    identity.kind,
    identity.period,
    identity.survey,
    identity.auditLevel,
    identity.acceptanceScope,
    identity.activityRef,
  ]);
  const selected =
    identity.period === (state.activeCyclePeriod ?? 1)
      ? state.cycle
      : (state.cycleHistory?.[String(identity.period)] ?? {
          ...INITIAL_WORKFLOW.cycle,
          selectedTypes: state.project.surveyTypes,
          certificateId: "",
          periodCompleted: false,
        });
  const context = identity.period > 0 ? { ...state, cycle: selected, activeCyclePeriod: identity.period } : state;
  const range =
    identity.period > 0
      ? periodRange(
          state.project.id,
          identity.period,
          state.project.surveyStartDate,
          state.project.surveyEndDate,
        )
      : {
          start: state.project.surveyStartDate ?? "",
          end: state.project.surveyEndDate ?? "",
        };
  const automatic = canAutofillLiveSource(identity) ? {
    ...automaticFields(
      template,
      context,
      identity.survey as SurveyType,
      range,
      identity.auditLevel as 1 | 2 | 3,
    ),
    ...technicalFields(
      template,
      context,
      identity.survey as SurveyType,
      range,
      identity.auditLevel,
    ),
  } : scopedAutofill(template,state,identity);
  const identityErrors = documentIdentityErrors(state, identity);
  const actors = documentActors(identity),
    locked =
      latest?.status === "submitted-local" ||
      latest?.status === "reviewed-local",
    editable =
      !identityErrors.length && actors.authors.includes(state.role) && !locked;
  const values: Record<string, string> = locked
    ? latest.fields
    : { ...draft, ...automatic, __year: draft.__year ?? "" };
  const fields = fieldsFor(template, identity.survey as SurveyType),
    missing = baFieldErrors(
      identity.kind,
      identity.survey as SurveyType,
      values,
    );
  const categories = attachmentCategories(template, identity.survey, fields);
  const fingerprint = documentFingerprint(context, identity);
  const stale =
    !!latest?.sourceFingerprint && latest.sourceFingerprint !== fingerprint;
  const valuesSignature = JSON.stringify(values);
  useEffect(() => {
    preview.current?.replaceChildren();
  }, [fingerprint, valuesSignature]);
  function update(id: string, value: string) {
    if (!editable) return;
    try {
      saveDocumentDraft(context, identity, { ...draft, [id]: value }, principal);
      setDraft((old) => ({ ...old, [id]: value }));
      setNotice("Draft tersimpan di perangkat.");
    } catch (error) {
      setNotice(String(error));
    }
  }
  function save() {
    if (!editable) return;
    try {
      saveDraftVersion(
        context,
        identity,
        values,
        template.sha256,
        latest?.version ?? 0,
        principal,
      );
      setVersions(documentRepository.read(identity).versions);
      setNotice("Revisi draft tersimpan di perangkat.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    }
  }
  function act(action: DocumentAction) {
    if (!canAct(action) || state.role === "Admin") return;
    try {
      transitionDocument(
        context,
        identity,
        action,
        values,
        template.sha256,
        missing.length,
        note,
        latest?.version ?? 0,
        principal,
      );
      setVersions(documentRepository.read(identity).versions);
      setNote("");
      setNotice("Status dokumen diperbarui. BA belum disahkan.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    }
  }
  async function generate(download = false, version?: BaVersion) {
    if (!download) setSection("pratinjau");
    setBusy(true);
    setNotice("");
    try {
      if (!download) preview.current?.replaceChildren();
      const exportFields = historicalFields(template.sha256, values, version);
      const bytes = fillDocx(
        await loadTemplate(template),
        template,
        exportFields,
        identity.survey as SurveyType,
      );
      if (download) {
        saveBlob(
          bytes,
          baDownloadFilename(identity, version?.version ?? latest?.version ?? 0),
        );
        setNotice("Draft DOCX diunduh. Belum ditandatangani.");
      } else if (preview.current) {
        preview.current.replaceChildren();
        await renderAsync(
          new Blob([new Uint8Array(bytes)]),
          preview.current,
          undefined,
          { inWrapper: true, renderHeaders: true, renderFooters: true },
        );
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }
  const actions: DocumentAction[] =
    latest?.status === "submitted-local"
      ? ["approve", "revise", "reject"]
      : latest?.status === "reviewed-local"
        ? ["reopen"]
        : ["submit"];
  const labels: Record<DocumentAction, string> = {
    submit: "Ajukan pemeriksaan BA",
    approve: "Selesaikan pemeriksaan BA",
    revise: "Minta revisi BA",
    reject: "Tolak BA",
    reopen: "Buka revisi baru",
  };
  const canAct = (action: DocumentAction) =>
    state.role !== "Admin" && !identityErrors.length &&
    (action === "submit" &&
    (identity.kind === "duaMingguan" || identity.kind === "bertahap")
      ? state.role === "Penyedia Jasa / Ketua Tim"
      : action === "submit" || action === "reopen"
        ? actors.authors.includes(state.role)
        : actors.reviewer === state.role);
  const waitingReview = latest?.status === "submitted-local";
  const myReview = waitingReview && actors.reviewer === state.role;
  const needsRevision =
    latest?.status === "revision-requested-local" ||
    latest?.status === "rejected-local";
  const workflowGuidance = myReview
    ? actors.authors.includes(state.role)
      ? "Periksa isi dan bukti, lalu catat hasil pemeriksaan internal."
      : "Periksa isi dan bukti sebelum mencatat keputusan."
    : needsRevision && actors.authors.includes(state.role)
      ? `Dokumen ${latest?.status === "rejected-local" ? "ditolak" : "perlu revisi"}. Baca alasan pemeriksa, lengkapi bagian yang diminta, simpan revisi, lalu ajukan ulang.`
      : waitingReview
        ? `Menunggu pemeriksaan ${actors.reviewer}.`
        : editable
          ? "Lengkapi isian dan lampiran sebelum mengajukan BA."
          : "Dokumen tersedia untuk dibaca.";
  const permittedActions = actions.filter(canAct).map(action => ({ action, errors: [...new Set(documentActionErrors(context, identity, action, latest, missing.length, note, values))] }));
  const blockers = [...new Set(permittedActions.flatMap(item=>item.errors))];
  const oldNotes = legacyDocumentNotes(identity);
  return (
    <>
      <section className="wf-panel b-ba-editor">
        <div className="wf-panel-head">
          <h2>{documentTitles[identity.kind]}</h2>
          <span className="wf-status info">
            {!latest && !Object.keys(draft).length
              ? "Belum disusun"
              : DOCUMENT_STATUS_LABELS[latest?.status ?? "local-draft"]}
          </span>
        </div>
        <div className="wf-body">
          <div className="ba-status-strip">
            <span>{missing.length ? `${missing.length} isian wajib belum lengkap` : "Isian wajib lengkap"}</span>
            <span>
              {actors.authors.includes(actors.reviewer)
                ? "Pemeriksa internal: "
                : "Pemeriksa: "}
              {actors.reviewer}
            </span>
            <span>Belum disahkan resmi · bukan tanda tangan elektronik</span>
          </div>
          <p className="wf-note">Sumber otomatis hanya digunakan bila ada rekaman yang sesuai; isian yang belum memiliki sumber harus dilengkapi pemegang kewenangan. Perubahan data sumber dapat membuat pemeriksaan versi lama perlu diulang.</p>
          {stale && (
            <p role="alert" className="wf-callout warn">
              Data pemeriksaan berubah. Perbarui BA sebelum pengajuan berikutnya.
            </p>
          )}
          {latest?.reviewNote && (
            <p className="wf-callout">
              Catatan pemeriksaan: {latest.reviewNote}
            </p>
          )}
          {identityErrors.length > 0 && (
            <p role="alert" className="wf-callout warn">
              {identityErrors.join(" ")}
            </p>
          )}
          <details className="b-note b-ba-purpose">
            <summary>Tujuan & ketentuan format</summary>
            <p>{documentPurposes[identity.kind]}</p>
          </details>
          <div className="document-summary-grid">
            <dl>
              <dt>Konteks</dt>
              <dd>
                {state.project.packageName} · {state.project.balai}
                <small>
                  {identity.survey} ·{" "}
                  {identity.period ? `Periode ${identity.period}` : ""}
                  {identity.acceptanceScope ? (identity.acceptanceScope === "final" ? "Penerimaan akhir" : `Termin ${identity.acceptanceScope}`) : ""}
                  {identity.activityRef ? `Kegiatan ${identity.activityRef}` : ""}
                </small>
              </dd>
            </dl>
            <dl>
              <dt>Penyiap dokumen</dt>
              <dd>{actors.authors.join(" / ")}</dd>
            </dl>
            <dl>
              <dt>Langkah berikutnya</dt>
              <dd>
                <span role="status">{workflowGuidance}</span>
              </dd>
            </dl>
          </div>
          <div className="wf-toolbar">
            {editable && (
              <button className="wf-button" disabled={busy} onClick={save}>
                <Save size={15} />
                Simpan versi draft
              </button>
            )}
            <button
              className="wf-button"
              disabled={busy}
              onClick={() => generate()}
            >
              <Eye size={15} />
              Pratinjau DOCX
            </button>
            <button
              className="wf-button"
              disabled={
                busy || (!editable && !latest && !Object.keys(draft).length)
              }
              onClick={() => generate(true)}
            >
              <Download size={15} />
              Unduh DOCX draft
            </button>
            <button type="button" className="wf-button" onClick={onBack}>
              <ArrowLeft size={15} />
              Kembali ke halaman sebelumnya
            </button>
          </div>
          {permittedActions.length > 0 && <section className="dm-decision-panel" aria-label={myReview ? "Keputusan pemeriksaan" : "Tindak lanjut dokumen"}>
            <h3>{myReview ? "Keputusan pemeriksaan" : "Tindak lanjut dokumen"}</h3>
          {myReview && (
              <label className="wf-field">
                {identity.kind === "bertahap" ? "Catatan pemeriksaan dan tindak lanjut (wajib untuk hasil dengan temuan atau catatan)" : "Catatan pemeriksaan (wajib jika meminta revisi atau menolak)"}
                <textarea
                  aria-label="Catatan pemeriksaan BA"
                  rows={3}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Bagian yang perlu diperbaiki dan rujukan bukti"
                />
              </label>
            )}
          <div className="dm-decision-actions">
            {permittedActions.map(({action,errors}) => <button key={action} type="button" className={`wf-button ${action === "submit" || action === "approve" ? "primary" : ""}`} disabled={busy || !!errors.length} title={errors.join(" ")} onClick={()=>act(action)}>{labels[action]}</button>)}
          </div>
          {blockers.length > 0 && <details className="dm-decision-requirements"><summary>{blockers.length} persyaratan tindakan belum terpenuhi</summary><ul>{blockers.map(error=><li key={error}>{error}<small>{permittedActions.filter(item=>item.errors.includes(error)).map(item=>labels[item.action]).join(" · ")}</small></li>)}</ul></details>}
          </section>}
          {notice && (
            <p role="status" className="wf-callout">
              {notice}
            </p>
          )}
          <nav className="dm-editor-nav" aria-label="Bagian dokumen">
            {([ ["isi", editable ? "Lengkapi isian template" : "Isi BA"], ["sumber", "Data sumber"], ["lampiran", "Lampiran"], ["pratinjau", "Pratinjau"], ["riwayat", `Riwayat (${versions.length})`] ] as const).map(([id,label]) => (
              <button key={id} type="button" aria-current={section === id ? "page" : undefined} onClick={() => setSection(id)}>{label}</button>
            ))}
          </nav>
          <div hidden={section !== "isi"} className="dm-editor-content">
          {editable && identity.kind === "penerimaan" && (
            <label className="wf-field">
              Tahun pelaksanaan BA · wajib untuk draft
              <input
                aria-label="Tahun pelaksanaan BA"
                type="number"
                min={1900}
                max={2200}
                disabled={!editable}
                value={values.__year ?? ""}
                onChange={(event) => update("__year", event.target.value)}
              />
            </label>
          )}
          {!editable && identity.kind === "penerimaan" && <div className="dm-review-year"><strong>Tahun pelaksanaan</strong><span>{values.__year || "Belum diisi"}</span></div>}
          {!editable && (
            <DocumentReviewSummary
              fields={fields}
              values={values}
              automatic={locked ? {} : automatic}
            />
          )}
          {editable && (
            <BaTemplateFields
              fields={fields}
              values={values}
              automatic={locked ? {} : automatic}
              editable={editable}
              onChange={(id, value) => {
                preview.current?.replaceChildren();
                update(id, value);
              }}
            />
          )}
          {editable && section === "isi" && <section aria-label="Unggah lampiran di dekat isian BA">
            <p className="wf-note"><strong>Lampiran BA ini</strong> · unggah bukti langsung setelah mengisi format, tanpa berpindah menu. Cakupan hanya paket, survei, periode, dan kegiatan dokumen yang sedang dipilih. Periksa kebutuhan lampiran sebelum pengajuan.</p>
            <DocumentAttachments
              title="Unggah bukti untuk BA yang sedang disiapkan"
              scope={baAttachmentScope(identity)}
              categories={categories}
              onChanged={() => refreshAttachments(old => old + 1)}
              editable={editable}
            />
          </section>}
          </div>
        </div>
      </section>
      <div hidden={section !== "sumber"}><DocumentSourceEvidence state={context} identity={identity} /></div>
      <div hidden={section !== "lampiran"}>{section === "lampiran" && <DocumentAttachments
        title="Lampiran khusus dokumen ini"
        scope={`${baAttachmentScope(identity)}`}
        categories={categories}
        onChanged={() => refreshAttachments((old) => old + 1)}
        editable={editable}
      />}</div>
      <div hidden={section !== "pratinjau"}><section className="wf-panel">
        <div className="wf-panel-head"><h3>Pratinjau dokumen</h3><button type="button" className="wf-button" disabled={busy} onClick={()=>generate()}><Eye size={15}/> Muat pratinjau</button></div>
        <div ref={preview} className="ba-document-preview" aria-busy={busy}>
          <p>
            Belum ada pratinjau.
          </p>
        </div>
      </section></div>
      <div hidden={section !== "riwayat"}><section className="wf-panel">
        <h3 className="wf-panel-head">Riwayat dokumen ({versions.length})</h3>
        <div className="wf-body">
          {!versions.length && <p>Belum ada versi dokumen.</p>}
          {[...versions].reverse().map((version) => (
            <div className="wf-row" key={version.id}>
              <div>
                <strong>
                  Revisi {version.version} ·{" "}
                  {DOCUMENT_STATUS_LABELS[version.status]}
                </strong>
                <small>
                  {version.createdAt} · {version.actor}
                </small>
                {version.reviewNote && <p>{version.reviewNote}</p>}
              </div>
              <button
                className="wf-button"
                disabled={busy}
                onClick={() => generate(true, version)}
              >
                Unduh revisi {version.version}
              </button>
              <button type="button" className="wf-button" disabled={busy} onClick={() => generate(false, version)}>
                Pratinjau revisi {version.version}
              </button>
            </div>
          ))}
        </div>
        {oldNotes.length > 0 && <div className="wf-body dm-legacy-notes"><h3>Catatan BA lama</h3><p>Catatan sebelum versi dokumen tercatat.</p>{oldNotes.map((item,index)=><div className="wf-row" key={index}><div><strong>{item.label}</strong><p>{item.value}</p></div></div>)}</div>}
      </section></div>
    </>
  );
}

export function BaDocumentEditor(props:Parameters<typeof AuthorizedBaDocumentEditor>[0]){
 if(!canReadDocument(props.principal,props.state,props.identity))return <p role="alert">Dokumen tidak tersedia dalam penugasan Anda.</p>;
 return <AuthorizedBaDocumentEditor key={props.principal.id+':'+props.principal.role+':'+documentIdentityKey(props.identity)} {...props}/>;
}
