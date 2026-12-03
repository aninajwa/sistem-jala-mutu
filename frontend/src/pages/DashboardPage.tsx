import { CreatePackageDialog } from "./CreatePackageDialog";
import { AdminRecentActivity } from "./AdminAuditTrailPage";
import { packageStageOf } from "./packageStageOf";
import { serverStageText, type ServerPackageStage } from "./useServerPackageStages";
import { useServerEnrichedPackages } from "./useServerEnrichedPackages";
import { useServerVolumes } from "./serverVolume";
import { useServerCompliance } from "./serverCompliance";
import { CompliancePanels } from "./dashboard/CompliancePanels";
import { projectDecisionHistory } from "./biDecisionHistory";
import { VolumeProgressPanel } from "./VolumeProgressPanel";
import ProviderWorkHome from "./ProviderWorkHome";
import { projectBI } from "./biProjection";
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
import { useState, type ReactNode } from "react";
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
  const [recordLimit, setRecordLimit] = useState(8);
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
  const bi = projectBI(packages, survey, period);
  const currentCases = projectBI(packages, currentCaseSurvey()).cases;
  function currentCaseSurvey(){ return p.activeTab === "Perlu perhatian" || admin ? "Semua" : survey; }
  const sessionDetail = (name: string, byDate = false) => bi.sessions.filter(r => byDate ? r.date === name && Number.isFinite(r.lengthKm) && r.lengthKm > 0 : r.surveyType === name).map(r => <div className="b-data-line" key={`${r.packageId}:${r.id}`}><span>{r.date} · {r.road}<small>{r.packageName} · {r.id}{byDate ? ` · ${r.lengthKm} km sesi` : ''}</small></span><WorkLink onClick={() => p.openPackageReview(r.packageId, "/entry:Survei harian")}>Buka survei</WorkLink></div>);
  const biSurveyRows = Array.from(new Set(bi.sessions.map(r=>r.surveyType))).sort().map(name=>({name,value:bi.sessions.filter(r=>r.surveyType===name).length}));
  const biTrendRows = Array.from(new Set(bi.sessions.map(r=>r.date.slice(0,7)).filter(d=>/^\d{4}-\d{2}$/.test(d)))).sort().map(label=>({label,records:bi.sessions.filter(r=>r.date.slice(0,7)===label).length}));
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
    audits = directorateAuditRows(packages).filter(a => {
      const stage = packageStageOf(a.state, p.serverStages);
      const central = a.state.audits.find(x => x.level === 3);
      return stage === "Tahap 5" || stage === "Tahap 6" || stage === "Selesai" || Boolean(central && (central.status !== "Belum Dimulai" || central.requiresReview)) || currentCases.some(c => c.packageId === a.state.project.id && c.status !== "Ditutup");
    }).map(a => {
      const stage = packageStageOf(a.state, p.serverStages);
      return ["Tahap 5", "Tahap 6", "Selesai"].includes(stage) ? a : {...a, reason: `${stage} · Tindak lanjut temuan atau pemeriksaan yang tercatat`};
    });
  const entries = Object.values(packages),
    all = Object.values(p.packages),
    currentTab = p.activeTab;
  const regions = [...new Set(all.map((s) => s.project.balai))],
    types = [...new Set(all.flatMap((s) => s.project.surveyTypes))];
  const activityMonths = all.flatMap((state) => state.dailyRecords
    .filter((record) => record.state === "Tercatat" && /^\d{4}-\d{2}-\d{2}$/.test(record.date))
    .map((record) => record.date.slice(0, 7)));
  const reviewMonths = [...allMetrics.surveyReviews.map((review) => review.reviewedAt.slice(0, 7)), ...projectDecisionHistory(p.packages).map(e=>e.month)];
  const months = [...new Set(currentTab === "Kepatuhan" ? (provider ? activityMonths : reviewMonths) : [...activityMonths, ...reviewMonths])]
    .sort().reverse();
  const decisionGroups = (groupBy: (r: (typeof metrics.surveyReviews)[number]) => string) => Array.from(new Set(metrics.surveyReviews.map(groupBy))).sort().map(name=>({name, sesuai:metrics.surveyReviews.filter(r=>groupBy(r)===name&&r.decision==="Sesuai").length, temuan:metrics.surveyReviews.filter(r=>groupBy(r)===name&&r.decision==="Temuan").length}));
  const decisionMatrix = (byRegion: boolean) => decisionGroups(r=>byRegion?(packages[r.packageId]?.project.balai||"Belum ditentukan"):r.packageName);
  const decisionMonths = decisionGroups(r=>r.reviewedAt.slice(0,7));
  const packageDetail = (matches: (state: typeof entries[number]) => boolean) => entries.filter(matches).map(state => <div className="b-data-line" key={state.project.id}><span>{state.project.packageName}<small>{state.project.balai}</small></span><WorkLink onClick={()=>p.openPackage(state.project.id)}>Buka paket</WorkLink></div>);
  const caseDetail = (matches: (item: typeof currentCases[number]) => boolean) => currentCases.filter(matches).map(c => <div className="b-data-line" key={`${c.packageId}:${c.id}`}><span>{c.id} · {c.surveyType}<small>{c.packageName} · {c.status} · {c.severity}</small></span><WorkLink onClick={()=>p.onOpenCorrection ? p.onOpenCorrection(c.packageId,c.id) : p.openPackage(c.packageId)}>Lihat kasus</WorkLink></div>);
  const monthDetail = (month: string) => bi.sessions.filter(r=>r.date.slice(0,7)===month).map(r=><div className="b-data-line" key={`${r.packageId}:${r.id}`}><span>{r.date} · {r.surveyType}<small>{r.packageName} · {r.id}</small></span><WorkLink onClick={()=>p.openPackageReview(r.packageId,"/entry:Survei harian")}>Buka survei</WorkLink></div>);
  const reviewDetail = (decision: string) => metrics.surveyReviews.filter(r=>r.decision===decision).map(r=><div className="b-data-line" key={`${r.packageId}:${r.surveyType}:${r.stage}:${r.period ?? ''}`}><span>{r.packageName} · {r.surveyType}<small>{r.stage} · {r.reviewedAt}</small></span><WorkLink onClick={()=>p.openPackage(r.packageId)}>Buka paket</WorkLink></div>);
  const decisionPanel = (rows: {name:string;sesuai:number;temuan:number}[], groupBy: (r: (typeof metrics.surveyReviews)[number])=>string) => rows.length ? <div className="bi-decision-list"><div className="bi-decision-legend"><span><i className="bi-ok"/>Sesuai</span><span><i className="bi-finding"/>Temuan</span></div>{rows.map(r=><div key={r.name}><strong>{r.name}</strong><div className="bi-decision-bar" aria-label={`${r.name}: ${r.sesuai} sesuai, ${r.temuan} temuan`}><span className="bi-ok" style={{flex:r.sesuai}}/><span className="bi-finding" style={{flex:r.temuan}}/></div><small>{r.sesuai} sesuai · {r.temuan} temuan</small><details><summary>Lihat keputusan</summary><div className="bi-record-detail">{metrics.surveyReviews.filter(x=>groupBy(x)===r.name).map((x,i)=><div className="b-data-line" key={i}><span>{x.packageName} · {x.surveyType}<small>{x.stage} · {x.decision} · {x.reviewedAt}</small></span><WorkLink onClick={()=>p.openPackage(x.packageId)}>Buka paket</WorkLink></div>)}</div></details></div>)}</div> : empty;

  const historicalDecisions = projectDecisionHistory(packages,period).filter(e=>balai ? e.actor === "PIC Balai / Pengguna Jasa" : !provider && !admin);
  const historyRows = Array.from(new Set(historicalDecisions.map(e=>e.month))).sort().map(label=>({label,records:historicalDecisions.filter(e=>e.month===label).length}));
  const historyPanel = survey === "Semua" ? <><Trend label="Keputusan paket" rows={historyRows} detail={month=>historicalDecisions.filter(e=>e.month===month).map(e=><div className="b-data-line" key={`${e.packageId}:${e.id}`}><span>{e.packageName}<small>{e.stage} · {e.status} · {e.recordedAt.slice(0,10)}</small></span><WorkLink onClick={()=>p.openPackage(e.packageId)}>Buka paket</WorkLink></div>)}/><p className="ds-chart-note">Jumlah keputusan paket yang tercatat, bukan persentase kelulusan.</p></> : <p className="ds-chart-note">Pilih semua jenis survei untuk melihat keputusan tingkat paket.</p>;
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
        "Dashboard Pekerjaan",
        "Kelola bukti, pengajuan, dan tindak lanjut pada paket penugasan.",
      ]
    : balai
      ? [
          "PEMERIKSAAN BALAI",
          "Dashboard Pengawasan",
          "Tinjau pengajuan, periksa bukti, lalu catat hasil sesuai kewenangan.",
        ]
      : admin
        ? [
            "ADMINISTRASI",
            "Dashboard Sistem",
            "Siapkan akun dan penugasan, kelola referensi, telusuri aktivitas.",
          ]
        : [
            "PENGAWASAN LINTAS BALAI",
            "Dashboard Nasional",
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
        title={currentTab === "Kepatuhan" ? (provider ? "Progres Survei" : "Ringkasan Pemeriksaan") : currentTab === "Perlu perhatian" ? "Paket Perlu Perhatian" : currentTab === "Tren" ? "Tren Pencatatan" : titles[1]}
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
        <div className="bi-filter-toolbar">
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
            {(provider || balai || !admin) && (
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
            {currentTab !== "Perlu perhatian" && <><label>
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
            </>}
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
          <button className="btn sm" onClick={reset}>Reset filter{activeFilters ? ` (${activeFilters})` : ""}</button>
        </div>
      )}
      {!admin && currentTab !== "Perlu perhatian" && <p className="bi-scope-note">Periode memfilter aktivitas dan keputusan pemeriksaan; status paket, audit dan kasus ditampilkan terkini.</p>}
      {currentTab === "Perlu perhatian" && !provider && !balai && !admin ? (
        <WorkPanel title="Paket yang membutuhkan tindak lanjut"><div className="panel-body ds-attention-list">{audits.filter(a=>{
          const open=currentCases.some(c=>c.packageId===a.state.project.id && c.status!=="Ditutup");
          return attention==="Ada koreksi terbuka" ? open : attention==="Menunggu tindak lanjut" ? a.status!=="riwayat" : open || a.status!=="riwayat";
        }).map(a=><div className="ds-attention-row" key={a.state.project.id}><div><strong>{a.state.project.packageName}</strong><span>{a.state.project.balai}</span><small>{a.reason}</small><small>{currentCases.filter(c=>c.packageId===a.state.project.id && c.status!=="Ditutup").length} kasus belum ditutup</small></div><button className="btn sm" onClick={()=>p.openPackage(a.state.project.id)}>Lihat paket</button></div>)}{!audits.some(a=>{const open=currentCases.some(c=>c.packageId===a.state.project.id&&c.status!=="Ditutup");return attention==="Ada koreksi terbuka"?open:attention==="Menunggu tindak lanjut"?a.status!=="riwayat":open||a.status!=="riwayat";}) && empty}</div></WorkPanel>
      ) : currentTab === "Kepatuhan" && provider ? (
        <div className="b-grid"><WorkPanel title="Aktivitas survei menurut jenis"><Columns rows={biSurveyRows} detail={sessionDetail} /></WorkPanel><WorkPanel title="Volume sesi survei harian (km)">{survey === "Semua" ? <p className="panel-body subtle">Pilih satu jenis survei untuk melihat jarak sesi.</p> : <Columns rows={bi.distance} unit="km sesi" detail={name=>sessionDetail(name,true)} />}</WorkPanel><WorkPanel title="Tren aktivitas survei"><Trend rows={biTrendRows} detail={monthDetail}/></WorkPanel><WorkPanel title="Rekaman pelaksanaan" className="bi-full-panel"><div className="bi-table-scroll"><table className="ds-inspection-table"><thead><tr><th>Tanggal</th><th>Jenis survei</th><th>Paket / ruas</th><th>Rincian</th></tr></thead><tbody>{bi.sessions.slice(0,recordLimit).map(r=><tr key={`${r.packageId}:${r.id}`}><td>{r.date}</td><td>{r.surveyType}</td><td>{r.packageName}<small>{r.road}</small></td><td><WorkLink onClick={()=>p.openPackageReview(r.packageId,"/entry:Survei harian")}>Buka survei</WorkLink></td></tr>)}</tbody></table></div>{!bi.sessions.length && empty}{bi.sessions.length>recordLimit && <button className="btn sm bi-more" onClick={()=>setRecordLimit(n=>n+8)}>Tampilkan lainnya ({bi.sessions.length-recordLimit})</button>}</WorkPanel></div>
      ) : currentTab === "Kepatuhan" && !admin ? (
        <WorkPanel title="Hasil pemeriksaan per jenis survei">
          <SurveyInspectionPanel
            surveyTypes={types}
            records={biSurveyRows.map(x=>({name:x.name,records:x.value}))}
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
              label="Aktivitas tercatat"
              value={logs.length}
              note="Catatan administratif"
              tone="amber"
            />
            <MetricTile
              icon={Settings}
              label="Usulan penugasan"
              value={drafts.reduce((n,d)=>n+d.assignments.length,0)}
              note="Penugasan yang diusulkan"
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
                  description=""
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
              value={bi.sessions.length}
              note="Rekaman tercatat"
              tone="blue"
            />
            <MetricTile
              icon={AlertTriangle}
              label="Koreksi terbuka"
              value={currentCases.filter(c=>c.status!=="Ditutup").length}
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
              label="Pengajuan siap diperiksa"
              value={reviews.filter(r=>r.status==="Perlu Review").length}
              note="Dalam kewenangan Balai"
              tone="blue"
            />
            <MetricTile
              icon={AlertTriangle}
              label="Koreksi terbuka"
              value={currentCases.filter(c=>c.status!=="Ditutup").length}
              note="Perlu pemantauan"
              tone="amber"
            />
            <MetricTile
              icon={BarChart3}
              label="Rekaman tercatat"
              value={bi.sessions.length}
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
              value={currentCases.filter(c=>c.status!=="Ditutup").length}
              note="Belum ditutup"
              tone="amber"
            />
            <MetricTile
              icon={ClipboardCheck}
              label="Audit Tingkat 3 dalam review"
              value={entries.filter(s=>s.audits.some(a=>a.level===3 && (a.requiresReview || a.status==="Dalam Review" || a.status==="Klarifikasi"))).length}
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
                adapter={p.dashboardAuthenticated ? serverBalaiGeography : p.biGeography}
                showAllBalai={Boolean(p.dashboardAuthenticated)}
                balais={allMetrics.byBalai}
                statusByBalai={Object.fromEntries(allMetrics.byBalai.map(b=>[b.name,{active:projectBI(p.packages).cases.filter(c=>c.status!=="Ditutup"&&p.packages[c.packageId]?.project.balai===b.name).length,passed:Object.values(p.packages).filter(s=>s.project.balai===b.name&&s.audits.some(a=>a.level===3&&a.status==="Lulus"&&!a.requiresReview)).length,packages:b.packages}]))}
                selected={region}
                onSelect={(value) => {
                  setRegion(value);
                  setPackageId("Semua paket");
                }}
              />
              <div className="bi-region-status" aria-label="Status QA/QC per Balai">
                {metrics.byBalai.map(b=>{const scoped=entries.filter(s=>s.project.balai===b.name);const findings=currentCases.filter(c=>c.status!=="Ditutup"&&packages[c.packageId]?.project.balai===b.name).length;const passed=scoped.filter(s=>s.audits.some(a=>a.level===3&&a.status==="Lulus"&&!a.requiresReview)).length;return <button type="button" key={b.name} aria-pressed={region===b.name} onClick={()=>{setRegion(region===b.name?"Semua Balai":b.name);setPackageId("Semua paket");}}><strong>{b.name}</strong><span>{b.packages} paket · {findings} kasus aktif · {passed} audit 3 lulus</span></button>})}
              </div>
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

        </>
      )}

      {!admin && (currentTab === "Semua" || (provider && currentTab === "Kepatuhan")) && <VolumeProgressPanel rows={p.biVolumes ?? []} packages={Object.fromEntries(entries.map(s=>[s.project.id,s.project.packageName]))} survey={survey} onOpen={p.openPackage}/> }
      {currentTab === "Semua" && <div className="b-grid bi-visuals">
        {admin ? <>
          <WorkPanel title="Distribusi paket menurut Balai"><Columns rows={metrics.byBalai.map(x=>({name:x.name,value:x.packages}))} unit="paket" detail={name=>packageDetail(s=>s.project.balai===name)}/></WorkPanel>
          <WorkPanel title="Usulan penugasan per organisasi"><Bars rows={Array.from(new Set(drafts.map(d=>d.organization))).map(name=>({name,value:drafts.filter(d=>d.organization===name).reduce((n,d)=>n+d.assignments.length,0)}))} unit="penugasan"/></WorkPanel>
        </> : provider ? <>
          <WorkPanel title="Aktivitas survei menurut jenis"><Columns rows={biSurveyRows} detail={sessionDetail}/></WorkPanel>
          <WorkPanel title="Tren pelaksanaan survei"><Trend rows={biTrendRows} detail={monthDetail}/></WorkPanel>
          <WorkPanel title="Tahapan pekerjaan saat ini"><Bars rows={Array.from(new Set(entries.map(s=>packageStageOf(s,p.serverStages)))).map(name=>({name,value:entries.filter(s=>packageStageOf(s,p.serverStages)===name).length}))} unit="paket" detail={name=>packageDetail(s=>packageStageOf(s,p.serverStages)===name)}/></WorkPanel>
          <WorkPanel title="Status tindakan perbaikan"><Donut open={currentCases.filter(c=>c.status!=="Ditutup").length} closed={currentCases.filter(c=>c.status==="Ditutup").length} detail={status=>caseDetail(c=>status==="Ditutup"?c.status==="Ditutup":c.status!=="Ditutup")}/></WorkPanel>
        </> : balai ? <>
          <WorkPanel title="Keputusan pemeriksaan tercatat"><Columns rows={["Sesuai","Temuan"].map(name=>({name,value:metrics.surveyReviews.filter(r=>r.decision===name).length}))} unit="keputusan" detail={reviewDetail}/></WorkPanel>
          <WorkPanel title="Temuan aktif menurut tingkat"><Bars rows={["Kritis","Mayor","Minor"].map(name=>({name,value:currentCases.filter(c=>c.status!=="Ditutup" && c.severity===name).length}))} unit="kasus" detail={name=>caseDetail(c=>c.status!=="Ditutup"&&c.severity===name)}/></WorkPanel>
          <WorkPanel title="Hasil pemeriksaan antar-paket">{decisionPanel(decisionMatrix(false),r=>r.packageName)}</WorkPanel><WorkPanel title="Keputusan terkini menurut bulan">{decisionPanel(decisionMonths,r=>r.reviewedAt.slice(0,7))}</WorkPanel><WorkPanel title="Riwayat keputusan paket">{historyPanel}</WorkPanel>
        </> : <>
          <WorkPanel title="Temuan aktif menurut Balai"><Bars rows={metrics.byBalai.map(x=>({name:x.name,value:currentCases.filter(c=>c.status!=="Ditutup" && packages[c.packageId]?.project.balai===x.name).length}))} unit="kasus" detail={name=>caseDetail(c=>c.status!=="Ditutup"&&packages[c.packageId]?.project.balai===name)}/></WorkPanel>
          <WorkPanel title="Status Audit Tingkat 3"><Columns rows={["Belum Dimulai","Dalam Review","Klarifikasi","Lulus","Ditolak"].map(name=>({name,value:entries.filter(s=>s.audits.some(a=>a.level===3 && (a.requiresReview ? "Klarifikasi" : a.status)===name)).length}))} unit="paket" detail={name=>packageDetail(s=>s.audits.some(a=>a.level===3&&(a.requiresReview?"Klarifikasi":a.status)===name))}/></WorkPanel>
          <WorkPanel title="Komposisi tindak lanjut"><Donut open={currentCases.filter(c=>c.status!=="Ditutup").length} closed={currentCases.filter(c=>c.status==="Ditutup").length} detail={status=>caseDetail(c=>status==="Ditutup"?c.status==="Ditutup":c.status!=="Ditutup")}/></WorkPanel>
          <WorkPanel title="Hasil pemeriksaan lintas Balai">{decisionPanel(decisionMatrix(true),r=>packages[r.packageId]?.project.balai||"Belum ditentukan")}</WorkPanel><WorkPanel title="Keputusan terkini menurut bulan">{decisionPanel(decisionMonths,r=>r.reviewedAt.slice(0,7))}</WorkPanel><WorkPanel title="Riwayat keputusan paket">{historyPanel}</WorkPanel><WorkPanel title="Keputusan pemeriksaan per jenis survei" className="bi-full-panel"><SurveyInspectionPanel surveyTypes={types} records={biSurveyRows.map(x=>({name:x.name,records:x.value}))} role={role} surveyFilter={survey} reviews={metrics.surveyReviews} onOpenReview={p.openPackageReview} allowedPackageIds={new Set(Object.keys(packages))}/></WorkPanel>
        </>}
      </div>}
      {provider && currentTab === "Semua" && <ProviderWorkHome {...p} packages={packages} embedded onOpenCorrection={p.onOpenCorrection ?? ((id) => p.openPackage(id))} />}
    </div>
  );
}

/** Logged-in users: Dirah dashboard over server packages, with the server sync view one click away. */
function AuthenticatedDirahDashboard({ p }: { p: DashboardProps }) {
  const enriched = useServerEnrichedPackages(p.workflow.role);
  const { reload } = enriched;
  const state = enriched.error ? { status: "error" as const, message: enriched.error } : { status: enriched.loading ? "loading" as const : "ready" as const, truncated: false };
  const serverStages = enriched.stages;
  const biVolumes = useServerVolumes(Object.keys(enriched.packages).sort().join(","));
  const compliance = useServerCompliance(true);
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
        biVolumes={biVolumes}
        serverStages={serverStages ?? {}}
        onCreatePackage={() => setCreatePackageOpen(true)}
      />
      <CompliancePanels data={compliance} />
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
