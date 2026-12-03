import { prepareReviewNavigation, clearReviewNavigation } from "./workflow/reviewNavigation";
import { localPrincipal } from "./workflow/access/packageAccess";
import "./design/v2.css";
import { useResponsiveTables } from "./design/b/useResponsiveTables";
import { LoadingState, Feedback } from "./design/Feedback";
import "./design/paket-a.css";
import "./design/b/paket-b.css";
import "./design/c/paket-c.css";
import { normalizeWorkflowSelection } from "./workflow/legacySelection";
import { isRoleTestMode } from "./workflow/access/packageAccess";
import { localPersistence } from "./workflow/repository/localPersistence";

import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Route, Router as WouterRouter, Switch, useLocation, useSearch } from "wouter";
import { CheckCircle2, CircleAlert } from "lucide-react";

import { workflowSubmodules } from "./app/navigation";
import "./app/admin-ui.css";

import { AppSidebar } from "./components/app/AppSidebar";
import { AppTopbar, MobileFilters } from "./components/app/AppTopbar";
import { DataDialog } from "./components/app/DataDialog";
import { RoleEntryScreen } from "./components/app/RoleEntryScreen";

import { useDemoStore } from "./hooks/useDemoStore";
import { usePackageStore } from "./hooks/usePackageStore";

import { DEMO_SESSION_KEY } from "./lib/demoData";
import { isInPeriod } from "./lib/periods";

import { canViewAdminAccess } from "./pages/adminAccessModel";
import { collectCorrections, correctionReturnTab, ROLE_TABS } from "./pages/corrections/correctionViewModel";
import {
  startNotificationScheduler,
  resolveNotification,
  targetAvailable,
} from "./workflow/notifications/notificationService";
import type { Target } from "./workflow/notifications/notificationEvents";
import type { PageProps } from "./types";
import { documentsPageUrl } from "./pages/serverPicDocumentsData";
import { useServerReviewQueue } from "./pages/serverReviewQueue";

import type { WorkflowRole } from "./workflow/model";
import { derivePackageStage } from "./workflow/packageStore";
import { buildRoleNavigation } from "./workflow/roleNavigation";
import { ROLE_ROUTE_ACCESS, canAccessRoute } from "./workflow/workflowConfig";
import { useServerTaskCount } from "./pages/serverNotificationCount";

// Pages load on first visit; they all render inside the <Suspense> around the content area.
const named = <M, K extends keyof M>(load: () => Promise<M>, key: K) =>
  lazy(() => load().then(module => ({ default: module[key] as React.ComponentType<any> })));
const ServerAdminMonitoringPage = named(() => import("./pages/ServerAdminPages"), "ServerAdminMonitoringPage");
const ServerMasterPage = named(() => import("./pages/ServerAdminPages"), "ServerMasterPage");
const ServerNotificationsPage = lazy(() => import("./pages/ServerNotificationsPage"));
const ServerCompliancePage = named(() => import("./pages/ServerSummaryPages"), "ServerCompliancePage");
const ServerReportsPage = named(() => import("./pages/ServerSummaryPages"), "ServerReportsPage");
const ServerDirectorateAuditPage = named(() => import("./pages/audit/ServerDirectorateAuditPage"), "ServerDirectorateAuditPage");
const ActionsPage = lazy(() => import("./pages/ActionsPage"));
const AuditPage = lazy(() => import("./pages/AuditPage"));
const AdminUsersPage = lazy(() => import("./pages/AdminUsersPage"));
const AdminAccessPage = lazy(() => import("./pages/AdminAccessPage"));
const AdminAuditTrailPage = lazy(() => import("./pages/AdminAuditTrailPage"));
const CompliancePage = lazy(() => import("./pages/CompliancePage"));
const DashboardPage = lazy(() => import("./pages/DashboardPage"));
const DocumentsPage = lazy(() => import("./pages/DocumentsPage"));
const EntryPage = lazy(() => import("./pages/EntryPage"));
const MasterPage = lazy(() => import("./pages/MasterPage"));
const NotificationsPage = lazy(() => import("./pages/NotificationsPage"));
const PackageDetailPage = lazy(() => import("./pages/PackageDetailPage"));
const ServerPackageWorkspace = named(() => import("./pages/PackageDetailPage"), "ServerPackageWorkspace");
const PackagesPage = lazy(() => import("./pages/PackagesPage"));
const ReportsPage = lazy(() => import("./pages/ReportsPage"));
const VerificationPage = lazy(() => import("./pages/VerificationPage"));
const DirectorateAuditPage = lazy(() => import("./pages/DirectorateAuditPage"));
const AdminWorkflowMonitoringPage = lazy(() => import("./pages/AdminWorkflowMonitoringPage"));
const SubmoduleWorkspace = named(() => import("./SubmoduleWorkspace"), "SubmoduleWorkspace");

type AppProps = {
  /** Set by AuthGate after /api/me; absent only in the dev-only role test mode. */
  authenticatedRole?: WorkflowRole;
  userLabel?: string;
  onSignOut?: () => void;
};

export default function App({ authenticatedRole, userLabel, onSignOut }: AppProps = {}) {
  useResponsiveTables();
  const {
    packageStore,
    principal,
    scopedPackages,
    activePackageId,
    activePackage,
    workflow,
    openPackage: selectPackage,
    closePackage,
    setRole,
    updateWorkflow,
    mutationError,
  } = usePackageStore(authenticatedRole);

  const {
    store,
    modal,
    editing,
    notice,
    setNotice: setDemoNotice,
    record,
    addOrEdit,
    updateStatus,
    beginEdit,
    openNew,
    closeDialog,
  } = useDemoStore(packageStore.activeRole, !authenticatedRole);

  const [noticeTone, setNoticeTone] = useState<"error" | undefined>();
  const setNotice = (message: string, tone?: "error") => {
    setNoticeTone(tone);
    setDemoNotice(message);
  };

  // Local reminder scheduler only runs on demo data.
  useEffect(() => {
    if (authenticatedRole) return;
    return startNotificationScheduler();
  }, [authenticatedRole]);
  const [location, setLocation] = useLocation();
  const serverTaskCount = useServerTaskCount(Boolean(authenticatedRole), location);
  const query = useSearch();
  const requestedPackageId = new URLSearchParams(query).get("paket");
  const serverPackageId =
    authenticatedRole && requestedPackageId && /^[1-9]\d*$/.test(requestedPackageId)
      ? requestedPackageId
      : null;
  // Reviewer roles read the queue from the server; providers never see the Balai queue UI.
  const serverReviewQueue = useServerReviewQueue(
    !!authenticatedRole && authenticatedRole !== "Penyedia Jasa / Ketua Tim",
  );

  const [balai, setBalai] = useState("Semua Balai");
  const [periode, setPeriode] = useState("Semester I 2027");
  const [jenis, setJenis] = useState("Semua");

  const [mobileOpen, setMobileOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState("Semua");
  const [reviewNavigationVersion, setReviewNavigationVersion] = useState(0);

  const [selectedSubmodule, setSelectedSubmodule] = useState(() =>
    normalizeWorkflowSelection(
      new URLSearchParams(window.location.search).get("submodule") || "",
    ),
  );

  const [sessionActive, setSessionActive] = useState(
    () =>
      !!authenticatedRole ||
      (isRoleTestMode() &&
        localPersistence.getItem(DEMO_SESSION_KEY) === "active"),
  );

  const routeAllowed =
    canAccessRoute(packageStore.activeRole, location) &&
    (!selectedSubmodule ||
      canAccessRoute(packageStore.activeRole, selectedSubmodule.split(":")[0]));
  const isPackageWorkspace =
    routeAllowed &&
    Boolean(serverPackageId || (!authenticatedRole && activePackageId && activePackage)) &&
    (selectedSubmodule === "/packages:Ringkasan Paket" ||
      workflowSubmodules.has(selectedSubmodule));

  const visibleNav = useMemo(
    () =>
      buildRoleNavigation(
        packageStore.activeRole,
        isPackageWorkspace,
        !authenticatedRole && workflow ? derivePackageStage(workflow) : "Tahap 0",
      ),
    [packageStore.activeRole, isPackageWorkspace, workflow, authenticatedRole],
  );

  useEffect(() => {
    setMobileOpen(false);
    let documentSearch = "";
    if (location === "/documents") {
      try {
        documentSearch =
          JSON.parse(sessionStorage.getItem("jala-document-filters") ?? "{}")
            .search ?? "";
      } catch {
        /* Optional list navigation context. */
      }
    }
    setSearch(documentSearch);
    setActiveTab(
      location === "/documents"
        ? new URLSearchParams(window.location.search).get("tab") || "Semua"
        : "Semua",
    );

    const rawTab = new URLSearchParams(window.location.search).get("tab");
    const requestedTab = location === "/actions" && rawTab === "Audit Tingkat 3" ? "Tindak Lanjut Audit 3" : rawTab;
    if (
      requestedTab &&
      visibleNav
        .find((item) => item.path === location)
        ?.children.some((child) => child.tab === requestedTab)
    )
      setActiveTab(requestedTab);
    const selected = normalizeWorkflowSelection(
      new URLSearchParams(window.location.search).get("submodule") || "",
    );

    setSelectedSubmodule(
      selected.startsWith(`${location}:`) &&
        !(location === "/documents" && !workflowSubmodules.has(selected))
        ? selected
        : "",
    );
  }, [location, query]);

  const scoped = useMemo(
    () =>
      store.surveys.filter(
        (survey) =>
          (balai === "Semua Balai" || survey.balai === balai) &&
          (jenis === "Semua" || survey.jenis === jenis) &&
          isInPeriod(survey.tanggal, periode),
      ),
    [store.surveys, balai, jenis, periode],
  );

  const enterAsRole = (role: WorkflowRole) => {
    if (!isRoleTestMode()) return;
    setRole(role);

    localPersistence.setItem(DEMO_SESSION_KEY, "active");

    setSessionActive(true);
    setSelectedSubmodule("");
    setLocation(isRoleTestMode() ? "/?testRoles=1" : "/");
  };

  const switchRole = () => {
    if (onSignOut) {
      onSignOut();
      return;
    }
    localPersistence.removeItem(DEMO_SESSION_KEY);
    setSessionActive(false);
    setSelectedSubmodule("");
    setMobileOpen(false);
    setLocation("/");
  };

  const navigateSubmodule = (selection: string) => {
    // Admin next action opens the administration page, not a package workflow.
    if (selection === "/audit:Pengguna") {
      setSelectedSubmodule("");
      setActiveTab("Pengguna");
      setLocation("/audit");
      setMobileOpen(false);
      return;
    }
    if (selection === "/verification:Antrian Balai") {
      setSelectedSubmodule("");
      setActiveTab("Semua");
      setLocation("/verification" + (isRoleTestMode() ? "?testRoles=1" : ""));
      setMobileOpen(false);
      return;
    }
    if (
      selection.startsWith("/documents:") &&
      !workflowSubmodules.has(selection)
    ) {
      setSelectedSubmodule("");
      setActiveTab(selection.split(":")[1] || "Semua");
      setLocation(documentsPageUrl(window.location.href, selection.split(":")[1] || "Semua"));
      return;
    }
    const url = new URL(window.location.href);

    url.searchParams.set("submodule", selection);

    setSelectedSubmodule(selection);

    setLocation(`${selection.split(":")[0]}${url.search}${url.hash}`);

    setMobileOpen(false);
  };

  const clearSubmodule = () => {
    setSelectedSubmodule("");

    const url = new URL(window.location.href);

    url.searchParams.delete("submodule");

    window.history.replaceState(window.history.state, "", url);
  };

  const openPackage = (id: string) => {
    if (authenticatedRole) {
      // Server packages are addressed by numeric paket_id in the URL.
      if (!/^[1-9]\d*$/.test(id)) {
        setNotice("Pilih paket server melalui menu Paket.");
        return;
      }
      setSelectedSubmodule("/packages:Ringkasan Paket");
      setLocation(`/packages?paket=${encodeURIComponent(id)}&submodule=${encodeURIComponent("/packages:Ringkasan Paket")}`);
      setNotice("");
      return;
    }
    if (!selectPackage(id)) {
      setNotice("Paket tidak ditemukan.");
      return;
    }

    clearReviewNavigation(sessionStorage, id);
    setSelectedSubmodule("/packages:Ringkasan Paket");

    setLocation(
      "/packages?submodule=%2Fpackages%3ARingkasan%20Paket" +
        (isRoleTestMode() ? "&testRoles=1" : ""),
    );

    setNotice("Workspace paket dibuka.");
  };

  const openPackageReview: PageProps["openPackageReview"] = (
    id,
    selection,
    context,
  ) => {
    if (authenticatedRole) {
      if (!/^[1-9]\d*$/.test(id)) {
        setNotice("Pilih paket server melalui menu Paket.");
        return;
      }
      setSelectedSubmodule(selection);
      setLocation(`${selection.split(":")[0]}?paket=${encodeURIComponent(id)}&submodule=${encodeURIComponent(selection)}`);
      return;
    }
    if (!scopedPackages[id] || !selectPackage(id)) {
      setNotice("Paket tidak tersedia dalam akses Anda.");
      return;
    }
    prepareReviewNavigation(sessionStorage, id, selection, context, scopedPackages[id].project.surveyTypes);
    setReviewNavigationVersion(version => version + 1);
    navigateSubmodule(selection);
  };

  const openCorrection = (packageId: string, correctionId: string) => {
    if (authenticatedRole) {
      // Server cases live in the package workspace, addressed by paket + koreksi in the URL.
      const selection = "/actions:Koreksi berbukti";
      setSelectedSubmodule(selection);
      setLocation(`/actions?paket=${encodeURIComponent(packageId)}&koreksi=${encodeURIComponent(correctionId)}&submodule=${encodeURIComponent(selection)}`);
      return;
    }
    const target = scopedPackages[packageId];
    const correction = target?.corrections?.find(
      (item) => item.id === correctionId,
    );

    if (!target || !correction) {
      setNotice("Kasus tidak ditemukan atau paket tidak dapat diakses.");
      return;
    }

    if (!selectPackage(packageId)) {
      setNotice("Anda tidak memiliki akses ke paket ini.");
      return;
    }

    try {
      localPersistence.setItem(
        `jala-correction-selection:${packageId}`,
        correctionId,
      );
    } catch {
      setNotice("Pilihan kasus tidak dapat disimpan di sesi lokal.");
      return;
    }

    // Carry only queue context, not query parameters from unrelated modules.
    const params = new URLSearchParams();
    params.set("submodule", "/actions:Koreksi berbukti");
    if (location === "/actions" && !selectedSubmodule) {
      if (ROLE_TABS[principal.role].includes(activeTab)) params.set("tab", activeTab);
      const filter = new URLSearchParams(window.location.search).get("package");
      if (filter === packageId) params.set("package", filter);
    }
    if (isRoleTestMode()) params.set("testRoles", "1");
    setSelectedSubmodule("/actions:Koreksi berbukti");
    setLocation(`/actions?${params}`);
    setMobileOpen(false);
  };

  const openNotificationTarget = (target: Target, notificationId?: string) => {
    const checked = notificationId
      ? resolveNotification(notificationId, scopedPackages, principal).target
      : target;
    const state = scopedPackages[checked.packageId];
    if (
      !state ||
      !principal.packageIds.includes(checked.packageId) ||
      !targetAvailable(checked, state)
    )
      throw new Error("Pekerjaan tidak tersedia atau tidak dapat diakses.");
    if (checked.module === "correction") {
      openCorrection(checked.packageId, checked.caseId);
      return;
    }
    if (checked.module === "document") {
      openPackageBA(checked.packageId, checked.identity.kind, {
        ...checked.identity,
        returnTo: "/notifications",
      });
      return;
    }
    if (!selectPackage(checked.packageId))
      throw new Error("Penugasan paket tidak tersedia.");
    prepareReviewNavigation(sessionStorage, checked.packageId, checked.selection, checked, state.project.surveyTypes);
    setReviewNavigationVersion(version => version + 1);
    navigateSubmodule(checked.selection);
  };

  const openPackageBA = (
    id: string,
    kind: string,
    context?: {
      survey?: string;
      period?: number;
      auditLevel?: number;
      returnTo?: string;
      acceptanceScope?: import("./workflow/ba/documentIdentity").AcceptanceScope;
      activityRef?: string;
    },
  ) => {
    if (authenticatedRole) {
      setSelectedSubmodule("");
      setActiveTab("Semua");
      setLocation(`/documents?tab=Semua&paket=${encodeURIComponent(id)}`);
      setNotice("");
      return;
    }
    if (!selectPackage(id)) {
      setNotice("Paket tidak ditemukan.");
      return;
    }

    try {
      localPersistence.setItem(
        "jala-ba-navigation-v2",
        JSON.stringify({
          packageId: id,
          kind,
          period: context?.period ?? scopedPackages[id]?.activeCyclePeriod ?? 1,
          survey: context?.survey,
          auditLevel: context?.auditLevel,
          acceptanceScope: context?.acceptanceScope,
          activityRef: context?.activityRef,
        }),
      );

      localPersistence.setItem(
        "jala-ba-return-to",
        context?.returnTo ??
          (packageStore.activeRole === "Penyedia Jasa / Ketua Tim"
            ? "/documents:Tugas Dokumen"
            : packageStore.activeRole === "PIC Balai / Pengguna Jasa"
              ? "/documents:Dokumen Paket"
              : packageStore.activeRole === "Direktorat / Pusat"
                ? "/documents:Audit & Dokumen Pusat"
                : "/documents:Monitoring Dokumen"),
      );
    } catch {
      // Preferensi navigasi lokal bersifat opsional.
    }

    navigateSubmodule("/documents:BA & dokumen workflow");
  };

  const returnToCorrections = () => {
    const params = new URLSearchParams();
    const fromCase = selectedSubmodule === "/actions:Koreksi berbukti";
    const origin = new URLSearchParams(window.location.search);
    let item;
    if (fromCase && activePackageId && scopedPackages[activePackageId]) {
      try {
        const id = localPersistence.getItem(`jala-correction-selection:${activePackageId}`);
        item = collectCorrections({ [activePackageId]: scopedPackages[activePackageId] }).find(row => row.id === id);
      } catch { /* Queue navigation remains available without local selection. */ }
    }
    const tab = correctionReturnTab(principal.role, fromCase ? origin.get("tab") ?? "" : "", item);
    params.set("tab", tab);
    const filter = origin.get("package");
    if (fromCase && filter && filter === activePackageId && Object.hasOwn(scopedPackages, filter)) params.set("package", filter);
    if (isRoleTestMode()) params.set("testRoles", "1");
    setSelectedSubmodule("");
    setActiveTab(tab);
    setLocation(`/actions?${params}`);
  };

  const backToPackages = () => {
    closePackage();
    setSelectedSubmodule("");
    setLocation("/packages");
  };

  const pageProps: PageProps = {
    store,
    workflow,
    packages: scopedPackages,
    openPackage,
    openCorrection,
    openPackageReview,
    openPackageBA,
    balai,
    periode,
    jenis,
    scoped,
    search,
    setSearch,
    activeTab,
    setActiveTab,
    openNew,
    beginEdit,
    updateStatus,
    record,
    setNotice,
    serverReviewQueue,
  };

  const roleVerificationPage =
    packageStore.activeRole === "Admin" ? (
      authenticatedRole ? <ServerAdminMonitoringPage {...pageProps} /> : <AdminWorkflowMonitoringPage {...pageProps} />
    ) : packageStore.activeRole === "Direktorat / Pusat" ? (
      authenticatedRole ? <ServerDirectorateAuditPage {...pageProps} /> : <DirectorateAuditPage {...pageProps} />
    ) : packageStore.activeRole === "PIC Balai / Pengguna Jasa" ? (
      <VerificationPage {...pageProps} />
    ) : (
      <Feedback
        kind="empty"
        title="Pemeriksaan berada di dalam paket"
        description="Buka paket untuk melihat hasil sumber dan audit internal. Review Balai serta Audit Tingkat 3 berada pada peran berwenang."
        actionLabel="Buka Paket Saya"
        onBack={() => setLocation("/packages")}
      />
    );

  const packageList = (
    <PackagesPage
      packages={scopedPackages}
      role={packageStore.activeRole}
      onOpen={openPackage}
      onOpenReview={openPackageReview}
      serverReviewQueue={serverReviewQueue}
    />
  );

  if (!sessionActive) {
    return (
      <RoleEntryScreen
        currentRole={packageStore.activeRole}
        onEnter={enterAsRole}
      />
    );
  }

  return (
    <WouterRouter>
      <div className={`app-shell jm-shell b-shell v2-shell ${principal.role === "Penyedia Jasa / Ketua Tim" ? "v2-provider" : ""}${authenticatedRole === "Admin" ? " admin-shell" : ""}`}>
        <a className="jm-skip" href="#main-content">
          Lewati ke konten
        </a>
        <AppSidebar
          mobileOpen={mobileOpen}
          navigation={visibleNav}
          location={location}
          activeTab={activeTab}
          selectedSubmodule={selectedSubmodule}
          activePackageId={serverPackageId || (!authenticatedRole ? activePackageId : null)}
          isPackageWorkspace={isPackageWorkspace}
          onCloseMobile={() => setMobileOpen(false)}
          onClearSubmodule={clearSubmodule}
          onNavigateSubmodule={navigateSubmodule}
          onSetActiveTab={setActiveTab}
          onSetLocation={setLocation}
        />

        <main className="main-area">
          {authenticatedRole && !isPackageWorkspace && (
            <div className="auth-local-notice">
              Masuk sebagai {userLabel}. Semua data paket, tahap 0–6, koreksi, notifikasi, laporan dan dokumen dibaca dari server Supabase.
            </div>
          )}
          <AppTopbar
            isPackageWorkspace={
              isPackageWorkspace &&
              selectedSubmodule !== "/documents:BA & dokumen workflow" &&
              selectedSubmodule !== "/actions:Koreksi berbukti"
            }
            packageName={serverPackageId ? `Paket #${serverPackageId}` : activePackage?.project.packageName}
            location={location}
            navigation={visibleNav}
            balai={balai}
            setBalai={setBalai}
            periode={periode}
            setPeriode={setPeriode}
            jenis={jenis}
            setJenis={setJenis}
            activeRole={packageStore.activeRole}
            onSwitchRole={switchRole}
            onOpenMobile={() => setMobileOpen(true)}
            notificationCount={authenticatedRole ? serverTaskCount : undefined}
          />

          <div className="content" id="main-content" tabIndex={-1}>
            <Suspense fallback={<LoadingState />}>
              {mutationError ? (
                <div
                  className="notice notice-error"
                  role="alert"
                  data-testid="mutation-error"
                >
                  <CircleAlert size={14} aria-hidden="true" />
                  {mutationError}
                </div>
              ) : (
                notice && !(location === "/actions" && notice === "Workspace paket dibuka.") && (
                  <div
                    className={
                      noticeTone === "error" ? "notice notice-error" : "notice"
                    }
                    role={noticeTone === "error" ? "alert" : "status"}
                    data-testid={
                      noticeTone === "error" ? "mutation-error" : "status-toast"
                    }
                  >
                    {noticeTone === "error" ? (
                      <CircleAlert size={14} />
                    ) : (
                      <CheckCircle2 size={14} />
                    )}
                    {notice}
                  </div>
                )
              )}

              {!isPackageWorkspace && location === "/entry" && (
                <MobileFilters
                  balai={balai}
                  setBalai={setBalai}
                  periode={periode}
                  setPeriode={setPeriode}
                  jenis={jenis}
                  setJenis={setJenis}
                  showJenis={true}
                />
              )}

              {!routeAllowed ? (
                <Feedback
                  kind={
                    Object.values(ROLE_ROUTE_ACCESS).flat().includes(location)
                      ? "forbidden"
                      : "not-found"
                  }
                  title={
                    Object.values(ROLE_ROUTE_ACCESS).flat().includes(location)
                      ? "Halaman ini di luar kewenangan Anda"
                      : "Halaman tidak ditemukan"
                  }
                  description={
                    Object.values(ROLE_ROUTE_ACCESS).flat().includes(location)
                      ? `Peran ${packageStore.activeRole} tidak memiliki akses ke halaman ini. Gunakan menu sesuai penugasan Anda.`
                      : "Alamat mungkin berubah atau tidak tersedia. Kembali ke beranda untuk melanjutkan pekerjaan."
                  }
                  onBack={() => {
                    clearSubmodule();
                    setLocation("/");
                  }}
                />
              ) : location === "/notifications" ||
                selectedSubmodule.startsWith("/notifications:") ? (
                authenticatedRole ? <ServerNotificationsPage {...pageProps} /> : <NotificationsPage
                  {...pageProps}
                  principal={principal}
                  onOpen={openNotificationTarget}
                />
              ) : location === "/verification" &&
                !workflowSubmodules.has(selectedSubmodule) ? (
                roleVerificationPage
              ) : selectedSubmodule.startsWith("/documents:") &&
                !workflowSubmodules.has(selectedSubmodule) ? (
                <DocumentsPage
                  {...pageProps}
                  activeTab={selectedSubmodule.split(":")[1]}
                  authenticatedRole={authenticatedRole}
                  packageId={serverPackageId}
                />
              ) : authenticatedRole && serverPackageId && workflowSubmodules.has(selectedSubmodule) ? (
                <ServerPackageWorkspace
                  key={`${serverPackageId}:${authenticatedRole}`}
                  packageId={serverPackageId}
                  role={authenticatedRole}
                  selection={selectedSubmodule}
                  onBack={backToPackages}
                  onNavigate={navigateSubmodule}
                  dirahShell
                />
              ) : selectedSubmodule ? (
                workflowSubmodules.has(selectedSubmodule) ? (
                  !authenticatedRole && activePackageId && activePackage ? (
                    <PackageDetailPage
                      // Every stage/role transition owns a fresh view tree. Prevent stale note toolbars
                      // from carrying over into another stage while preserving persisted audit state.
                      key={`${activePackageId}:${selectedSubmodule}:${activePackage.role}:${reviewNavigationVersion}`}
                      packageId={activePackageId}
                      workflow={activePackage}
                      principal={principal}
                      notesRecipient={localPrincipal("Penyedia Jasa / Ketua Tim", packageStore.packages)}
                      selection={selectedSubmodule}
                      onBack={backToPackages}
                      onReturnToCorrections={returnToCorrections}
                      onNavigate={navigateSubmodule}
                      onUpdate={updateWorkflow}
                      setNotice={setNotice}
                    />
                  ) : (
                    packageList
                  )
                ) : (
                  <SubmoduleWorkspace
                    selection={selectedSubmodule}
                    {...pageProps}
                    onBack={() => {
                      clearSubmodule();
                      setActiveTab("Semua");
                    }}
                  />
                )
              ) : (
                <Switch>
                  <Route path="/">
                    <DashboardPage {...pageProps} onOpenCorrection={openCorrection} dashboardAuthenticated={Boolean(authenticatedRole)} canCreatePackage={authenticatedRole === "Penyedia Jasa / Ketua Tim"} />
                  </Route>

                  <Route path="/data-master">
                    {authenticatedRole ? <ServerMasterPage /> : <MasterPage {...pageProps} />}
                  </Route>

                  <Route path="/packages">{packageList}</Route>

                  <Route path="/entry">
                    <EntryPage {...pageProps} />
                  </Route>

                  <Route path="/verification">{roleVerificationPage}</Route>

                  <Route path="/actions">
                    <ActionsPage
                      {...pageProps}
                      authenticatedRole={authenticatedRole}
                      principal={principal}
                      onOpenCorrection={openCorrection}
                    />
                  </Route>

                  <Route path="/compliance">
                    {authenticatedRole ? <ServerCompliancePage {...pageProps} /> : <CompliancePage {...pageProps} />}
                  </Route>

                  <Route path="/reports">
                    {authenticatedRole ? <ServerReportsPage {...pageProps} principal={principal} /> : <ReportsPage
                      key={principal.id + principal.role}
                      {...pageProps}
                      principal={principal}
                    />}
                  </Route>

                  <Route path="/documents">
                    <DocumentsPage {...pageProps} authenticatedRole={authenticatedRole} packageId={serverPackageId} />
                  </Route>

                  <Route path="/notifications">
                    {authenticatedRole ? <ServerNotificationsPage {...pageProps} /> : <NotificationsPage
                      {...pageProps}
                      principal={principal}
                      onOpen={openNotificationTarget}
                    />}
                  </Route>

                  <Route path="/audit">
                    {authenticatedRole && canViewAdminAccess(pageProps.workflow.role)
                      ? pageProps.activeTab === "Hak akses" ? <AdminAccessPage />
                        : pageProps.activeTab === "Jejak aktivitas" ? <AdminAuditTrailPage />
                          : <AdminUsersPage />
                      : <AuditPage {...pageProps} />}
                  </Route>

                  <Route>
                    <Feedback
                      kind="not-found"
                      title="Halaman tidak ditemukan"
                      description="Gunakan navigasi untuk membuka halaman yang tersedia."
                      onBack={() => setLocation("/")}
                    />
                  </Route>
                </Switch>
              )}
            </Suspense>
          </div>
        </main>

        {modal && (
          <DataDialog
            type={modal}
            editing={editing}
            store={store}
            onClose={closeDialog}
            onSave={addOrEdit}
          />
        )}
      </div>
    </WouterRouter>
  );
}
