import { usePackageDocumentsIndex } from "../workflow/ba/usePackageDocumentsIndex";
import { FilterPanel } from "../design/b/FilterPanel";
import { ensureServerPackage, serverAttachmentsOn } from "../workflow/repository/serverAttachments";
import { WorkspaceHeading, StatePill, MetricTile } from "../design/b/Patterns";
import { FileCheck2, ArrowRight, Clock, FilePenLine } from "lucide-react";
import "../workflow/ui09.css";
import { DocumentInsights09 } from "../workflow/documents/DocumentInsights09";
import { SOURCE_FORM_CHANGED } from "../workflow/repository/workflowReconciliation";
import { BA_DOCUMENT_CHANGED } from "../workflow/ba/documentRepository";
import { BA_SERVER_LOADED, serverBaOn, serverBaPackageLoaded } from "../workflow/ba/serverBa";
import "../workflow/checkpoint09.css";
import { useEffect, useMemo, useState } from "react";
import { FileText, FolderOpen } from "lucide-react";
import { documentRepository, baKey } from "../workflow/ba/documentRepository";
import { DOCUMENT_STATUS_LABELS } from "../workflow/ba/documentWorkflow";
import type { PageProps } from "../types";
import { SURVEY_TYPES } from "../workflow/model";
import { roleViews } from "../workflow/documents/documentNavigation";
import { desiredView, getVisible, labelFor, statusText, submitted, completed, revision, draft, audit3, type DocumentRow as Row } from "../workflow/documents/documentWorkspaceModel";
import { DocumentPicker } from "../workflow/documents/DocumentPicker";
import {
  attachmentLocation,
  listPackageDocuments,
} from "../workflow/documents/documentCatalog";
import {
  ATTACHMENT_CHANGED,
  attachmentRepository,
  downloadLocalFile,
} from "../workflow/repository/attachmentRepository";
import "../workflow/documents/documents.css";
import "./documentsRole.css";

const provider = "Penyedia Jasa / Ketua Tim";
const balai = "PIC Balai / Pengguna Jasa";
const directorate = "Direktorat / Pusat";
export default function DocumentsPage(p: PageProps) {
  const role = p.workflow.role;
  const view = desiredView(role, p.activeTab);
  const [query, setQuery] = useState("");
  const [packageId, setPackageId] = useState("");
  const [survey, setSurvey] = useState("");
  const [status, setStatus] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [, refresh] = useState(0);
  const [notice, setNotice] = useState("");
  useEffect(() => { setQuery(""); setPackageId(""); setSurvey(""); setStatus(""); setShowAll(false); setNotice(""); }, [role, view]);
  // Logged in: the archive lists the files on the server, so read every package in scope.
  const packageKey = Object.keys(p.packages).join(",");
  useEffect(() => {
    if (!serverAttachmentsOn() || view !== "archive") return;
    for (const id of packageKey.split(",").filter(Boolean)) void ensureServerPackage(id).catch(() => undefined);
  }, [packageKey, view]);
  // Logged in: Berita Acara records come from the server, per package.
  const failedIndexes = usePackageDocumentsIndex(Object.keys(p.packages), serverBaOn());
  const partialIndex = serverBaOn() && Object.keys(p.packages).some(id => !serverBaPackageLoaded(id));
  useEffect(() => {
    const update = () => refresh((x) => x + 1);
    window.addEventListener(SOURCE_FORM_CHANGED, update);
    window.addEventListener(BA_DOCUMENT_CHANGED, update);
    window.addEventListener(BA_SERVER_LOADED, update);
    window.addEventListener("storage", update);
    window.addEventListener(ATTACHMENT_CHANGED, update);
    return () => {
      window.removeEventListener(SOURCE_FORM_CHANGED, update);
      window.removeEventListener(BA_DOCUMENT_CHANGED, update);
      window.removeEventListener(BA_SERVER_LOADED, update);
      window.removeEventListener("storage", update);
      window.removeEventListener(ATTACHMENT_CHANGED, update);
    };
  }, []);
  const all: Row[] = Object.values(p.packages).flatMap((state) =>
    listPackageDocuments(state).map((row) => ({
      ...row,
      packageName: state.project.packageName,
      balai: state.project.balai ?? "Belum ditentukan",
    })),
  );
  const filteredAll = all.filter(
    (r) =>
      (!packageId || r.identity.packageId === packageId) &&
      (!survey || r.identity.survey === survey) &&
      (!status || r.status === status) &&
      `${r.title} ${r.packageName} ${r.balai} ${r.identity.survey} ${r.identity.packageId} ${r.identity.activityRef ?? ""} ${r.identity.acceptanceScope ?? ""}`
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const rows = getVisible(filteredAll, role, view, id => documentRepository.read(id).versions);
  const pageRows = view === "tasks" && !showAll ? rows.slice(0, 5) : rows;
  const counts = useMemo(
    () =>
      role === provider
        ? [
            {
              label: "Perlu disiapkan / revisi",
              value: filteredAll.filter(
                (r) => r.authors.includes(role) && draft(r),
              ).length,
            },
            {
              label: "Perlu pemeriksaan internal",
              value: filteredAll.filter(
                (r) => r.reviewer === role && submitted(r),
              ).length,
            },
            {
              label: "Menunggu pemeriksa lain",
              value: filteredAll.filter(
                (r) => r.authors.includes(role) && r.reviewer !== role && submitted(r),
              ).length,
            },
          ]
        : role === balai
          ? [
              {
                label: "Masuk untuk diperiksa",
                value: filteredAll.filter(
                  (r) => r.reviewer === balai && submitted(r),
                ).length,
              },
              {
                label: "Masih disiapkan Penyedia",
                value: filteredAll.filter(
                  (r) => r.authors.includes(provider) && draft(r),
                ).length,
              },
              {
                label: "Pemeriksaan selesai",
                value: filteredAll.filter(
                  (r) => r.reviewer === balai && completed(r),
                ).length,
              },
            ]
          : role === directorate
            ? [
                {
                  label: "Dokumen Audit 3",
                  value: filteredAll.filter(audit3).length,
                },
                {
                  label: "Menunggu pusat",
                  value: filteredAll.filter((r) => audit3(r) && submitted(r))
                    .length,
                },
                {
                  label: "Balai dengan dokumen",
                  value: new Set(filteredAll.map((r) => r.balai)).size,
                },
              ]
            : [
                { label: "Dokumen tercatat", value: filteredAll.filter(r=>r.status!=="Belum dibuat").length },
                {
                  label: "Sumber berubah",
                  value: filteredAll.filter((r) => r.stale).length,
                },
                {
                  label: "Selesai diperiksa",
                  value: filteredAll.filter(completed).length,
                },
              ],
    [filteredAll, role],
  );
  const open = (row: Row) =>
    p.openPackageBA(row.identity.packageId, row.identity.kind, {
      ...row.identity,
      returnTo: `/documents:${roleViews[role].find(item=>item.id===view)?.label ?? roleViews[role][0].label}`,
    });
  const files = Object.entries(attachmentRepository.metadata()).filter(([key,meta]) => {
    const location = attachmentLocation(key,p.packages);
    if (!location || (packageId && location.packageId !== packageId)) return false;
    if (survey && location.identity?.survey !== survey && location.sourceSurvey !== survey) return false;
    if (status && (!location.identity || !all.some(r => r.id === baKey(location.identity!) && r.status === status))) return false;
    return `${meta.name} ${location.packageName} ${location.label}`.toLowerCase().includes(query.trim().toLowerCase());
  });
  const active =
    roleViews[role].find((item) => item.id === view) ?? roleViews[role][0];
  const isCatalog = view === "prepare";
  const isArchive = view === "archive";
  const groupedRows =
    view === "packages" || view === "monitor"
      ? Object.values(
          rows.reduce<
            Record<
              string,
              {
                key: string;
                title: string;
                rows: Row[];
                packageIds: Set<string>;
              }
            >
          >((groups, row) => {
            const byBalai = view === "monitor" && role === directorate;
            const key = byBalai ? row.balai : row.identity.packageId;
            if (!groups[key])
              groups[key] = {
                key,
                title: byBalai ? row.balai : row.packageName,
                rows: [],
                packageIds: new Set<string>(),
              };
            groups[key].rows.push(row);
            groups[key].packageIds.add(row.identity.packageId);
            return groups;
          }, {}),
        ).sort((a, b) => a.title.localeCompare(b.title, "id"))
      : [];
  const legacyDocs = p.store.docs.filter((d) =>
    [d.nama, d.kategori, d.versi, d.status]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const visibleCounts = isArchive ? [{label:"Dokumen berarsip",value:rows.length},{label:"Berkas tertaut",value:files.length},{label:"Catatan lama",value:!packageId&&!survey&&!status?legacyDocs.length:0}] : counts;
  return (
    <main className="documents-page dr-page">
      {partialIndex && <p role="status" className="wf-note">{failedIndexes.size ? "Sebagian dokumen belum dapat dibaca." : "Memuat dokumen dari server."} Jumlah mencakup dokumen yang berhasil dimuat.</p>}
      <WorkspaceHeading
        eyebrow="DOKUMEN MUTU & BERITA ACARA"
        title={active.label}
        description={active.summary}
      />
      {!isCatalog && (
        <div className="b-metrics dm-metrics" aria-label="Ringkasan Dokumen Mutu">
          {visibleCounts.map((c, index) => <MetricTile key={c.label} label={c.label} value={c.value} icon={[FilePenLine, Clock, FileCheck2][index]} tone={["blue", "amber", "teal"][index]} />)}
        </div>
      )}
      {!isCatalog && role === directorate && view === "audit" && (
        <details className="dr-panel dr-prepare"><summary>Siapkan BA Audit 3</summary><DocumentPicker key={role} packages={p.packages} openPackageBA={p.openPackageBA} role={role} /></details>
      )}
      {isCatalog ? (
        <section className="dr-panel">
          <h3>Siapkan dokumen dari format resmi</h3>
          <DocumentPicker
            key={role}
            packages={p.packages}
            openPackageBA={p.openPackageBA}
            role={role}
          />
          {filteredAll.some(r => r.authors.includes(role) && draft(r)) && <div className="dr-prepare-list"><h3>Draft dan revisi Anda</h3>{filteredAll.filter(r => r.authors.includes(role) && draft(r)).map(r => <article className="dr-record b-document-record" key={r.id}><div className="dr-record-main"><strong>{r.title}</strong><span>{r.packageName} · {r.identity.survey}{r.identity.activityRef ? ` · Kegiatan ${r.identity.activityRef}` : ""}{r.identity.acceptanceScope ? ` · ${r.identity.acceptanceScope}` : ""}</span><StatePill tone={revision(r) ? "amber" : "blue"}>{statusText(r)}</StatePill></div><button className="btn sm primary" type="button" onClick={() => open(r)}>{labelFor(r, role)}</button></article>)}</div>}
        </section>
      ) : (
        <>
          {view === "audit" && (
            <p className="dr-guidance">
              Catat keputusan Audit Tingkat 3 pada Tahap 5. Pemeriksaan BA bukan pengesahan resmi.
            </p>
          )}
          <section className="dr-panel">
            <div className="dr-panel-head">
              <h3>
                {view === "tasks"
                  ? "Dokumen yang perlu Anda kerjakan"
                  : view === "queue"
                    ? "Dokumen masuk untuk pemeriksaan"
                    : view === "audit"
                      ? "Dokumen Audit Tingkat 3"
                      : view === "history"
                        ? "Dokumen dan keputusan terdahulu"
                        : view === "archive"
                          ? "Dokumen dengan riwayat"
                          : "Dokumen dalam cakupan"}
              </h3>
              <span>{rows.length} dokumen</span>
            </div>
            {
              <FilterPanel
                title="Filter dokumen"
                activeCount={
                  [query, packageId, survey, status].filter(Boolean).length
                }
              >
                <div className="dr-filters">
                  <div className="dr-filter-grid">
                    <label>
                      Cari
                      <input
                        aria-label="Cari dokumen"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Nama dokumen atau paket"
                      />
                    </label>
                    <div className="ui09-doc-filters">
                      <div className="ui09-doc-filter-fields">
                        <label>
                          Paket
                          <select
                            aria-label="Filter paket dokumen"
                            value={packageId}
                            onChange={(e) => setPackageId(e.target.value)}
                          >
                            <option value="">Semua paket</option>
                            {Object.values(p.packages).map((state) => (
                              <option
                                key={state.project.id}
                                value={state.project.id}
                              >
                                {state.project.packageName}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Survei
                          <select
                            aria-label="Filter survei dokumen"
                            value={survey}
                            onChange={(e) => setSurvey(e.target.value)}
                          >
                            <option value="">Semua survei</option>
                            {[...SURVEY_TYPES, "Survei Pendahuluan"].map((t) => (
                              <option key={t}>{t}</option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Status
                          <select
                            aria-label="Filter status dokumen"
                            value={status}
                            onChange={(e) => setStatus(e.target.value)}
                          >
                            <option value="">Semua status</option>
                            {[...new Set(all.map((r) => r.status))].map((s) => (
                              <option key={s}>{s}</option>
                            ))}
                          </select>
                        </label>
                      </div>
                    </div>
                  </div>
                  <button
                    className="btn sm"
                    type="button"
                    onClick={() => {
                      setQuery("");
                      setPackageId("");
                      setSurvey("");
                      setStatus("");
                    }}
                  >
                    Reset filter
                  </button>
                </div>
              </FilterPanel>
            }
            {rows.length > 0 ? (
              groupedRows.length > 0 ? (
                <div className="dr-records">
                  {groupedRows.map((group) => (
                    <details className="dr-panel" key={group.key} open>
                      <summary
                        style={{
                          cursor: "pointer",
                          fontWeight: 700,
                          padding: "4px 0 10px",
                        }}
                      >
                        {group.title} · {group.rows.length} dokumen
                        {role === directorate && view === "monitor"
                          ? ` · ${group.packageIds.size} paket`
                          : ""}
                      </summary>
                      <p className="wf-note">
                        {group.rows.filter(submitted).length} menunggu
                        pemeriksaan · {group.rows.filter(revision).length} perlu
                        tindak lanjut · {group.rows.filter(completed).length}{" "}
                        selesai diperiksa.
                      </p>
                      {group.rows.map((r) => (
                        <article
                          className="dr-record b-document-record"
                          key={r.id}
                        >
                          <span className="b-document-symbol">
                            <FileCheck2 size={23} />
                          </span>
                          <div className="dr-record-main">
                            <strong>{r.title}</strong>
                            <span>
                              {r.packageName} · {r.stage.label} ·{" "}
                              {r.identity.survey}
                              {r.identity.period
                                ? ` · Periode ${r.identity.period}`
                                : ""}
                              {r.identity.kind === "audit"
                                ? ` · Audit ${r.identity.auditLevel}`
                                : ""}
                            </span>
                            <span className="b-document-state">
                              <StatePill tone={revision(r) || r.stale ? "amber" : completed(r) ? "teal" : "blue"}>{statusText(r)}</StatePill>
                              {r.version ? ` · Versi ${r.version}` : ""}
                              {r.identity.acceptanceScope ? ` · ${r.identity.acceptanceScope === "final" ? "Penerimaan akhir" : r.identity.acceptanceScope}` : ""}
                              {r.identity.activityRef ? ` · Kegiatan ${r.identity.activityRef}` : ""}
                              {r.missing
                                ? ` · ${r.missing} isian belum lengkap`
                                : ""}
                            </span>
                          </div>
                          <button
                            className="btn sm"
                            type="button"
                            onClick={() => open(r)}
                          >
                            {labelFor(r, role)}
                          </button>
                        </article>
                      ))}
                    </details>
                  ))}
                </div>
              ) : (
                <div className="dr-records">
                  {pageRows.map((r) => (
                    <article className="dr-record b-document-record" key={r.id}>
                      <span className="b-document-symbol">
                        <FileCheck2 size={23} />
                      </span>
                      <div className="dr-record-main">
                        <strong>{r.title}</strong>
                        <span>
                          {r.packageName} · {r.stage.label} ·{" "}
                          {r.identity.survey}
                          {r.identity.period
                            ? ` · Periode ${r.identity.period}`
                            : ""}
                          {r.identity.kind === "audit"
                            ? ` · Audit ${r.identity.auditLevel}`
                            : ""}
                        </span>
                        <span className="b-document-state">
                          <StatePill tone={revision(r) || r.stale ? "amber" : completed(r) ? "teal" : "blue"}>{statusText(r)}</StatePill>
                              {r.version ? ` · Versi ${r.version}` : ""}
                              {r.identity.acceptanceScope ? ` · ${r.identity.acceptanceScope === "final" ? "Penerimaan akhir" : r.identity.acceptanceScope}` : ""}
                              {r.identity.activityRef ? ` · Kegiatan ${r.identity.activityRef}` : ""}
                          {r.missing
                            ? ` · ${r.missing} isian belum lengkap`
                            : ""}
                        </span>
                        {revision(r) && (
                          <span>
                            Periksa catatan pemeriksa dan lengkapi revisi
                            sebelum mengajukan kembali.
                          </span>
                        )}
                        {view === "history" &&
                          (() => {
                            const versions = documentRepository.read(
                              r.identity,
                            ).versions;
                            const latest = versions.at(-1);
                            return (
                              <span>
                                Riwayat: {versions.length} versi · Keputusan
                                terakhir:{" "}
                                {DOCUMENT_STATUS_LABELS[
                                  latest?.status ?? "local-draft"
                                ] ?? "Belum dipetakan"}
                                {latest?.reviewNote
                                  ? ` · Catatan: ${latest.reviewNote}`
                                  : ""}
                              </span>
                            );
                          })()}
                      </div>
                      <button
                        className="btn sm primary"
                        type="button"
                        onClick={() => open(r)}
                      >
                        {labelFor(r, role)}
                        <ArrowRight size={14} />
                      </button>
                    </article>
                  ))}
                </div>
              )
            ) : (
              <div className="dr-empty">
                <FolderOpen />
                <strong>Tidak ada dokumen pada bagian ini</strong>
                <p>
                  {view === "tasks"
                    ? "Tidak ada draft, revisi atau pemeriksaan internal yang perlu dikerjakan."
                    : view === "history"
                      ? "Belum ada riwayat pemeriksaan."
                      : view === "audit"
                        ? "Belum ada dokumen Audit Tingkat 3 tercatat. Lihat pekerjaan audit dari Tahap 5 paket."
                        : "Belum ada dokumen yang sesuai."}
                </p>
              </div>
            )}
            {view === "tasks" && rows.length > 5 && (
              <button
                type="button"
                className="btn primary dr-show-all"
                onClick={() => setShowAll((v) => !v)}
              >
                {showAll
                  ? "Tampilkan 5 terbaru"
                  : `Lihat semua ${rows.length} dokumen`}
              </button>
            )}
          </section>
          {view === "tasks" && (
            <div className="dr-next">
              <FileText />
              <div>
                <strong>Perlu menyiapkan BA lain?</strong>
                <p>Pilih paket dan format BA.</p>
              </div>
              <button
                type="button"
                className="btn primary"
                onClick={() => p.setActiveTab("Siapkan BA")}
              >
                Siapkan BA
              </button>
            </div>
          )}
          {view === "monitor" && <details className="ui09-insights"><summary>Grafik status & cakupan dokumen</summary><DocumentInsights09 rows={filteredAll} /></details>}
          {isArchive && (
            <section className="dr-panel">
              <h3>Berkas sumber dan lampiran paket</h3>
              {files.length ? (
                files.map(([key, file]) => {
                  const loc = attachmentLocation(key, p.packages);
                  return (
                    <div className="dr-record b-document-record" key={key}>
                      <div className="dr-record-main">
                        <strong>{file.name}</strong>
                        <span>
                          {loc?.packageName ?? "Paket"} ·{" "}
                          {loc?.label ?? "Lampiran"} ·{" "}
                          {Math.ceil(file.size / 1024)} KB
                        </span>
                      </div>
                      <button
                        className="btn sm"
                        onClick={async () => {
                          const record = await attachmentRepository
                            .get(key)
                            .catch(() => null);
                          if (record) downloadLocalFile(record);
                          else
                            setNotice(
                              "Berkas belum tersedia untuk diunduh.",
                            );
                        }}
                      >
                        Unduh
                      </button>
                    </div>
                  );
                })
              ) : (
                <p>Tidak ada berkas yang sesuai pencarian.</p>
              )}
              {notice && <p role="status">{notice}</p>}
            </section>
          )}
          {isArchive && role === "Admin" && !packageId && !survey && !status && p.store.docs.length > 0 && (
            <section className="dr-panel">
              <div className="dr-panel-head">
                <h3>Catatan dokumen lama</h3>
                <span>
                  {legacyDocs.length} dari {p.store.docs.length} catatan
                </span>
              </div>
              <p>
                Catatan arsip tanpa berkas asli.
              </p>
              {legacyDocs.length ? (
                legacyDocs.map((d) => (
                  <div className="dr-record b-document-record" key={d.id}>
                    <div className="dr-record-main">
                      <strong>{d.nama || "Dokumen tanpa nama"}</strong>
                      <span>
                        Kategori: {d.kategori || "Belum tercatat"} · Versi:{" "}
                        {d.versi || "Belum tercatat"} · Status lama:{" "}
                        {d.status || "Belum tercatat"}
                      </span>
                      <span>Berkas asli belum tersedia</span>
                    </div>
                  </div>
                ))
              ) : (
                <div className="dr-empty">
                  <FolderOpen />
                  <strong>Tidak ditemukan catatan lama</strong>
                  <p>Coba kata kunci lain atau reset pencarian.</p>
                </div>
              )}
            </section>
          )}
        </>
      )}
    </main>
  );
}
