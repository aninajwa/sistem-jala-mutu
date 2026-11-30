import { CreatePackageDialog } from "./CreatePackageDialog";
import { AdminRecentActivity } from "./AdminAuditTrailPage";
import { serverStageText, type ServerPackageStage } from "./useServerPackageStages";
import { useServerEnrichedPackages } from "./useServerEnrichedPackages";
import { FilterPanel } from "../design/b/FilterPanel";
import { DirectorateMap } from "../design/b/geo/DirectorateMap";
import { serverBalaiGeography } from "../design/b/geo/serverBalaiGeography";
import { WorkspaceHeading, MetricTile, WorkPanel, StatePill, WorkLink } from "../design/b/Patterns";
import { ArrowRight, Users } from "lucide-react";
import { balaiReviewQueue } from "../workflow/balaiReviewQueue";
import { directorateAuditRows } from "../workflow/monitoringProjection";
import { dashboardWorkQueue } from "./dashboardWorkQueue";
import { derivePackageStage } from "../workflow/packageStore";
import { ACCOUNT_DRAFT_KEY, parseAccountDrafts } from "../admin/accountDrafts";
import { demoStoreSeed } from "../lib/demoData";
import { Feedback } from "../design/Feedback";
import { useState } from "react";
import { Link } from "wouter";
import { AlertTriangle, BarChart3, Building2, CheckCircle2, ClipboardCheck, Database, FileText, Settings, ShieldCheck } from "lucide-react";
import { KPI } from "../components/app/AppComponents";
import { aggregateDashboard } from "./dashboardMetrics";
import "./dashboardSummary.css";
import { empty, Columns, Bars, Trend, Donut, BalaiRanking, ProgressSummary, SurveyInspectionPanel, TrendQualityNotice, AttentionList } from "./dashboard/DashboardCharts";
import { AuthenticatedDashboard } from "./dashboard/AuthenticatedDashboard";
import type { DashboardProps } from "./dashboard/types";

/**
 * Server mode: the work queue labels and order come from GET /paket-tahap, not from local demo state
 * (which is empty for server packages and would always read "Tahap 0"). Finished packages go last.
 */
function withServerStages<T extends { id: string; priority: string; label: string; description: string }>(
  queue: T[],
  stages: Record<string, ServerPackageStage> | null | undefined,
): T[] {
  if (!stages) return queue;
  const rank = (item: T) => (item.priority === "complete" ? 1 : 0);
  return queue
    .map((item) => {
      const stage = stages[item.id];
      if (!stage) return item;
      return stage.tahap === "Selesai"
        ? { ...item, priority: "complete", label: "Paket selesai", description: "Penerimaan akhir tercatat; seluruh tahap 0–6 selesai." }
        : { ...item, priority: "action", label: `Lanjutkan ${stage.tahap}`, description: `Tahap aktif: ${stage.tahap} · ${stage.keterangan}.` };
    })
    .sort((a, b) => rank(a) - rank(b));
}

function DashboardPageContent(p: DashboardProps) {
  const role = p.workflow.role,
    provider = role === "Penyedia Jasa / Ketua Tim",
    balai = role === "PIC Balai / Pengguna Jasa",
    admin = role === "Admin";
  const [showAll, setShowAll] = useState(false),
    [attention, setAttention] = useState("Semua kondisi"),
    [balaiLimit, setBalaiLimit] = useState("10");
  const [region, setRegion] = useState("Semua Balai"),
    [survey, setSurvey] = useState("Semua"),
    [period, setPeriod] = useState("Semua periode"),
    [packageId, setPackageId] = useState("Semua paket"),
    [category, setCategory] = useState("Semua");
  const packages = Object.fromEntries(
    Object.entries(p.packages).filter(
      ([id, s]) =>
        (packageId === "Semua paket" || id === packageId) &&
        (region === "Semua Balai" || s.project.balai === region),
    ),
  );
  const allMetrics = aggregateDashboard(p.packages, role);
  const metrics = aggregateDashboard(
      packages,
      role,
      "Semua Balai",
      survey,
      period,
    ),
    queue = withServerStages(dashboardWorkQueue(packages, role), p.serverStages),
    reviews = p.serverReviewQueue ?? balaiReviewQueue(packages),
    audits = directorateAuditRows(packages);
  const entries = Object.values(packages),
    all = Object.values(p.packages),
    currentTab = p.activeTab;
  const regions = [...new Set(all.map((s) => s.project.balai))],
    types = [...new Set(all.flatMap((s) => s.project.surveyTypes))];
  const activityMonths = all.flatMap((state) => state.dailyRecords
    .filter((record) => record.state === "Tercatat" && /^\d{4}-\d{2}-\d{2}$/.test(record.date))
    .map((record) => record.date.slice(0, 7)));
  const reviewMonths = allMetrics.surveyReviews.map((review) => review.reviewedAt.slice(0, 7));
  const months = [...new Set(currentTab === "Kepatuhan" ? reviewMonths : [...activityMonths, ...reviewMonths])]
    .sort().reverse();
  const drafts = (() => {
    try {
      return parseAccountDrafts(sessionStorage.getItem(ACCOUNT_DRAFT_KEY));
    } catch {
      return [];
    }
  })();
  const exampleIds = new Set(demoStoreSeed.logs.map((r) => r.id)),
    logs = p.store.logs.filter((r) => !exampleIds.has(r.id));
  const titles = provider
    ? [
        "PELAKSANAAN SURVEI",
        "Pekerjaan survei saya",
        "Kelola bukti, pengajuan, dan tindak lanjut pada paket penugasan.",
      ]
    : balai
      ? [
          "PEMERIKSAAN BALAI",
          "Antrean pemeriksaan",
          "Tinjau pengajuan, periksa bukti, lalu catat hasil sesuai kewenangan.",
        ]
      : admin
        ? [
            "ADMINISTRASI",
            "Administrasi sistem",
            "Siapkan akun dan penugasan, kelola referensi, telusuri aktivitas.",
          ]
        : [
            "PENGAWASAN LINTAS BALAI",
            "Pengawasan mutu survei",
            "Pantau data dalam cakupan akses dan prioritas Audit Tingkat 3.",
          ];
  const empty = (
    <Feedback
      kind="empty"
      title="Belum ada data pada cakupan ini"
      description="Sesuaikan filter atau periksa penugasan paket."
    />
  );
  const activeFilters =
    Number(region !== "Semua Balai") +
    Number(survey !== "Semua") +
    Number(period !== "Semua periode") +
    Number(packageId !== "Semua paket") +
    Number(attention !== "Semua kondisi");
  const reset = () => {
    setAttention("Semua kondisi");
    setRegion("Semua Balai");
    setSurvey("Semua");
    setPeriod("Semua periode");
    setPackageId("Semua paket");
    setCategory("Semua");
  };
  const packageRow = (item: (typeof queue)[number]) => {
    const state = packages[item.id];
    return (
      <article className="b-package-row" key={item.id}>
        <span className="b-row-icon">
          <FileText size={22} />
        </span>
        <div>
          <small>{state.project.contractNumber || item.id}</small>
          <h3>{item.name}</h3>
          <span>{item.balai}</span>
          <StatePill
            tone={
              item.priority === "action"
                ? "amber"
                : item.priority === "complete"
                  ? "teal"
                  : "neutral"
            }
          >
            {item.label}
          </StatePill>
          <details>
            <summary>Konteks pekerjaan</summary>
            <p>{item.description}</p>
          </details>
        </div>
        <div className="b-row-end">
          <strong data-testid={`dashboard-stage-${item.id}`}>{p.serverStages ? serverStageText(p.serverStages[item.id]) : derivePackageStage(state)}</strong>
          <WorkLink onClick={() => p.openPackage(item.id)}>Buka paket</WorkLink>
        </div>
      </article>
    );
  };
  return (
    <div
      className={`b-dashboard b-dashboard-${admin ? "admin" : provider ? "provider" : balai ? "balai" : "directorate"}`}
      data-testid="dashboard-work-queue"
    >
      <WorkspaceHeading
        eyebrow={titles[0]}
        title={provider && currentTab === "Kepatuhan" ? "Hasil per survei" : provider && currentTab === "Tren" ? "Tren pencatatan" : titles[1]}
        description={titles[2]}
        art
        action={p.canCreatePackage ? (
          <button type="button" className="btn primary" onClick={p.onCreatePackage} data-testid="button-create-package-dashboard">
            Buat Paket <ArrowRight size={16} />
          </button>
        ) : (
          <Link
            className="btn primary"
            href={admin ? "/audit" : provider ? "/packages" : "/verification"}
          >
            {admin
              ? "Kelola akun & akses"
              : provider
                ? "Pilih paket"
                : "Buka antrean"}
            <ArrowRight size={16} />
          </Link>
        )}
      />
      {!admin && (
        <FilterPanel
          title="Filter ringkasan"
          initiallyOpen={false}
          activeCount={activeFilters}
          onReset={reset}
        >
          <div className="b-filter-strip" aria-label="Filter ringkasan QA/QC">
            {!provider && (
              <label>
                Wilayah Balai
                <select
                  aria-label="Wilayah Balai"
                  value={region}
                  onChange={(e) => {
                    setRegion(e.target.value);
                    setPackageId("Semua paket");
                  }}
                >
                  <option>Semua Balai</option>
                  {regions.map((r) => (
                    <option key={r}>{r}</option>
                  ))}
                </select>
              </label>
            )}
            {(provider || balai) && (
              <label>
                Paket
                <select
                  aria-label="Paket"
                  value={packageId}
                  onChange={(e) => setPackageId(e.target.value)}
                >
                  <option>Semua paket</option>
                  {all
                    .filter(
                      (s) =>
                        region === "Semua Balai" || s.project.balai === region,
                    )
                    .map((s) => (
                      <option key={s.project.id} value={s.project.id}>
                        {s.project.packageName}
                      </option>
                    ))}
                </select>
              </label>
            )}
            <label>
              Jenis survei
              <select
                aria-label="Jenis survei"
                value={survey}
                onChange={(e) => setSurvey(e.target.value)}
              >
                <option>Semua</option>
                {types.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              Periode
              <select
                aria-label="Periode rekaman survei"
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
              >
                <option>Semua periode</option>
                {[...new Set(months.map((m) => m.slice(0, 4)))].map((y) => (
                  <option key={y} value={"Tahun " + y}>
                    Tahun {y}
                  </option>
                ))}
                {months.map((m) => (
                  <option key={m} value={"Bulan " + m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
            {currentTab === "Perlu perhatian" && (
              <label>
                Prioritas
                <select
                  aria-label="Prioritas"
                  value={attention}
                  onChange={(e) => setAttention(e.target.value)}
                >
                  <option>Semua kondisi</option>
                  <option>Ada koreksi terbuka</option>
                  <option>Menunggu tindak lanjut</option>
                </select>
              </label>
            )}
          </div>
        </FilterPanel>
      )}
      {currentTab === "Kepatuhan" && !admin ? (
        <WorkPanel title="Hasil pemeriksaan per jenis survei">
          <SurveyInspectionPanel
            surveyTypes={types}
            records={metrics.bySurvey}
            role={role}
            surveyFilter={survey}
            reviews={metrics.surveyReviews}
            onOpenReview={p.openPackageReview}
            allowedPackageIds={new Set(Object.keys(packages))}
          />
        </WorkPanel>
      ) : currentTab === "Tren" && !admin ? (
        <div className="b-grid">
          <WorkPanel title="Tren aktivitas pencatatan">
            <Trend rows={metrics.trend} />
          </WorkPanel>
          <WorkPanel title="Riwayat keputusan review">
            <TrendQualityNotice reviews={metrics.surveyReviews} />
          </WorkPanel>
        </div>
      ) : admin ? (
        <>
          <div className="b-metrics" aria-label="Empat KPI administrasi">
            <MetricTile
              icon={Database}
              label="Paket tercatat"
              value={metrics.packages}
              note="Dalam cakupan tersedia"
            />
            <MetricTile
              icon={Building2}
              label="Balai tercatat"
              value={metrics.balai}
              note="Dari referensi paket"
              tone="blue"
            />
            <MetricTile
              icon={ShieldCheck}
              label="Log aktivitas lokal"
              value={p.store.logs.length}
              note="Catatan pada perangkat ini"
              tone="amber"
            />
            <MetricTile
              icon={Settings}
              label="Integrasi backend"
              value="Belum aktif"
              note="Belum ada autentikasi server"
              tone="violet"
            />
          </div>
          <div className="b-admin-tools">
            {[
              [
                Users,
                "Akun & penugasan",
                "/audit",
                "Siapkan usulan dan cakupan akses.",
              ],
              [
                Database,
                "Data Master",
                "/data-master",
                "Kelola referensi survei dan wilayah.",
              ],
              [
                ShieldCheck,
                "Jejak aktivitas",
                "/audit",
                "Telusuri catatan administratif.",
              ],
            ].map(([Icon, label, href, detail]) => {
              const I = Icon as typeof Users;
              return (
                <Link href={String(href)} key={String(label)}>
                  <I size={26} />
                  <h2>{String(label)}</h2>
                  <p>{String(detail)}</p>
                  <ArrowRight size={18} />
                </Link>
              );
            })}
          </div>
          <div className="b-grid">
            <WorkPanel
              title={p.dashboardAuthenticated ? "Akun dan peran" : "Usulan akun"}
              action={
                <Link className="b-text-action" href="/audit">
                  Buka administrasi <ArrowRight size={16} />
                </Link>
              }
            >
              {p.dashboardAuthenticated ? (
                <Feedback
                  kind="empty"
                  title="Akun baru dibuat di Supabase"
                  description="Akun pengguna dibuat oleh pengelola melalui undangan di dashboard Supabase (Authentication → Invite user). Setelah akun ada, Admin menetapkan peran dan cakupannya di Administrasi & Akses."
                />
              ) : <>
              <div className="b-admin-proposal-summary">
                <span>
                  Usulan akun sesi ini <b>{drafts.length}</b>
                </span>
                <span>
                  Penugasan yang diusulkan{" "}
                  <b>{drafts.reduce((n, d) => n + d.assignments.length, 0)}</b>
                </span>
              </div>
              {drafts.length ? (
                drafts.map((d) => (
                  <div className="b-data-line" key={d.id}>
                    <span>
                      <strong>{d.username}</strong>
                      <small>{d.organization}</small>
                    </span>
                    <StatePill>{d.assignments.length} penugasan</StatePill>
                  </div>
                ))
              ) : (
                <Feedback
                  kind="empty"
                  title="Belum ada usulan akun"
                  description="Buat usulan melalui Administrasi & Akses. Usulan tidak mengaktifkan hak pengguna."
                />
              )}
              </>}
            </WorkPanel>
            <WorkPanel
              title="Aktivitas administratif terbaru"
              action={p.dashboardAuthenticated ? (
                <Link className="b-text-action" href="/audit">
                  Lihat semua <ArrowRight size={16} />
                </Link>
              ) : undefined}
            >
              {p.dashboardAuthenticated ? (
                <AdminRecentActivity />
              ) : logs.length ? (
                logs.slice(0, 6).map((l) => (
                  <div className="b-timeline-item" key={l.id}>
                    <span />
                    <div>
                      <strong>{l.aktivitas}</strong>
                      <small>
                        {l.waktu} · {l.pengguna}
                      </small>
                      <p>{l.objek}</p>
                    </div>
                  </div>
                ))
              ) : (
                <Feedback
                  kind="empty"
                  title="Belum ada aktivitas tercatat"
                  description="Aktivitas contoh tidak ditampilkan sebagai audit trail nyata."
                />
              )}
              {!p.dashboardAuthenticated && (
                <details className="b-note">
                  <summary>Status integrasi</summary>
                  <p>
                    Mode demo: audit trail server tidak dibaca.
                    Tidak ada klaim uptime atau akun aktif.
                  </p>
                </details>
              )}
            </WorkPanel>
          </div>
        </>
      ) : provider ? (
        <>
          <div className="b-metrics" aria-label="Empat KPI Penyedia">
            <MetricTile
              icon={FileText}
              label="Paket saya"
              value={metrics.packages}
              note="Paket dalam cakupan akses"
            />
            <MetricTile
              icon={BarChart3}
              label="Rekaman survei"
              value={metrics.dailyRecords}
              note="Rekaman tercatat"
              tone="blue"
            />
            <MetricTile
              icon={AlertTriangle}
              label="Koreksi terbuka"
              value={metrics.correctionsOpen}
              note="Belum ditutup"
              tone="amber"
            />
            <MetricTile
              icon={CheckCircle2}
              label="Penerimaan akhir"
              value={p.serverStages ? Object.values(p.serverStages).filter((stage) => stage.tahap === "Selesai" && packages[String(stage.paket_id)]).length : metrics.accepted}
              note="Penerimaan final tercatat"
            />
          </div>
          <div className="b-grid b-provider-layout">
            <WorkPanel
              title="Paket & pekerjaan berikutnya"
              kicker="PILIH PAKET UNTUK MELANJUTKAN"
            >
              <div className="b-segmented">
                {["Semua", "Perlu tindakan", "Menunggu"].map((t) => (
                  <button
                    key={t}
                    aria-pressed={category === t}
                    onClick={() => setCategory(t)}
                  >
                    {t}
                    {t === "Perlu tindakan"
                      ? ` (${queue.filter((r) => r.priority === "action").length})`
                      : t === "Menunggu"
                        ? ` (${queue.filter((r) => r.priority === "waiting").length})`
                        : ""}
                  </button>
                ))}
              </div>
              {queue
                .filter(
                  (r) =>
                    category === "Semua" ||
                    r.priority ===
                      (category === "Perlu tindakan" ? "action" : "waiting"),
                )
                .slice(0, showAll ? undefined : 3)
                .map(packageRow)}
              {!queue.filter(
                (r) =>
                  category === "Semua" ||
                  r.priority ===
                    (category === "Perlu tindakan" ? "action" : "waiting"),
              ).length && empty}
              {queue.length > 3 && (
                <button
                  className="b-text-action"
                  onClick={() => setShowAll(!showAll)}
                >
                  {showAll
                    ? "Tampilkan prioritas"
                    : `Lihat semua ${queue.length} paket`}
                </button>
              )}
            </WorkPanel>
            <div className="b-stack">
              <Link href="/actions" className="c-work-shortcut">
                <AlertTriangle size={22} />
                <span>
                  <strong>Tindakan Perbaikan</strong>
                  <small>Tanggapi temuan dan lengkapi bukti.</small>
                </span>
                <ArrowRight size={17} />
              </Link>
              <Link href="/documents" className="c-work-shortcut">
                <FileText size={22} />
                <span>
                  <strong>Dokumen Mutu</strong>
                  <small>Siapkan dokumen atau tanggapi revisi.</small>
                </span>
                <ArrowRight size={17} />
              </Link>
              <details className="b-note">
                <summary>Aktivitas survei tercatat</summary>
                <Columns
                  rows={metrics.bySurvey.map((s) => ({
                    name: s.name,
                    value: s.records,
                  }))}
                />
              </details>
            </div>
          </div>
        </>
      ) : balai ? (
        <>
          <div className="b-metrics" aria-label="Empat KPI Balai">
            <MetricTile
              icon={Building2}
              label="Paket kewenangan"
              value={metrics.packages}
              note="Sesuai cakupan akses"
            />
            <MetricTile
              icon={ClipboardCheck}
              label="Audit dalam review"
              value={metrics.auditPending}
              note="Dalam review / klarifikasi"
              tone="blue"
            />
            <MetricTile
              icon={AlertTriangle}
              label="Koreksi terbuka"
              value={metrics.correctionsOpen}
              note="Perlu pemantauan"
              tone="amber"
            />
            <MetricTile
              icon={BarChart3}
              label="Rekaman tercatat"
              value={metrics.dailyRecords}
              note="Paket dalam cakupan"
            />
          </div>
          <div className="b-grid b-review-layout">
            <WorkPanel
              title="Antrean pemeriksaan"
              kicker="PENGAJUAN DALAM KEWENANGAN BALAI"
              action={
                <Link className="b-text-action" href="/verification">
                  Semua pemeriksaan
                  <ArrowRight size={16} />
                </Link>
              }
            >
              {reviews
                .filter((r) => r.status === "Perlu Review")
                .slice(0, showAll ? undefined : 3)
                .map((r) => (
                  <article className="b-review-row" key={r.id}>
                    <span className="b-row-icon">
                      <ClipboardCheck size={21} />
                    </span>
                    <div>
                      <h3>{r.packageName}</h3>
                      <small>
                        {r.kind} · {r.stage}
                        {r.period ? " · Periode " + r.period : ""}
                      </small>
                      <p>{r.reason}</p>
                    </div>
                    <button
                      className="btn"
                      onClick={() =>
                        p.openPackageReview(r.packageId, r.selection, {
                          period: r.period,
                          auditLevel: r.auditLevel,
                        })
                      }
                    >
                      Buka pemeriksaan
                      <ArrowRight size={15} />
                    </button>
                  </article>
                ))}
              {reviews.filter((r) => r.status === "Perlu Review").length >
                3 && (
                <button
                  className="b-text-action"
                  onClick={() => setShowAll(!showAll)}
                >
                  {showAll
                    ? "Tampilkan prioritas"
                    : `Lihat semua ${reviews.filter((r) => r.status === "Perlu Review").length} pemeriksaan`}
                </button>
              )}
              {!reviews.some((r) => r.status === "Perlu Review") && (
                <Feedback
                  kind="empty"
                  title="Belum ada pengajuan siap diperiksa"
                  description="Pantau kategori Monitoring untuk melihat prasyarat yang belum terpenuhi."
                />
              )}
            </WorkPanel>
            <WorkPanel title="Status pemeriksaan" kicker="SUMBER ANTREAN">
              {[
                "Perlu Review",
                "Menunggu",
                "Perlu Perbaikan",
                "Selesai/Lulus",
              ].map((status) => (
                <div className="b-status-bar" key={status}>
                  <div>
                    <span>{status}</span>
                    <strong>
                      {reviews.filter((r) => r.status === status).length}
                    </strong>
                  </div>
                  <meter
                    min="0"
                    max={Math.max(1, reviews.length)}
                    value={reviews.filter((r) => r.status === status).length}
                  />
                </div>
              ))}
              <details className="b-note">
                <summary>Temuan dan verifikasi ulang</summary>
                <p>
                  {metrics.correctionsOpen} kasus terbuka dalam paket yang dapat
                  diakses. Pemeriksaan kasus mengikuti sumber temuan.
                </p>
                <Link href="/actions">Buka Tindakan Perbaikan</Link>
              </details>
            </WorkPanel>
          </div>
        </>
      ) : (
        <>
          <div className="b-metrics" aria-label="Empat KPI Direktorat">
            <MetricTile
              icon={Building2}
              label="Balai tercatat"
              value={metrics.balai}
              note="Dalam cakupan akses"
            />
            <MetricTile
              icon={FileText}
              label="Paket monitoring"
              value={metrics.packages}
              note="Paket yang dapat diakses"
              tone="blue"
            />
            <MetricTile
              icon={AlertTriangle}
              label="Koreksi terbuka"
              value={metrics.correctionsOpen}
              note="Belum ditutup"
              tone="amber"
            />
            <MetricTile
              icon={ClipboardCheck}
              label="Audit dalam review"
              value={metrics.auditPending}
              note="Dalam review / klarifikasi"
              tone="violet"
            />
          </div>
          <div className="b-grid b-national-layout">
            <WorkPanel
              title="Peta pengawasan lintas Balai"
              kicker="PETA DASAR INDONESIA · CAKUPAN PAKET"
            >
              <DirectorateMap
                adapter={p.dashboardAuthenticated ? serverBalaiGeography : undefined}
                showAllBalai={Boolean(p.dashboardAuthenticated)}
                balais={allMetrics.byBalai}
                selected={region}
                onSelect={(value) => {
                  setRegion(value);
                  setPackageId("Semua paket");
                }}
              />
              <details className="b-note b-region-distribution">
                <summary>Sebaran paket lintas Balai</summary>
                <BalaiRanking
                  rows={metrics.byBalai}
                  limit={balaiLimit}
                  onLimitChange={setBalaiLimit}
                />
              </details>
            </WorkPanel>
            <WorkPanel
              className="b-priority-panel"
              title="Prioritas pengawasan"
              action={
                <Link className="b-text-action" href="/verification">
                  Audit Tingkat 3<ArrowRight size={16} />
                </Link>
              }
            >
              {audits
                .filter((a) => a.status !== "riwayat")
                .slice(0, showAll ? undefined : 3)
                .map((a) => (
                  <article
                    className="b-audit-priority"
                    key={a.state.project.id}
                  >
                    <StatePill
                      tone={a.status === "tertahan" ? "amber" : "teal"}
                    >
                      {a.status === "tertahan"
                        ? "Tertahan"
                        : a.status === "siap"
                          ? "Siap diaudit"
                          : "Dalam review"}
                    </StatePill>
                    <h3>{a.state.project.packageName}</h3>
                    <small>{a.state.project.balai}</small>
                    <p>{a.reason}</p>
                    <Link
                      href={
                        "/verification?tab=" +
                        encodeURIComponent(
                          a.status === "tertahan"
                            ? "Tertahan & Tindak Lanjut"
                            : a.status === "berjalan"
                              ? "Sedang Diaudit"
                              : "Perlu Diaudit",
                        )
                      }
                      className="b-text-action"
                    >
                      {a.status === "tertahan"
                        ? "Lihat hambatan"
                        : "Buka antrean audit"}
                      <ArrowRight size={15} />
                    </Link>
                  </article>
                ))}
              {!audits.filter((a) => a.status !== "riwayat").length && empty}
              {audits.filter((a) => a.status !== "riwayat").length > 3 && (
                <button
                  className="b-text-action"
                  onClick={() => setShowAll(!showAll)}
                >
                  {showAll ? "Tampilkan prioritas" : "Lihat semua prioritas"}
                </button>
              )}
            </WorkPanel>
          </div>
          <details className="c-review-analysis">
            <summary>Analisis review dan tindak lanjut</summary>
            <div className="b-grid">
              <WorkPanel title="Riwayat keputusan review">
                <TrendQualityNotice reviews={metrics.surveyReviews} />
              </WorkPanel>
              <WorkPanel title="Komposisi tindak lanjut">
                <Donut
                  open={metrics.correctionsOpen}
                  closed={metrics.correctionsClosed}
                />
              </WorkPanel>
            </div>
          </details>
        </>
      )}

      <details className="b-analysis-details">
        <summary>
          {admin
            ? "Monitoring data workflow"
            : "Grafik aktivitas & tindak lanjut"}
        </summary>
        <div className="b-grid">
          <WorkPanel title="Aktivitas survei menurut jenis">
            <Columns
              rows={metrics.bySurvey.map((x) => ({
                name: x.name,
                value: x.records,
              }))}
            />
          </WorkPanel>
          <WorkPanel title="Tren pencatatan per bulan">
            <Trend rows={metrics.trend} />
          </WorkPanel>
          {admin ? (
            <>
              <WorkPanel title="Paket menurut Balai">
                <Columns
                  rows={metrics.byBalai.map((x) => ({
                    name: x.name,
                    value: x.packages,
                  }))}
                  unit="paket"
                />
              </WorkPanel>
              <WorkPanel title="Kesiapan aliran data">
                <div className="quality-check">
                  <span>Data paket yang dapat dibaca</span>
                  <strong>{metrics.packages}</strong>
                </div>
                <div className="quality-check">
                  <span>Catatan aktivitas lokal</span>
                  <strong>{p.store.logs.length}</strong>
                </div>
                <div className="quality-check">
                  <span>API dan autentikasi</span>
                  <strong>Belum diverifikasi</strong>
                </div>
              </WorkPanel>
            </>
          ) : (
            <>
              <WorkPanel title="Komposisi kasus koreksi">
                <Donut
                  open={metrics.correctionsOpen}
                  closed={metrics.correctionsClosed}
                />
              </WorkPanel>
              <WorkPanel title="Koreksi terbuka menurut paket">
                <Bars
                  rows={metrics.attention
                    .filter((x) => x.open > 0)
                    .map((x) => ({ name: x.name, value: x.open }))}
                  unit="koreksi terbuka"
                />
              </WorkPanel>
              <WorkPanel title="Progres tindak lanjut">
                <ProgressSummary metrics={metrics} role={role} />
              </WorkPanel>
              <WorkPanel title="Paket perlu perhatian">
                <AttentionList
                  items={metrics.attention.filter(
                    (item) =>
                      attention === "Semua kondisi" ||
                      (attention === "Ada koreksi terbuka"
                        ? item.open > 0
                        : item.pending > 0),
                  )}
                  onOpen={p.openPackage}
                />
              </WorkPanel>
            </>
          )}
        </div>
      </details>
    </div>
  );
}

/** Logged-in users: Dirah dashboard over server packages, with the server sync view one click away. */
function AuthenticatedDirahDashboard({ p }: { p: DashboardProps }) {
  const enriched = useServerEnrichedPackages(p.workflow.role);
  const { reload } = enriched;
  const state = enriched.error ? { status: "error" as const, message: enriched.error } : { status: enriched.loading ? "loading" as const : "ready" as const, truncated: false };
  const serverStages = enriched.stages;
  const [viewMode, setViewMode] = useState<"dirah" | "server">("dirah");
  const [createPackageOpen, setCreatePackageOpen] = useState(false);
  if (viewMode === "server") {
    return (
      <>
        <div className="ds-view-toggle">
          <button type="button" className="btn sm" onClick={() => setViewMode("dirah")}>Kembali ke ringkasan</button>
        </div>
        <AuthenticatedDashboard p={p} />
      </>
    );
  }
  return (
    <>
      <div className="ds-view-toggle" role="status">
        <span>
          {state.status === "loading"
            ? "Memuat paket dari server…"
            : state.status === "error"
              ? `Gagal memuat paket: ${state.message}`
              : `${Object.keys(enriched.packages).length} paket dari server. Tahap per paket dibaca dari server.`}
        </span>
        {state.status === "error" && <button type="button" className="btn sm" onClick={reload}>Coba lagi</button>}
        <button type="button" className="btn sm" onClick={() => setViewMode("server")}>Status koreksi server</button>
      </div>
      <DashboardPageContent
        {...p}
        packages={enriched.packages}
        serverStages={serverStages ?? {}}
        onCreatePackage={() => setCreatePackageOpen(true)}
      />
      {createPackageOpen && p.canCreatePackage && (
        <CreatePackageDialog
          onClose={() => setCreatePackageOpen(false)}
          onCreated={item => {
            setCreatePackageOpen(false);
            p.setNotice(`Paket DRAFT #${item.paket_id} berhasil dibuat.`);
            reload();
          }}
        />
      )}
    </>
  );
}

export default function DashboardPage(p: DashboardProps) {
  if (p.dashboardAuthenticated) return <AuthenticatedDirahDashboard p={p} />;
  return <DashboardPageContent {...p} canCreatePackage={false} />;
}
