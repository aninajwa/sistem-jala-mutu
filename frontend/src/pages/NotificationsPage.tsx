import { usePackageDocumentsIndex } from "../workflow/ba/usePackageDocumentsIndex";
import { markServerRead, serverReadStatus, NOTIFICATION_SAVE_FAILED } from "../workflow/notifications/serverNotifications";
import {useLocation} from "wouter";
import {useOverduePageCases} from "../workflow/notifications/useOverduePageCases";
import {overdueInbox,markOverdueInboxRead,type OverdueInboxItem} from "../workflow/notifications/overdueInbox";
import {overduePageCases,overduePageActor,overduePageTab} from "../workflow/notifications/overduePageAdapter";
import {demoActions} from "../workflow/notifications/demoOverdueWorkflow";
import { FilterPanel } from "../design/b/FilterPanel";
import { useEffect, useState } from "react";
import type { PageProps } from "../types";
import type { Principal } from "../workflow/repository/contracts";
import type {
  Notification,
  Target,
} from "../workflow/notifications/notificationEvents";
import {
  markRead,
  readConfig,
  NOTIFICATION_CHANGED,
} from "../workflow/notifications/notificationRepository";
import {
  accessibleAgenda,
  currentWorkflowTasks,
  notificationView,
  notificationError,
  NOTIFICATION_ERROR,
} from "../workflow/notifications/notificationService";
import {
  jakartaDay,
  days,
} from "../workflow/notifications/notificationSchedule";
import { viewerMember } from "../workflow/notifications/notificationRules";
import { inboxScope, reminderDueLabel } from "../workflow/notifications/inboxPresentation";
import { obligationTasks } from "../workflow/notifications/obligationTasks";
import { correctionTasks } from "../workflow/notifications/correctionTasks";
import NotificationCalendar from "../workflow/notifications/NotificationCalendar";
import AdminNotificationSettings from "./AdminNotificationSettings";
import NotificationRow, { type RowTone } from "./NotificationRow";
import "./notifications.css";
import { useMyNotes } from "../workflow/comments/useServerNotes";

type Props = PageProps & {
  principal: Principal;
  onOpen: (target: Target, notificationId?: string) => void;
};
type View = "Semua" | "Tugas" | "Jadwal";
const Icon = ({
  name,
}: {
  name:
    | "bell"
    | "task"
    | "calendar"
    | "search"
    | "check"
    | "clock"
    | "inbox"
    | "filter"
    | "arrow"
    | "shield";
}) => {
  const common = {
    width: 20,
    height: 20,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };
  const paths = {
    bell: (
      <>
        <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
        <path d="M10 21h4" />
      </>
    ),
    task: (
      <>
        <rect x="4" y="4" width="16" height="16" rx="3" />
        <path d="m8 12 3 3 5-6" />
      </>
    ),
    calendar: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M7 3v4M17 3v4M3 10h18" />
      </>
    ),
    search: (
      <>
        <circle cx="10.5" cy="10.5" r="6.5" />
        <path d="m16 16 5 5" />
      </>
    ),
    check: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="m8 12 3 3 5-6" />
      </>
    ),
    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    inbox: (
      <>
        <path d="M4 4h16l2 12v4H2v-4L4 4Z" />
        <path d="M2 15h6l2 3h4l2-3h6" />
      </>
    ),
    filter: (
      <>
        <path d="M4 7h16M7 12h10M10 17h4" />
      </>
    ),
    arrow: (
      <>
        <path d="M5 12h14m-6-6 6 6-6 6" />
      </>
    ),
    shield: (
      <>
        <path d="m12 2 8 4v6c0 5-3 8-8 10-5-2-8-5-8-10V6l8-4Z" />
        <path d="m9 12 2 2 4-4" />
      </>
    ),
  };
  return <svg {...common}>{paths[name]}</svg>;
};
export default function NotificationsPage(p: Props) {
  const [,navigate] = useLocation();
  const overdue = useOverduePageCases(p.principal);
  // Logged-in users: Catatan Direktorat / Pengawasan Lapangan addressed to them (server), listed with the inbox.
  const myNotes = useMyNotes(p.principal.source === "server", p.principal.id);
  const [, refresh] = useState(0),
    [query, setQuery] = useState(""),
    [pkg, setPkg] = useState(""),
    [unread, setUnread] = useState(false),
    [historical, setHistorical] = useState(false),
    [advanced, setAdvanced] = useState(false),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [error, setError] = useState("");
  useEffect(() => {
    const update = () => refresh((n) => n + 1);
    window.addEventListener(NOTIFICATION_CHANGED, update);
    window.addEventListener(NOTIFICATION_ERROR, update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener(NOTIFICATION_CHANGED, update);
      window.removeEventListener(NOTIFICATION_ERROR, update);
      window.removeEventListener("storage", update);
    };
  }, []);
  const packages = p.packages ?? {},
    role = p.principal.role,
    isAdmin = role === "Admin",
    isProvider = role === "Penyedia Jasa / Ketua Tim",
    isCentre = role === "Direktorat / Pusat";
  const serverTasks = p.principal.source === "server" && !isAdmin;
  const failedDocuments = usePackageDocumentsIndex(
    p.principal.packageIds.filter(id => packages[id]?.project.id === id), serverTasks);
  useEffect(() => {
    const onFailure = () => setError("Status baca atau pengaturan belum tersimpan. Coba kembali setelah layanan tersedia.");
    window.addEventListener(NOTIFICATION_SAVE_FAILED, onFailure);
    return () => window.removeEventListener(NOTIFICATION_SAVE_FAILED, onFailure);
  }, []);
  const receiptKey = (task: {id: string; status: string}) => JSON.stringify(["tugas", task.id, task.status]);
  const receipt = (task: {id: string; status: string}) => {
    const key = receiptKey(task);
    return serverTasks && key.length <= 300 ? key : undefined;
  };
  const taskMeta = (task: {id: string; status: string}) => {
    const key = receipt(task);
    return key ? `${task.status} · ${serverReadStatus(key)}` : task.status;
  };
  let storageError = "";
  let config;
  try {
    config = readConfig().config;
  } catch (e) {
    storageError = String(e);
    config = {
      version: 1 as const,
      members: [],
      bindings: {},
      confirmedDates: {},
      escalations: [],
    };
  }
  const member = viewerMember(config, p.principal);
  let all: Notification[] = [];
  try {
    all = notificationView(packages, p.principal);
  } catch (e) {
    storageError = String(e);
  }
  const agenda = accessibleAgenda(packages, config, p.principal),
    menu: View =
      p.activeTab === "Jadwal"
        ? "Jadwal"
        : p.activeTab === "Tugas"
          ? "Tugas"
          : "Semua";
  const demoEnabled=import.meta.env.DEV&&import.meta.env.VITE_NOTIFICATION_DEMO==='true';
  let demoInbox:OverdueInboxItem[]=[];
  try { demoInbox=overdueInbox(window.localStorage,p.principal,demoEnabled,overdue.cases); } catch(e){storageError=String(e);}
  const scopedInbox = inboxScope(all, demoInbox, historical);
  const visibleDemoInbox=menu==='Semua'?scopedInbox.demo.filter(n=>(!unread||!n.read)&&(!pkg||pkg===n.packageId)&&(!from||jakartaDay(new Date(n.at))>=from)&&(!to||jakartaDay(new Date(n.at))<=to)&&`${n.title} ${n.packageId} ${packages[n.packageId]?.project.packageName??''}`.toLowerCase().includes(query.toLowerCase())):[];
  const assignedNotes = myNotes.notes.filter(note => p.principal.packageIds.includes(note.packageId));
  const active = all.filter((n) => n.relevance === "active"),
    liveCorrections = correctionTasks(packages, config, p.principal),
    baseWorkflow = currentWorkflowTasks(packages, config, p.principal),
    scheduledTasks = obligationTasks(packages, config, p.principal, jakartaDay(), baseWorkflow),
    liveWorkflow = [...baseWorkflow, ...scheduledTasks],
    visibleWorkflow = menu === "Tugas" ? liveWorkflow.filter((t) => (!pkg || t.packageId === pkg) && `${t.title} ${t.packageId} ${packages[t.packageId]?.project.packageName}`.toLowerCase().includes(query.toLowerCase())) : [],
    visibleCorrections = menu === "Tugas" ? liveCorrections.filter((t) => (!pkg || t.packageId === pkg) && `${t.title} ${t.packageId} ${packages[t.packageId]?.project.packageName}`.toLowerCase().includes(query.toLowerCase())) : [],
    visibleNotes = menu === "Semua" ? assignedNotes.filter(n => (!unread || !n.readAt) && (!pkg || n.packageId === pkg) &&
      (!from || jakartaDay(new Date(n.at)) >= from) && (!to || jakartaDay(new Date(n.at)) <= to) &&
      `${n.title} ${n.text} ${n.packageId} ${n.packageName}`.toLowerCase().includes(query.toLowerCase())) : [],
    unreadNotes = assignedNotes.filter(n => !n.readAt),
    unreadCount = scopedInbox.unreadCount + unreadNotes.length,
    agendaCount = agenda.filter((o) => !o.completed && !o.cancelled).length;
  const list = scopedInbox.records.filter(
    (n) =>
      menu !== "Tugas" &&
      (menu !== "Jadwal" || !!n.obligationId) &&
      (!unread || !n.readAt) &&
      (!pkg || n.packageId === pkg) &&
      (!from || jakartaDay(new Date(n.occurredAt)) >= from) &&
      (!to || jakartaDay(new Date(n.occurredAt)) <= to) &&
      `${n.title} ${n.packageId} ${packages[n.packageId]?.project.packageName}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const title = isAdmin
    ? "Aktivitas administrasi"
    : isProvider
      ? "Pekerjaan dan informasi paket"
      : isCentre
        ? "Pemeriksaan tingkat Direktorat"
        : "Pemeriksaan dan tindak lanjut Balai";
  const taskLabel = isAdmin
    ? "Pengaturan Notifikasi"
    : isProvider
      ? "Perlu ditindaklanjuti"
      : "Menunggu pemeriksaan";
  const overdueTasks = overdue.actor ? overdue.cases.filter(c=>demoActions(c,overdue.actor!).length>0) : [];
  const visibleOverdue = menu === "Tugas" ? overdueTasks.filter(c=>(!pkg||pkg===c.packageId)&&`${c.title} ${c.packageId} ${packages[c.packageId]?.project.packageName??""}`.toLowerCase().includes(query.toLowerCase())) : [];
  const actionCount = liveCorrections.length + liveWorkflow.length + overdueTasks.length;
  const reminderCount = active.filter((n) => !!n.obligationId).length;
  const today = jakartaDay();
  // KPI antrean: hanya kewajiban yang benar-benar dapat diakses, bukan notifikasi global.
  const taskObligations = agenda.filter(
    (o) =>
      !o.completed &&
      !o.cancelled &&
      (scheduledTasks.some((t) => t.obligation.id === o.id) || (o.kind === "correction" && liveCorrections.some((t) => t.packageId === o.packageId && t.caseId === o.subject.id))),
  );
  const taskDueSoon = taskObligations.filter(
    (o) => days(today, o.dueDate) >= 0 && days(today, o.dueDate) <= 7,
  ).length;
  const taskOverdue = taskObligations.filter(
    (o) => days(today, o.dueDate) < 0,
  ).length;
  function toneFor(n: Notification): RowTone {
    return n.relevance === "resolved"
      ? "success"
      : n.actionRequired
        ? "action"
        : n.obligationId
          ? "warning"
          : "info";
  }
  function run(fn: () => void) {
    try {
      fn();
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }
  function readDemo(ids:string[]){markOverdueInboxRead(window.localStorage,p.principal,demoEnabled,ids,new Date());refresh(n=>n+1);}
  function openDemo(id:string,notificationId?:string){run(()=>{const actor=overduePageActor(p.principal,demoEnabled);const c=overduePageCases(window.localStorage,p.principal,demoEnabled,new Date()).find(c=>c.id===id);if(!actor||!c)throw new Error('Kasus tidak tersedia untuk akun ini.');if(notificationId)readDemo([notificationId]);navigate(`/actions?${new URLSearchParams({tab:overduePageTab(c,actor),overdueCase:c.id,package:c.packageId,testRoles:'1'})}`);});}
  function openNotification(n: Notification) {
    run(() => {
      p.onOpen(n.target, n.id);
      markRead([n.id], p.principal, packages);
    });
  }
  return (
    <div className={`notif-page notif-view-${menu.toLowerCase()}`}>
      <div className="notif-intro">
        <div>
          <h1>
            {menu === "Tugas"
              ? taskLabel
              : menu === "Jadwal"
                ? "Jadwal & Pengingat"
                : "Semua notifikasi"}
          </h1>
          <p>
            {menu === "Tugas"
              ? isAdmin
                ? "Kelola penerima dan jadwal notifikasi."
                : "Pekerjaan yang membutuhkan perhatian Anda."
              : menu === "Jadwal"
                ? "Pantau agenda dan tenggat kegiatan berdasarkan jadwal yang sudah dikonfirmasi."
                : title}
          </p>
        </div>
      </div>
      {failedDocuments.size > 0 && <p role="status" className="wf-note">Tugas sebagian dokumen belum dapat dimuat. Pekerjaan lain tetap ditampilkan.</p>}
      {(error || storageError || notificationError()) && (
        <div role="alert" className="notif-warning">
          Ada kendala saat memuat notifikasi.{" "}
          {error || storageError || notificationError()}
        </div>
      )}

      {overdue.error && <div role="alert" className="notif-warning">{overdue.error}</div>}
      {!(isAdmin && menu === "Tugas") && (
        <div className="notif-summary" aria-label="Ringkasan notifikasi">
          {menu === "Tugas" ? (
            <>
              <div className="notif-stat notif-stat-blue">
                <span className="notif-stat-icon">
                  <Icon name="task" />
                </span>
                <div>
                  <span className="notif-stat-number">{actionCount}</span>
                  <span className="notif-stat-label">
                    {isProvider
                      ? "Perlu ditindaklanjuti"
                      : "Antrean pemeriksaan"}
                  </span>
                </div>
              </div>
              <div className="notif-stat notif-stat-amber">
                <span className="notif-stat-icon">
                  <Icon name="clock" />
                </span>
                <div>
                  <span className="notif-stat-number">{taskDueSoon}</span>
                  <span className="notif-stat-label">Tenggat ≤ 7 hari</span>
                </div>
              </div>
              <div className="notif-stat notif-stat-red">
                <span className="notif-stat-icon">
                  <Icon name="shield" />
                </span>
                <div>
                  <span className="notif-stat-number">{taskOverdue}</span>
                  <span className="notif-stat-label">Lewat tenggat</span>
                </div>
              </div>
            </>
          ) : menu === "Jadwal" ? (
            <>
              <div className="notif-stat notif-stat-blue">
                <span className="notif-stat-icon">
                  <Icon name="calendar" />
                </span>
                <div>
                  <span className="notif-stat-number">{agendaCount}</span>
                  <span className="notif-stat-label">Agenda aktif</span>
                </div>
              </div>
              <div className="notif-stat notif-stat-amber">
                <span className="notif-stat-icon">
                  <Icon name="clock" />
                </span>
                <div>
                  <span className="notif-stat-number">
                    {
                      agenda.filter(
                        (o) =>
                          !o.completed &&
                          !o.cancelled &&
                          days(jakartaDay(), o.dueDate) >= 0 &&
                          days(jakartaDay(), o.dueDate) <= 7,
                      ).length
                    }
                  </span>
                  <span className="notif-stat-label">Mendekati tenggat</span>
                </div>
              </div>
              <div className="notif-stat notif-stat-teal">
                <span className="notif-stat-icon">
                  <Icon name="bell" />
                </span>
                <div>
                  <span className="notif-stat-number">{reminderCount}</span>
                  <span className="notif-stat-label">Pengingat aktif</span>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="notif-stat notif-stat-blue">
                <span className="notif-stat-icon">
                  <Icon name="bell" />
                </span>
                <div>
                  <span className="notif-stat-number">{unreadCount}</span>
                  <span className="notif-stat-label">Belum dibaca</span>
                </div>
              </div>
              <div className="notif-stat notif-stat-amber">
                <span className="notif-stat-icon">
                  <Icon name={isAdmin ? "shield" : "task"} />
                </span>
                <div>
                  <span className="notif-stat-number">
                    {isAdmin
                      ? config.members.filter((m) => m.active).length
                      : actionCount}
                  </span>
                  <span className="notif-stat-label">
                    {isAdmin ? "Penerima aktif" : taskLabel}
                  </span>
                </div>
              </div>
              <div className="notif-stat notif-stat-teal">
                <span className="notif-stat-icon">
                  <Icon name="calendar" />
                </span>
                <div>
                  <span className="notif-stat-number">
                    {isAdmin
                      ? Object.keys(config.confirmedDates).length
                      : agendaCount}
                  </span>
                  <span className="notif-stat-label">
                    {isAdmin ? "Tanggal dikonfirmasi" : "Agenda aktif"}
                  </span>
                </div>
              </div>
            </>
          )}
        </div>
      )}
      {isAdmin && menu === "Tugas" ? (
        <AdminNotificationSettings
          principal={p.principal}
          packages={packages}
          onSaved={p.setNotice}
        />
      ) : menu === "Jadwal" ? (
        <div className="notif-schedule-layout">
          <div className="notif-schedule-main">
            <div className="notif-panel-title">
              <div>
                <span className="notif-section-kicker">KALENDER KEGIATAN</span>
                <h2>Agenda QA/QC</h2>
                <p>Tanggal dan kegiatan yang tercatat untuk penugasan Anda.</p>
              </div>
            </div>
            <NotificationCalendar
              agenda={agenda}
              onOpen={(target) => run(() => p.onOpen(target))}
            />
          </div>
          <section className="notif-side-panel">
            <span className="notif-section-kicker">PENGINGAT</span>
            <h2>Pengingat kegiatan</h2>
            <p className="notif-muted">
              Informasi tenggat dari jadwal yang telah dikonfirmasi.
            </p>
            {list.length ? (
              list.slice(0, 8).map((n) => (
                <article className="notif-mini-item" key={n.id}>
                  <span className="notif-tag">Pengingat</span>
                  <strong>{n.title}</strong>
                  <small>
                    {packages[n.packageId]?.project.packageName || n.packageId}
                    {reminderDueLabel(n) && ` · Tenggat: ${reminderDueLabel(n)}`}
                  </small>
                  <button onClick={() => openNotification(n)}>
                    Lihat pengingat <Icon name="arrow" />
                  </button>
                </article>
              ))
            ) : (
              <div className="notif-empty notif-empty-compact">
                <span className="notif-empty-icon">
                  <Icon name="calendar" />
                </span>
                <strong>Belum ada pengingat</strong>
                <p>Agenda akan tampil saat jadwal kegiatan telah tersedia.</p>
              </div>
            )}
          </section>
        </div>
      ) : (
        <div className="notif-layout notif-layout-inbox">
          <section className="notif-inbox">
            <div className="notif-panel-title">
              <div>
                <span className="notif-section-kicker">
                  {menu === "Tugas" ? "ANTREAN PEKERJAAN" : "KOTAK NOTIFIKASI"}
                </span>
                <h2>{menu === "Tugas" ? "Daftar pekerjaan" : "Kotak masuk"}</h2>

              </div>
              {menu === "Semua" && (
                <button
                  className="notif-outline-btn"
                  disabled={!unreadCount}
                  onClick={() =>
                    { run(() => { if(scopedInbox.records.length)markRead(scopedInbox.records.map(n=>n.id),p.principal,packages); if(scopedInbox.demo.length)readDemo(scopedInbox.demo.map(n=>n.id)); }); if (unreadNotes.length) void myNotes.markRead(unreadNotes); }
                  }
                >
                  <Icon name="check" /> Tandai semua dibaca
                </button>
              )}
            </div>

            <FilterPanel
              title="Filter notifikasi"
              activeCount={
                Number(!!query) +
                Number(!!pkg) +
                (menu === "Tugas" ? 0 : Number(unread) + Number(historical) + Number(!!from) + Number(!!to))
              }
              onReset={() => {
                setQuery("");
                setPkg("");
                setUnread(false);
                setHistorical(false);
                setFrom("");
                setTo("");
              }}
            >
              {" "}
              <div className="notif-toolbar">
                <label className="notif-search">
                  <Icon name="search" />
                  <input
                    aria-label="Cari notifikasi"
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Cari notifikasi atau paket..."
                  />
                </label>
                <select
                  className="notif-package-select"
                  aria-label="Pilih paket"
                  value={pkg}
                  onChange={(e) => setPkg(e.target.value)}
                >
                  <option value="">Semua paket</option>
                  {Object.values(packages)
                    .filter((s) =>
                      p.principal.packageIds.includes(s.project.id),
                    )
                    .map((s) => (
                      <option key={s.project.id} value={s.project.id}>
                        {s.project.packageName}
                      </option>
                    ))}
                </select>
                <button
                  className={`notif-filter-btn ${advanced ? "is-active" : ""}`}
                  style={menu === "Tugas" ? { display: "none" } : undefined}
                  aria-expanded={advanced}
                  onClick={() => setAdvanced((v) => !v)}
                >
                  <Icon name="filter" /> Filter {advanced ? "−" : "+"}
                </button>
              </div>
              {advanced && menu !== "Tugas" && (
                <div className="notif-advanced">
                  <label>
                    <input
                      type="checkbox"
                      checked={unread}
                      onChange={(e) => setUnread(e.target.checked)}
                    />{" "}
                    Belum dibaca
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={historical}
                      onChange={(e) => setHistorical(e.target.checked)}
                    />{" "}
                    Termasuk riwayat selesai
                  </label>
                  <div className="notif-date-range">
                    <label>
                      Mulai{" "}
                      <input
                        type="date"
                        value={from}
                        onChange={(e) => setFrom(e.target.value)}
                      />
                    </label>
                    <label>
                      Hingga{" "}
                      <input
                        type="date"
                        value={to}
                        onChange={(e) => setTo(e.target.value)}
                      />
                    </label>
                  </div>
                  <button
                    className="notif-clear"
                    onClick={() => {
                      setUnread(false);
                      setHistorical(false);
                      setFrom("");
                      setTo("");
                      setQuery("");
                      setPkg("");
                    }}
                  >
                    Reset filter
                  </button>
                </div>
              )}
              <div className="notif-results">
                <span>
                  {list.length + visibleNotes.length + visibleDemoInbox.length + visibleCorrections.length + visibleWorkflow.length + visibleOverdue.length} {menu === "Tugas" ? "pekerjaan" : "notifikasi"}
                </span>
                {menu === "Semua" && !member && !demoInbox.length && !visibleOverdue.length && !visibleNotes.length && (
                  <span className="notif-muted">
                    Belum ada notifikasi untuk akun ini
                  </span>
                )}
              </div>
              {!list.length && !visibleNotes.length && !visibleDemoInbox.length && !visibleCorrections.length && !visibleWorkflow.length && !visibleOverdue.length && (
                <div className="notif-empty">
                  <span className="notif-empty-icon">
                    <Icon name={menu === "Tugas" ? "check" : "inbox"} />
                  </span>
                  <strong>
                    {menu === "Tugas"
                      ? "Belum ada pekerjaan yang perlu ditindaklanjuti"
                      : "Belum ada notifikasi"}
                  </strong>
                  <p>
                    {menu === "Tugas"
                      ? "Pekerjaan yang membutuhkan tindakan akan ditampilkan di sini."
                      : "Informasi terbaru akan muncul di sini."}
                  </p>
                </div>
              )}
            </FilterPanel>
            <div className="notif-real-list">
              {myNotes.error && <p role="alert">{myNotes.error}</p>}
              {visibleNotes.map(n => <NotificationRow key={n.id} title={n.title}
                subtitle={n.packageName || n.packageId}
                meta={`${new Date(n.at).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta" })} · ${n.readAt ? "Sudah dibaca" : "Belum dibaca"}`}
                category="Informasi" tone="info" unread={!n.readAt}
                onRead={() => void myNotes.markRead([n])}
                onView={() => run(() => p.onOpen(n.target))}
                details={<details className="notif-details"><summary>Isi catatan</summary><p>{n.text}</p></details>}
              />)}
              {visibleOverdue.map(c=><NotificationRow key={c.id} title={c.title} subtitle={packages[c.packageId]?.project.packageName||c.packageId} meta={c.status} category="Tindakan Perbaikan" tone="action" onView={()=>openDemo(c.id)} />)}
              {visibleDemoInbox.map(n=><NotificationRow key={n.id} title={n.title} subtitle={`${packages[n.packageId]?.project.packageName||n.packageId} · ${overdue.cases.find(c=>c.id===n.caseId)?.title??"Tindakan perbaikan"}`} meta={`${new Date(n.at).toLocaleDateString('id-ID',{timeZone:'Asia/Jakarta'})} · ${n.resolved?'Selesai':n.read?'Sudah dibaca':'Belum dibaca'}`} category="Tindakan Perbaikan" tone={n.resolved?'success':'info'} unread={!n.read} onRead={()=>run(()=>readDemo([n.id]))} onView={()=>openDemo(n.caseId,n.id)}/>)}
              {visibleWorkflow.map((t) => (
                <NotificationRow key={t.id} title={t.title}
                  subtitle={packages[t.packageId]?.project.packageName || t.packageId}
                  meta={taskMeta(t)} category={t.category} tone="action"
                  onView={() => run(() => {
                    const fresh = readConfig().config;
                    const base = currentWorkflowTasks(packages, fresh, p.principal);
                    const current = [...base, ...obligationTasks(packages, fresh, p.principal, jakartaDay(), base)].find((x) => x.id === t.id);
                    if (!current) throw new Error("Pekerjaan tidak lagi tersedia untuk akun ini.");
                    p.onOpen(current.target);
                    const key = receipt(current);
                    if (key) markServerRead([key]);
                  })}
                  actionLabel={isProvider ? "Tindak" : "Periksa"}
                />
              ))}
              {visibleCorrections.map((t) => (
                <NotificationRow key={t.id} title={t.title}
                  subtitle={packages[t.packageId]?.project.packageName || t.packageId}
                  meta={taskMeta(t)} category="Tindakan Perbaikan" tone="action"
                  onView={() => run(() => {
                    const current = correctionTasks(packages, readConfig().config, p.principal).find((x) => x.id === t.id);
                    if (!current) throw new Error("Pekerjaan tidak lagi tersedia untuk akun ini.");
                    p.onOpen(current.target);
                    const key = receipt(current);
                    if (key) markServerRead([key]);
                  })}
                  actionLabel={isProvider ? "Tindak" : "Periksa"}
                />
              ))}
              {list.map((n) => (
                <NotificationRow
                  key={n.id}
                  title={n.title}
                  subtitle={
                    packages[n.packageId]?.project.packageName || n.packageId
                  }
                  meta={`${new Date(n.occurredAt).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta" })} · ${n.relevance === "resolved" ? "Selesai / berubah" : n.obligationId ? "Pengingat jadwal" : n.readAt ? "Sudah dibaca" : "Belum dibaca"}`}
                  category={
                    n.obligationId
                      ? "Pengingat"
                      : n.actionRequired
                        ? isProvider
                          ? "Perlu tindakan"
                          : "Menunggu pemeriksaan"
                        : "Informasi"
                  }
                  tone={toneFor(n)}
                  unread={menu !== "Tugas" && !n.readAt}
                  onRead={() =>
                    run(() => markRead([n.id], p.principal, packages))
                  }
                  onView={
                    n.relevance === "unavailable"
                      ? undefined
                      : () => openNotification(n)
                  }
                  details={
                    <details className="notif-details">
                      <summary>Dasar pemberitahuan</summary>
                      <p>{n.rule}</p>
                    </details>
                  }
                />
              ))}
            </div>
          </section>

        </div>
      )}
    </div>
  );
}
