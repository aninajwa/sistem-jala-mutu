import { useMyNotes } from "../workflow/comments/useServerNotes";
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { apiRequest } from "../auth/client";
import { WorkPanel, WorkLink } from "../design/b/Patterns";
import type { PageProps } from "../types";
import type { Principal } from "../workflow/repository/contracts";
import { currentWorkflowTasks, NOTIFICATION_ERROR } from "../workflow/notifications/notificationService";
import { correctionTasks } from "../workflow/notifications/correctionTasks";
import { NOTIFICATION_CHANGED, readConfig } from "../workflow/notifications/notificationRepository";
import type { Target } from "../workflow/notifications/notificationEvents";
import { canReadDocument } from "../workflow/ba/documentAccess";
import { listPackageDocuments } from "../workflow/documents/documentCatalog";
import { attachmentCategories } from "../workflow/ba/p5EditorPolicy";
import { BA_TEMPLATES, fieldsFor, type BaSurveyScope } from "../workflow/ba/baTemplateModel";
import { baAttachmentScope } from "../workflow/ba/documentIdentity";
import { ATTACHMENT_CHANGED, attachmentRepository } from "../workflow/repository/attachmentRepository";
import { ensureServerPackage, serverAttachmentIndexLoaded } from "../workflow/repository/serverAttachments";
import { EVIDENCE_LINK_CHANGED, evidenceCategories, readEvidenceLinks } from "../workflow/repository/evidenceLinks";
import { BA_SERVER_LOADED, serverBaPackageLoaded } from "../workflow/ba/serverBa";
import { filterReport, summarizeReport } from "../reports/query";
import { createReportCsv, downloadReport } from "../reports/export";
import { EMPTY_FILTER, REPORT_NAMES, type ReportKind } from "../reports/model";
import { readLocalReports } from "../reports/adapter";
import { type LocationRow, type RoadChoice } from "./serverPackageLocations";
import { parseWorkObjects, type WorkObjectsSnapshot } from "./serverWorkObjects";
import { countQuality, type QualityScope } from "./qualityAnalysis";
import { readPackageGeography } from "./packageGeographyRead";
import { criteriaRows } from "./criteriaMonitoring";
import { CriteriaTable, criterionSelection } from "./CriteriaTable";
import { usePackageDocumentsIndex } from "../workflow/ba/usePackageDocumentsIndex";
import { obligationTasks } from "../workflow/notifications/obligationTasks";
import { jakartaDay } from "../workflow/notifications/notificationSchedule";
import { mapLocationRows, monitoringSnapshot } from "./monitoringP6aModel";
import "./monitoringP6a.css";

type Props = Pick<PageProps,"openPackage"|"openPackageBA"|"openPackageReview"> & {
  packages: QualityScope;
  principal: Principal;
  onOpenTask: (target: Target) => void;
};

function Table({ headers, children }: { headers: readonly string[]; children: ReactNode }) {
  return <div className="bi-table-scroll"><table className="ds-inspection-table">
    <thead><tr>{headers.map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
    <tbody>{children}</tbody>
  </table></div>;
}

function unlinkedCategories(document: ReturnType<typeof listPackageDocuments>[number], principal: Principal) {
  const { identity } = document;
  if (principal.source === "server" && !serverAttachmentIndexLoaded(identity.packageId)) return [];
  const template = BA_TEMPLATES.find(item => item.id === identity.kind);
  if (!template) return [];
  const scope = baAttachmentScope(identity);
  const metadata = attachmentRepository.metadata();
  const linked = new Set(Object.entries(readEvidenceLinks(scope)).flatMap(([key, link]) => {
    const fileKey = link.fileKey || key;
    return !link.detached && fileKey.startsWith(identity.packageId + ":") && metadata[fileKey]
      ? evidenceCategories(link)
      : [];
  }));
  return attachmentCategories(template, identity.survey, fieldsFor(template, identity.survey as BaSurveyScope))
    .filter(category => !linked.has(category));
}

function MapFoundation({ packageId }: { packageId: string }) {
  const [locations, setLocations] = useState<LocationRow[]>();
  const [roadOnly, setRoadOnly] = useState<RoadChoice[]>();
  const [objects, setObjects] = useState<WorkObjectsSnapshot>();
  const [errors, setErrors] = useState<string[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const base = `/paket/${encodeURIComponent(packageId)}`;
    void readPackageGeography(packageId, signal)
      .then(result => { if (!signal.aborted) { setLocations(result.locations); setRoadOnly(result.roadOnly); } })
      .catch(() => { if (!signal.aborted) setErrors(previous => [...previous, "Daftar lokasi paket tidak tersedia."]); });
    void apiRequest<unknown>(`${base}/objek-pekerjaan`, {signal})
      .then(result => { if (!signal.aborted) setObjects(parseWorkObjects(result, Number(packageId))); })
      .catch(() => { if (!signal.aborted) setErrors(previous => [...previous, "Daftar objek pekerjaan tidak tersedia."]); });
    return () => controller.abort();
  }, [packageId]);
  return <>
    <p className="wf-note">Referensi lokasi dari daftar pekerjaan paket. Batas provinsi dan posisi objek belum dapat ditampilkan.</p>
    {errors.map(error => <p role="status" className="wf-note" key={error}>{error}</p>)}
    {!locations && !roadOnly && !errors.length && <p role="status">Memuat lokasi…</p>}
    {objects?.enabled === false && <p className="wf-note">Daftar objek pekerjaan belum tersedia untuk paket ini.</p>}
    {roadOnly && <><p className="wf-note">Rincian lokasi dan hubungan objek belum dapat dimuat. Daftar berikut mencakup ruas yang tercatat pada paket.</p>
      {roadOnly.length ? <Table headers={["Nomor ruas", "Nama ruas"]}>{roadOnly.map(road =>
        <tr key={road.ruas_id}><td>{road.nomor_ruas || "—"}</td><td>{road.nama_ruas || "—"}</td></tr>
      )}</Table> : <p className="wf-note">Belum ada ruas tercatat.</p>}</>}
    {locations?.length ? <Table headers={["Lokasi", "Ruas", "Survei", "Jembatan", "Lereng", "Objek pekerjaan"]}>
      {mapLocationRows(locations, objects).map(row => <tr key={row.lokasi_id}>
        <td>{row.lokasi_id}</td><td>{[row.nomor_ruas, row.nama_ruas].filter(Boolean).join(" ") || row.ruas_id || "—"}</td>
        <td>{row.nama_survei || row.kode_survei || "—"}</td><td>{row.jembatan_id ?? "—"}</td><td>{row.lereng_id ?? "—"}</td>
        <td>{row.objects.map(object => `${object.referensi_objek} (#${object.objek_id})${object.aktif ? "" : " · nonaktif"}`).join(", ") || "—"}</td>
      </tr>)}
    </Table> : locations && <p className="wf-note">Belum ada lokasi tercatat untuk paket ini.</p>}
  </>;
}

export function MonitoringP6a({ packages, principal, onOpenTask, openPackage, openPackageBA, openPackageReview }: Props) {
  const [balai, setBalai] = useState("");
  const [selected, setSelected] = useState("");
  const [survey, setSurvey] = useState("");
  const [showLocation, setShowLocation] = useState(false);
  const [showCriteria, setShowCriteria] = useState(false);
  const [limit, setLimit] = useState(20);
  const [reportKind, setReportKind] = useState<ReportKind>("reviews");
  const [attachmentError, setAttachmentError] = useState("");
  const [taskError, setTaskError] = useState("");
  const [, refresh] = useState(0);
  useEffect(() => {
    const update = () => refresh(value => value + 1);
    const events = [NOTIFICATION_CHANGED, NOTIFICATION_ERROR, BA_SERVER_LOADED, ATTACHMENT_CHANGED, EVIDENCE_LINK_CHANGED];
    events.forEach(event => window.addEventListener(event, update));
    return () => events.forEach(event => window.removeEventListener(event, update));
  }, []);
  const all = monitoringSnapshot(packages, principal);
  const matched = all.rows.filter(row => (!balai || row.balai === balai) && (!selected || row.id === selected) && (!survey || row.surveys.some(type => type === survey)));
  const ids = new Set(matched.map(row => row.id));
  const visibleScope = Object.fromEntries(Object.entries(all.scope).filter(([id]) => ids.has(id)));
  const admin = principal.role === "Admin";
  const failedDocs = usePackageDocumentsIndex(matched.map(row => row.id), principal.source === "server" && !admin);
  const incompleteDocs = principal.source === "server" && matched.some(row => !serverBaPackageLoaded(row.id));
  const analytical = principal.role === "PIC Balai / Pengguna Jasa" || principal.role === "Direktorat / Pusat";
  const filteredDecisions = all.decisions.filter(row => ids.has(row.packageId) && (!survey || row.survey === survey));
  const history = principal.role === "PIC Balai / Pengguna Jasa"
    ? filteredDecisions.flatMap(row => /^(?:\d{4}-\d{2}-\d{2})(?:$|T)/.test(row.date) && (row.status === "Sesuai" || row.status === "Temuan")
        ? [{packageId: row.packageId, survey: row.survey, month: row.date.slice(0, 7), result: row.status}] : [])
    : all.history;
  const filteredHistory = history.filter(row => ids.has(row.packageId) && (!survey || row.survey === survey));
  const notes = useMyNotes(principal.source === "server" && !admin, principal.id);
  const unreadNotes = notes.notes.filter(note => !note.readAt && ids.has(note.packageId));
  const months = [...new Set(filteredHistory.map(row => row.month))].sort().slice(-12);
  const surveyOptions = [...new Set(all.rows.flatMap(row => row.surveys))].sort();
  let tasks: Array<ReturnType<typeof currentWorkflowTasks>[number] | ReturnType<typeof correctionTasks>[number]> = [];
  let taskStatus = "";
  if (!admin) {
    try {
      const { config } = readConfig();
      const workflowTasks = currentWorkflowTasks(visibleScope, config, principal);
      tasks = [...workflowTasks, ...obligationTasks(visibleScope, config, principal, jakartaDay(), workflowTasks),
        ...correctionTasks(visibleScope, config, principal)].filter(task => {
        if (!survey) return true;
        if (task.target.module === "document") return task.target.identity.survey === survey;
        if (task.target.module === "workflow") return !task.target.survey || task.target.survey === survey;
        const caseId = task.target.caseId;
        return visibleScope[task.packageId]?.corrections.some(item => item.id === caseId && item.surveyType === survey);
      });
    } catch { taskStatus = "Penugasan notifikasi belum dapat dibaca."; }
  }
  const pendingDocs = admin ? [] : Object.values(visibleScope).flatMap(state =>
    listPackageDocuments(state).filter(doc =>
      (!survey || doc.identity.survey === survey) && canReadDocument(principal, state, doc.identity))
      .map(doc => ({ ...doc, unlinked: unlinkedCategories(doc, principal) }))
      .filter(doc => doc.missing > 0 || doc.stale || doc.unlinked.length || doc.status === "Belum dibuat" || doc.status === "Perlu revisi"));
  const reportFilter = {...EMPTY_FILTER, packageId: selected, survey};
  const report = readLocalReports(visibleScope, principal, reportKind);
  const reviewReport = summarizeReport(filterReport(report.rows[reportKind], reportFilter));
  const selectedPackage = all.scope[selected];
  return <WorkPanel title="Monitoring paket dan pekerjaan" className="bi-full-panel p6-monitoring">
    <div className="panel-body">
      <p className="wf-note">{principal.source === "server" ? "Cakupan sesuai penugasan server." : "Cakupan demo · data pada perangkat ini."}</p>
      <div className="b-filter-strip">
        <label>Balai monitoring<select value={balai} onChange={event => {setBalai(event.target.value); setSelected("");}}>
          <option value="">Semua Balai dalam cakupan</option>{[...new Set(all.rows.map(row => row.balai))].sort().map(name => <option key={name}>{name}</option>)}
        </select></label>
        <label>Paket monitoring<select value={selected} onChange={event => {setSelected(event.target.value); setShowLocation(false); setAttachmentError("");}}>
          <option value="">Semua paket dalam cakupan</option>{all.rows.filter(row => !balai || row.balai === balai).map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
        </select></label>
        {!admin && <label>Survei monitoring<select value={survey} onChange={event => setSurvey(event.target.value)}>
          <option value="">Semua survei</option>{surveyOptions.map(type => <option key={type}>{type}</option>)}
        </select></label>}
      </div>
      {matched.length ? <Table headers={["Paket", "Balai / Penyedia", "Tahap", "Pekerjaan belum lengkap", "Sumber"]}>
        {matched.slice(0, limit).map(row => <tr key={row.id}>
          <td>{row.name}<small>{row.id}</small></td><td>{row.balai}<small>{row.provider}</small></td><td>{row.stage}</td>
          <td>{row.blockers.length ? <details><summary>{row.blockers.length} persyaratan</summary><ul>{row.blockers.map(text => <li key={text}>{text}</li>)}</ul></details> : row.waiting && row.waiting !== "-" ? `Menunggu ${row.waiting}` : "—"}</td>
          <td><WorkLink onClick={() => openPackage(row.id)}>Buka paket</WorkLink></td>
        </tr>)}
      </Table> : <p className="wf-note">Belum ada paket dalam cakupan pilihan.</p>}
      {matched.length > limit && <button className="btn sm" onClick={() => setLimit(limit + 20)}>Tampilkan 20 paket lainnya</button>}
      {analytical && <details>
        <summary>Kepatuhan dan tren mutu</summary>
        <p className="wf-note">Jumlah hasil pemeriksaan pada tahapan paket. Status lain mencakup pemeriksaan yang belum diputuskan atau perlu ditinjau ulang.</p>
        <Table headers={["Balai", "Sesuai", "Temuan", "Status lain"]}>
          {[...new Set(matched.map(row => row.balai))].sort().map(name => {
            const counts = countQuality(filteredDecisions.filter(row => row.balai === name));
            return <tr key={name}><td>{name}</td><td>{counts.sesuai}</td><td>{counts.temuan}</td><td>{counts.other}</td></tr>;
          })}
        </Table>
        <Table headers={["Penyedia", "Sesuai", "Temuan", "Status lain"]}>
          {[...new Set(matched.map(row => row.provider))].sort().map(provider => {
            const group = new Set(matched.filter(row => row.provider === provider).map(row => row.id));
            const counts = countQuality(filteredDecisions.filter(row => group.has(row.packageId)));
            return <tr key={provider}><td>{provider}</td><td>{counts.sesuai}</td><td>{counts.temuan}</td><td>{counts.other}</td></tr>;
          })}
        </Table>
        {months.length ? <Table headers={["Bulan rekaman keputusan", "Sesuai", "Temuan"]}>
          {months.map(month => <tr key={month}><td>{month}</td><td>{filteredHistory.filter(row => row.month === month && row.result === "Sesuai").length}</td><td>{filteredHistory.filter(row => row.month === month && row.result === "Temuan").length}</td></tr>)}
        </Table> : <p className="wf-note">Riwayat keputusan bertanggal belum tersedia pada cakupan ini.</p>}
        <details onToggle={event => setShowCriteria(event.currentTarget.open)}>
          <summary>Indikator butir checklist</summary>
          {showCriteria && <CriteriaTable rows={criteriaRows(visibleScope, principal.role, principal.source === "server", survey)}
            openSource={row => openPackageReview(row.packageId, criterionSelection(row), {survey: row.survey, period: row.period, auditLevel: row.auditLevel})} />}
        </details>
        <Link className="btn sm" href="/compliance">Buka analisis kepatuhan</Link>
      </details>}
      {!admin && <details>
        <summary>Tugas sesuai penugasan ({tasks.length})</summary>
        {!!unreadNotes.length && <p className="wf-note">{unreadNotes.length} catatan pengawasan belum dibaca pada paket terpilih.</p>}
        {taskStatus && <p role="status">{taskStatus}</p>}
        {taskError && <p role="status">{taskError}</p>}
        {tasks.length ? <Table headers={["Tugas", "Status", "Sumber"]}>
          {tasks.slice(0, 12).map(task => <tr key={task.id}><td>{task.title}<small>{visibleScope[task.packageId]?.project.packageName}</small></td><td>{task.status}</td><td><WorkLink onClick={() => {
            setTaskError("");
            try { onOpenTask(task.target); } catch { setTaskError("Pekerjaan sudah berubah atau berada di luar penugasan."); }
          }}>Buka tugas</WorkLink></td></tr>)}
        </Table> : <p className="wf-note">Belum ada tugas tercatat untuk penugasan ini.</p>}
        <Link className="btn sm" href="/notifications">Buka notifikasi</Link>
      </details>}
      {!admin && <details>
        <summary>Dokumen yang perlu ditinjau ({pendingDocs.length})</summary>
        {incompleteDocs && <p className="wf-note">{failedDocs.size ? "Sebagian dokumen paket gagal dimuat." : "Memuat dokumen paket…" } Jumlah sementara mencakup dokumen yang berhasil dibaca.</p>}
        {principal.source === "server" && selectedPackage && <button className="btn sm" type="button" onClick={() => {
          setAttachmentError("");
          void ensureServerPackage(selected, true).catch(() => setAttachmentError("Daftar lampiran paket belum dapat dibaca."));
        }}>Periksa kategori lampiran paket terpilih</button>}
        {attachmentError && <p role="status">{attachmentError}</p>}
        {pendingDocs.length ? <Table headers={["Dokumen", "Tahap", "Status", "Sumber"]}>{pendingDocs.slice(0, 12).map(doc =>
          <tr key={doc.id}><td>{doc.title}<small>{doc.identity.survey} · {doc.identity.packageId}</small></td><td>{doc.stage.label}</td><td>{doc.stale ? "Bukti berubah" : doc.status}<small>{doc.missing ? `${doc.missing} isian belum lengkap` : ""}</small>{doc.unlinked.length > 0 && <small>Belum ada tautan: {doc.unlinked.join(", ")}</small>}</td><td><WorkLink onClick={() => openPackageBA(doc.identity.packageId, doc.identity.kind, doc.identity)}>Buka BA</WorkLink></td></tr>
        )}</Table> : <p className="wf-note">Belum ada draf atau revisi yang teridentifikasi perlu ditinjau.</p>}
        <Link className="btn sm" href="/documents">Buka tugas dokumen</Link>
      </details>}
      {!admin && <details>
        <summary>Lokasi dan objek survei</summary>
        {selectedPackage && principal.source === "server" ? <>
          <p className="wf-note">{selectedPackage.project.packageName} · {selectedPackage.project.balai}</p>
          <button type="button" className="btn sm" onClick={() => setShowLocation(value => !value)}>{showLocation ? "Tutup referensi lokasi" : "Muat referensi lokasi"}</button>
          {showLocation && <MapFoundation key={selected} packageId={selected} />}
        </> : <p className="wf-note">{principal.source === "server" ? "Pilih paket untuk memuat ruas dan objek yang tercatat." : "Referensi master spasial tersedia melalui akun server."}</p>}
      </details>}
      {!report.denied && <details>
        <summary>Laporan dalam cakupan</summary>
        <label className="wf-field">Jenis laporan monitoring<select value={reportKind} onChange={event => setReportKind(event.target.value as ReportKind)}>
          {Object.entries(REPORT_NAMES).filter(([kind]) => analytical || !["criteria","history"].includes(kind)).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        <p className="wf-note">{reviewReport.records} entri tercatat dalam filter monitoring.</p>
        <button type="button" className="btn sm" disabled={!reviewReport.records}
          onClick={() => downloadReport(createReportCsv(visibleScope, principal, reportKind, reportFilter))}>Unduh CSV monitoring</button>
        <Link className="btn sm" href="/reports">Buka pelaporan</Link>
      </details>}
    </div>
  </WorkPanel>;
}
