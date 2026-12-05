import {workflowTrail,proposalSnapshot,trailDisplayFields} from "../admin/adminTrail";
import { FilterPanel } from "../design/b/FilterPanel";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowDownToLine,
  ClipboardList,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Users,
} from "lucide-react";
import { PageHeading, Section } from "../components/app/AppComponents";
import { balais, surveiTypes, demoStoreSeed } from "../lib/demoData";
import {
  MASTER_REGISTRY_KEY,
  parseRegistry,
  registryRows,
  activeMasterRows,
} from "../admin/masterRegistry";
import { ADMIN_READ_FIXTURE_KEY, parseAdminReadModel, type AdminReadModel } from "../admin/adminReadModel";
import { adminTrailRecords, adminUserRows, loadAdminSecurity, loadAdminTrail, loadAdminUsers, type ServerAdminUser, type ServerTrailRow } from "./serverAdmin";
import { validateAssignmentConsistency, proposalBalaiLookup, proposalBalaiAliasError } from "../admin/assignmentConsistency";
import { moduleAreas, moduleAccess } from "../admin/moduleAccess";
import type { PageProps } from "../types";
import {
  adminAccessRoles,
  filterTrail,
  trailCsv,
  type AdminAccessRole,
} from "../admin/accessPolicy";
import {
  ACCOUNT_DRAFT_KEY,
  createAccountDraft,
  finalizeAssignments,
  validateProposalReferences,
  parseAccountDrafts,
  roleAssignmentLabel,
  scopeForRole,
  scopeLabels,
  type AccountDraft,
  type ProposedAssignment,
} from "../admin/accountDrafts";

const subpages = [
  { id: "Pengguna", label: "Pengguna & Penugasan" },
  { id: "Hak akses", label: "Hak Akses" },
  { id: "Jejak aktivitas", label: "Jejak Aktivitas" },
  { id: "Keamanan akun", label: "Keamanan Akun" },
  { id: "Riwayat backup", label: "Riwayat Backup" },
] as const;
/** server: logged in. Users and the activity trail then come from the server (read-only); account proposals are not wired. */
export default function AuditPage(p: PageProps & { server?: boolean }) {
  const server = Boolean(p.server);
  const [serverUsers, setServerUsers] = useState<ServerAdminUser[] | null>(null);
  const [serverTrail, setServerTrail] = useState<ServerTrailRow[] | null>(null);
  const [serverError, setServerError] = useState("");
  const [serverSecurity, setServerSecurity] = useState<AdminReadModel | null>(null);
  useEffect(() => {
    if (!server) return;
    let live = true;
    const fail = (cause: unknown) => { if (live) setServerError(cause instanceof Error ? cause.message : "Data administrasi gagal dimuat."); };
    loadAdminUsers().then(rows => { if (live) setServerUsers(rows); }, fail);
    loadAdminTrail().then(rows => { if (live) setServerTrail(rows); }, fail);
    loadAdminSecurity().then(model => { if (live) setServerSecurity(model); }, fail);
    return () => { live = false; };
  }, [server]);
  const selected =
    subpages.find((tab) => tab.id === p.activeTab)?.id ?? "Pengguna";
  const [selectedRole, setSelectedRole] = useState<AdminAccessRole>("Admin");
  const [fixtureRead] = useState(()=>{try{return import.meta.env.DEV && import.meta.env.VITE_ADMIN_FIXTURE === "true" ? parseAdminReadModel(sessionStorage.getItem(ADMIN_READ_FIXTURE_KEY)) : null;}catch{return null;}});
  // Logged in: account security and backups from the server; the dev fixture only in demo mode.
  const adminRead = server ? serverSecurity : fixtureRead;
  const [backupQuery,setBackupQuery]=useState("");
  const [loginResult,setLoginResult]=useState("");
  const [securityQuery,setSecurityQuery]=useState("");
  const securityMatches=(id:string,username:string)=>[id,username].some(v=>v.toLowerCase().includes(securityQuery.trim().toLowerCase()));
  const securityRows=adminRead?.accounts.filter(a=>securityMatches(a.id,a.username))??[];
  const loginRows=adminRead?.logins.filter(l=>(!loginResult||String(l.berhasil)===loginResult)&&securityMatches(l.userId,adminRead?.accounts.find(a=>a.id===l.userId)?.username??l.userId))??[];
  const [userQuery, setUserQuery] = useState("");
  const [userRole, setUserRole] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [trailQuery, setTrailQuery] = useState("");
  const [trailResult, setTrailResult] = useState("");
  const [selectedLogId, setSelectedLogId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<AccountDraft[]>(() => {
    try {
      return parseAccountDrafts(sessionStorage.getItem(ACCOUNT_DRAFT_KEY));
    } catch {
      return [];
    }
  });
  const [showProposalForm, setShowProposalForm] = useState(false);
  const [proposalName, setProposalName] = useState("");
  const [proposalEmail, setProposalEmail] = useState("");
  const [proposalOrganization, setProposalOrganization] = useState("");
  const [proposalPersonnel, setProposalPersonnel] = useState("");
  const [proposalRole, setProposalRole] = useState<AdminAccessRole>(
    "Penyedia Jasa / Ketua Tim",
  );
  const [proposalScopeType, setProposalScopeType] =
    useState<ProposedAssignment["scopeType"]>("paket");
  const [proposalScopeRef, setProposalScopeRef] = useState("");
  const [proposalAssignments, setProposalAssignments] = useState<
    ProposedAssignment[]
  >([]);
  const [assignmentPending,setAssignmentPending] = useState(false);
  const [proposalError, setProposalError] = useState("");
  const [selectedDraftId, setSelectedDraftId] = useState<string | null>(null);
  // Berkas pilihan hanya berasal dari data master dan daftar paket aplikasi.
  const masterRefs = useMemo(() => {
    let entries: ReturnType<typeof parseRegistry> = [];
    try {
      entries = parseRegistry(localStorage.getItem(MASTER_REGISTRY_KEY));
    } catch {
      /* Data master belum tersedia. */
    }
    return registryRows(balais, surveiTypes, p.store.docs, entries);
  }, [p.store.docs]);
  const balaiRefs = masterRefs.filter(row => row.category === "Balai & wilayah");
  const personnelRefs = masterRefs.filter(row => row.category === "Personel");
  const balaiLookup = proposalBalaiLookup(masterRefs);
  const activeBalaiRefs = activeMasterRows(balaiRefs).filter(r=>balaiLookup.get(r.id)?.id===r.id);
  const activePersonnelRefs = activeMasterRows(personnelRefs);
  const packageRefs = useMemo(
    () =>
      Object.entries(p.packages).map(([id, state]) => ({
        id,
        name: state.project.packageName || id,
        contractor: state.project.contractor, balai: state.project.balai,
      })),
    [p.packages],
  );
  const orgName = proposalOrganization.trim().toLocaleLowerCase("id-ID");
  const matchesOrg = (value: string) => !orgName || !value.trim() || value.trim().toLocaleLowerCase("id-ID") === orgName;
  const scopeOptions =
    proposalScopeType === "balai"
      ? activeBalaiRefs.filter(x=>matchesOrg(x.name))
      : proposalScopeType === "paket"
        ? packageRefs.filter(x=>matchesOrg(proposalRole === "Penyedia Jasa / Ketua Tim" ? x.contractor : x.balai))
        : [];
  const assignmentDisplay = (a: ProposedAssignment) => {
    if (a.scopeType === "balai")
      return `${a.role} · Balai: ${balaiLookup.get(a.scopeRef)?.name ?? a.scopeRef}`;
    if (a.scopeType === "paket")
      return `${a.role} · Paket: ${packageRefs.find((x) => x.id === a.scopeRef)?.name ?? a.scopeRef}`;
    return roleAssignmentLabel(a);
  };
  const persistDrafts = (next: AccountDraft[]) => {
    try {
      sessionStorage.setItem(ACCOUNT_DRAFT_KEY, JSON.stringify(next));
    } catch {
      setProposalError("Penyimpanan usulan tidak tersedia pada sesi ini.");
      return false;
    }
    setDrafts(next);
    return true;
  };
  const appendAssignment = () => {
    const next = {
      role: proposalRole,
      scopeType: proposalScopeType,
      scopeRef: proposalScopeRef.trim(),
    };
    if (
      (next.scopeType === "paket" || next.scopeType === "balai") &&
      !next.scopeRef
    ) {
      setProposalError("Pilih Balai atau paket penugasan.");
      return;
    }
    if (
      (next.scopeType === "balai" || next.scopeType === "paket") &&
      !scopeOptions.some((x) => x.id === next.scopeRef)
    ) {
      setProposalError("Pilih penugasan dari daftar yang tersedia.");
      return;
    }
    if (
      proposalAssignments.some(
        (a) =>
          a.role === next.role &&
          a.scopeType === next.scopeType &&
          (next.scopeType === "balai" ? balaiLookup.get(a.scopeRef)?.id === balaiLookup.get(next.scopeRef)?.id : a.scopeRef.toLowerCase() === next.scopeRef.toLowerCase()),
      )
    ) {
      setProposalError("Penugasan yang sama sudah tercatat.");
      return;
    }
    setProposalAssignments([...proposalAssignments, next]);
    setAssignmentPending(false);
    setProposalScopeRef("");
    setProposalError("");
  };
  const saveProposal = () => {
    try {
      const input = {
          username: proposalName,
          email: proposalEmail,
          organization: proposalOrganization,
          assignments: finalizeAssignments(proposalAssignments, {role:proposalRole, scopeType:proposalScopeType, scopeRef:proposalScopeRef}, assignmentPending),
          personnelRef: proposalPersonnel || undefined,
        };
      const aliasError=proposalBalaiAliasError(input,balaiLookup);
      if(aliasError) throw new Error(aliasError);
      const referenceError = validateProposalReferences(input,{balai:[...balaiLookup].filter(([,x])=>x.status==="Aktif").map(([id])=>id),paket:packageRefs.map(x=>x.id),personnel:activePersonnelRefs.map(x=>x.id)});
      if(referenceError) throw new Error(referenceError);
      const consistencyError=validateAssignmentConsistency(input,{packages:packageRefs,balais:[...balaiLookup].map(([id,row])=>({id,name:row.name})),personnel:personnelRefs.map(x=>({id:x.id,organization:x.fields.penyedia}))});
      if(consistencyError) throw new Error(consistencyError);
      const candidate = createAccountDraft(input,
        drafts.filter(d=>d.id!==editingId),
        editingId ?? crypto.randomUUID(),
        drafts.find(d=>d.id===editingId)?.createdAt ?? new Date().toISOString(),
      );
      if (!persistDrafts(editingId ? drafts.map(d=>d.id===editingId?candidate:d) : [...drafts, candidate])) return;
      p.record(editingId ? "Ubah usulan akun" : "Tambah usulan akun", candidate.id + " · " + candidate.username, {oldValue:proposalSnapshot(drafts.find(d=>d.id===editingId)),newValue:proposalSnapshot(candidate)});
      setAssignmentPending(false);
      setEditingId(null);
      setProposalName("");
      setProposalEmail("");
      setProposalOrganization("");
      setProposalPersonnel("");
      setProposalAssignments([]);
      setProposalError("");
      setShowProposalForm(false);
      setSelectedDraftId(null);
      p.setNotice("Usulan tersimpan. Akun belum aktif.");
    } catch (error) {
      setProposalError(
        error instanceof Error ? error.message : "Usulan belum dapat disimpan.",
      );
    }
  };
  const accountRows = useMemo(() => adminUserRows(serverUsers ?? [], id => p.packages[id]?.project.packageName), [serverUsers, p.packages]);
  const visibleAccounts = accountRows.filter(a => (!userRole || a.roles.includes(userRole as AdminAccessRole)) && [a.username, ...a.assignments].some(v => v.toLowerCase().includes(userQuery.trim().toLowerCase())));
  const visibleDrafts = drafts.filter(d=>(!userRole || d.assignments.some(a=>a.role===userRole)) && [d.username,d.email,d.organization,...d.assignments.map(assignmentDisplay)].some(v=>v.toLowerCase().includes(userQuery.trim().toLowerCase())));
  const editDraft = (d:AccountDraft) => {setAssignmentPending(false);setProposalScopeRef("");setProposalRole(d.assignments[0].role);setProposalScopeType(d.assignments[0].scopeType);setEditingId(d.id);setProposalName(d.username);setProposalEmail(d.email);setProposalOrganization(d.organization);setProposalPersonnel(d.personnelRef ?? "");setProposalAssignments(d.assignments);setProposalError("");setSelectedDraftId(null);setShowProposalForm(true);};
  const selectedDraft = drafts.find((d) => d.id === selectedDraftId) ?? null;
  const exampleIds = useMemo(
    () => new Set(demoStoreSeed.logs.map((log) => log.id)),
    [],
  );
  const allTrailRows = useMemo(()=>server ? adminTrailRecords(serverTrail ?? []) : [...p.store.logs.filter(log=>!exampleIds.has(log.id)),...workflowTrail(p.packages)], [server,serverTrail,p.store.logs,p.packages,exampleIds]);
  const rows = useMemo(
    () =>
      filterTrail(
        allTrailRows.filter((log) => !trailResult || log.hasil === trailResult),
        trailQuery,
      ),
    [allTrailRows, trailQuery, trailResult],
  );
  const detail = rows.find((log) => log.id === selectedLogId) ?? null;
  const closeDetail = () => {
    setSelectedDraftId(null);
    setSelectedLogId(null);
  };
  useEffect(() => {
    if (!selectedDraftId && !selectedLogId) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeDetail();
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [selectedDraftId, selectedLogId]);
  const exportVisible = () => {
    const blob = new Blob([trailCsv(rows)], { type: "text/csv;charset=utf-8" });
    const uri = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = uri;
    link.download = `jejak-aktivitas-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(uri);
    p.setNotice("CSV jejak aktivitas berhasil diunduh.");
  };

  return (
    <div className="b-admin-workspace" data-testid="admin-access-workspace">
      <style>{`.b-admin-workspace .b-module-kicker{display:none}`}</style>
      <PageHeading
        label={subpages.find(tab => tab.id === selected)?.label ?? "Pengguna & Penugasan"}
        detail={selected === "Pengguna" ? "Kelola usulan identitas dan penugasan pengguna." : selected === "Hak akses" ? "Kewenangan baca, tulis dan setujui per modul." : selected === "Jejak aktivitas" ? "Telusuri rekaman aktivitas pengguna." : selected === "Keamanan akun" ? "Status keamanan dan riwayat login." : "Riwayat pencadangan data paket."}
      />

      {!server && adminRead && <p className="subtle">Data uji administrasi</p>}
      {serverError && <div className="notice" role="alert" data-testid="admin-server-error">{serverError}</div>}
      {selected === "Pengguna" && (
        <>
          <div
            className="kpi-grid"
            style={{
              gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))",
            }}
          >
            <div className="kpi">
              <div className="kpi-icon blue">
                <ShieldCheck size={18} />
              </div>
              <div>
                <div className="kpi-label">Peran sistem</div>
                <div className="kpi-value">{adminAccessRoles.length}</div>
                <div className="kpi-note">Peran tersedia</div>
              </div>
            </div>
            <div className="kpi">
              <div className="kpi-icon blue">
                <Users size={18} />
              </div>
              <div>
                <div className="kpi-label">Akun terhubung</div>
                <div className="kpi-value" data-testid="admin-account-count">{server && serverUsers ? serverUsers.length : "—"}</div>
                <div className="kpi-note">{server ? (serverUsers ? "Akun di server" : "Memuat…") : "Belum tersedia"}</div>
              </div>
            </div>
            <div className="kpi">
              <div className="kpi-icon blue">
                <Users size={18} />
              </div>
              <div>
                <div className="kpi-label">Usulan akun</div>
                <div className="kpi-value" data-testid="admin-proposal-count">
                  {drafts.length}
                </div>
                <div className="kpi-note">Akun belum aktif</div>
              </div>
            </div>
          </div>
          <Section
            title="Daftar pengguna"
            icon={Users}
            extra={
              <button
                className="btn primary"
                type="button"
                onClick={() => {
                  if (server) { p.setNotice("Usulan akun belum tersambung ke server."); return; }
                  setAssignmentPending(false);setProposalRole("Penyedia Jasa / Ketua Tim");setProposalScopeType("paket");setEditingId(null); setProposalName(""); setProposalEmail(""); setProposalOrganization(""); setProposalPersonnel(""); setProposalAssignments([]); setProposalScopeRef("");
                  setShowProposalForm((v) => !v);
                  setProposalError("");
                }}
                data-testid="admin-add-proposal"
              >
                <Plus size={13} />
                Tambah usulan akun
              </button>
            }
          >
            <div className="panel-body">
              <p className="subtle">
                {server ? "Akun dan penugasan peran sesuai server." : "Usulan akun belum aktif."}
              </p>
              {showProposalForm && (
                <div
                  data-testid="admin-account-proposal-form"
                  style={{
                    border: "1px solid #d6e0e9",
                    padding: 16,
                    borderRadius: 8,
                    margin: "14px 0",
                  }}
                >
                  <h3 style={{ marginBottom: 12 }}>{editingId ? "Ubah usulan akun" : "Tambah usulan akun"}</h3>
                  <div className="grid-two">
                    <div className="field">
                      <label htmlFor="proposed-username">Username *</label>
                      <input
                        id="proposed-username"
                        value={proposalName}
                        onChange={(e) => setProposalName(e.target.value)}
                        placeholder="Username pengguna"
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="proposed-email">Email *</label>
                      <input
                        id="proposed-email"
                        type="email"
                        value={proposalEmail}
                        onChange={(e) => setProposalEmail(e.target.value)}
                        placeholder="nama@instansi.go.id"
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="proposed-organization">
                        Instansi/organisasi *
                      </label>
                      <input
                        id="proposed-organization"
                        value={proposalOrganization}
                        onChange={(e) =>
                          setProposalOrganization(e.target.value)
                        }
                        placeholder="Nama sesuai Balai atau organisasi paket"
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="proposed-personnel">Personel terkait (opsional)</label>
                      <select id="proposed-personnel" value={proposalPersonnel} onChange={e=>setProposalPersonnel(e.target.value)}>
                        <option value="">Tidak ditautkan</option>
                        {activePersonnelRefs.map(row=><option key={row.id} value={row.id}>{row.name}{row.fields.penyedia ? ` · ${row.fields.penyedia}` : ""}</option>)}
                      </select>
                    </div>
                  </div>
                  <h3 style={{ margin: "14px 0 8px" }}>
                    Usulan penugasan peran
                  </h3>
                  <div className="grid-two">
                    <div className="field">
                      <label htmlFor="proposed-role">Peran</label>
                      <select
                        id="proposed-role"
                        value={proposalRole}
                        onChange={(e) => {
                          const role = e.target.value as AdminAccessRole;
                          setAssignmentPending(true);
                          setProposalRole(role);
                          setProposalScopeType(scopeForRole[role][0]);
                          setProposalScopeRef("");
                        }}
                      >
                        {adminAccessRoles.map((role) => (
                          <option key={role} value={role}>
                            {role}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="proposed-scope">Cakupan penugasan</label>
                      <select
                        id="proposed-scope"
                        value={proposalScopeType}
                        onChange={(e) => {
                          setAssignmentPending(true);
                          setProposalScopeType(
                            e.target.value as ProposedAssignment["scopeType"],
                          );
                          setProposalScopeRef("");
                        }}
                      >
                        {scopeForRole[proposalRole].map((t) => (
                          <option key={t} value={t}>
                            {scopeLabels[t]}
                          </option>
                        ))}
                      </select>
                    </div>
                    {(proposalScopeType === "paket" ||
                      proposalScopeType === "balai") && (
                      <div className="field">
                        <label htmlFor="proposed-scope-ref">
                          {proposalScopeType === "balai"
                            ? "Balai penugasan *"
                            : "Paket penugasan *"}
                        </label>
                        <select
                          id="proposed-scope-ref"
                          value={proposalScopeRef}
                          onChange={(e) => {setAssignmentPending(true);setProposalScopeRef(e.target.value);}}
                          disabled={scopeOptions.length === 0}
                        >
                          <option value="">
                            {scopeOptions.length
                              ? "Pilih dari daftar"
                              : "Belum ada referensi tersedia"}
                          </option>
                          {scopeOptions.map((option) => (
                            <option key={option.id} value={option.id}>
                              {option.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                  <div className="toolbar">
                    <button
                      type="button"
                      className="btn"
                      onClick={appendAssignment}
                      data-testid="admin-add-assignment"
                    >
                      <Plus size={13} />
                      Tambahkan penugasan
                    </button>
                  </div>
                  {proposalAssignments.length > 0 && (
                    <div className="table-wrap" style={{ marginTop: 12 }}>
                      <table data-testid="admin-proposal-assignments">
                        <thead>
                          <tr>
                            <th>Penugasan yang disiapkan</th>
                            <th>Aksi</th>
                          </tr>
                        </thead>
                        <tbody>
                          {proposalAssignments.map((a, i) => (
                            <tr key={`${a.role}-${a.scopeType}-${a.scopeRef}`}>
                              <td>{assignmentDisplay(a)}</td>
                              <td>
                                <button
                                  type="button"
                                  className="btn sm"
                                  onClick={() =>
                                    setProposalAssignments((v) =>
                                      v.filter((_, j) => j !== i),
                                    )
                                  }
                                >
                                  Hapus
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {proposalError && (
                    <div
                      className="notice"
                      role="alert"
                      style={{ marginTop: 10 }}
                    >
                      {proposalError}
                    </div>
                  )}
                  <div
                    className="toolbar"
                    style={{ justifyContent: "flex-end", marginTop: 12 }}
                  >
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        setShowProposalForm(false);
                        setProposalError("");
                      }}
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      className="btn primary"
                      data-testid="admin-save-proposal"
                      onClick={saveProposal}
                    >
                      Simpan usulan
                    </button>
                  </div>
                </div>
              )}
              <div className="grid-two" style={{marginBottom:12}}>
                <div className="field"><label htmlFor="admin-user-query">Cari pengguna</label><input id="admin-user-query" value={userQuery} onChange={e=>setUserQuery(e.target.value)} placeholder="Nama, email, instansi atau paket" /></div>
                <div className="field"><label htmlFor="admin-user-role">Peran pengguna</label><select id="admin-user-role" value={userRole} onChange={e=>setUserRole(e.target.value)}><option value="">Semua peran</option>{adminAccessRoles.map(r=><option key={r}>{r}</option>)}</select></div>
              </div>
              {server ? (
                visibleAccounts.length === 0 ? (
                  <div className="empty" data-testid="admin-users-empty">
                    <Users size={22} />
                    <strong>{!serverUsers ? "Memuat akun…" : accountRows.length ? "Tidak ada akun yang cocok" : "Belum ada akun"}</strong>
                  </div>
                ) : (
                  <div className="table-wrap">
                    <table data-testid="admin-accounts-table">
                      <thead><tr><th>Username</th><th>Peran</th><th>Penugasan</th><th>Status</th></tr></thead>
                      <tbody>
                        {visibleAccounts.map(a => (
                          <tr key={a.id}>
                            <td><strong>{a.username}</strong></td>
                            <td>{a.roles.join(", ") || "—"}</td>
                            <td>{a.assignments.join("; ") || "Belum ada penugasan"}</td>
                            <td>{a.status}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              ) : visibleDrafts.length === 0 ? (
                <div className="empty" data-testid="admin-users-empty">
                  <Users size={22} />
                  <strong>{drafts.length ? "Tidak ada usulan yang cocok" : "Belum ada usulan akun"}</strong>
                </div>
              ) : (
                <div className="table-wrap">
                  <table data-testid="admin-proposals-table">
                    <thead>
                      <tr>
                        <th>Username</th>
                        <th>Organisasi</th>
                        <th>Penugasan</th>
                        <th>Status</th>
                        <th>Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleDrafts.map((d) => (
                        <tr key={d.id}>
                          <td>
                            <strong>{d.username}</strong>
                            <div className="subtle">{d.email}</div>
                          </td>
                          <td>{d.organization}</td>
                          <td>{d.assignments.map(assignmentDisplay).join("; ")}</td>
                          <td>Belum aktif</td>
                          <td>
                            <div className="toolbar">
                              <button
                                className="btn sm"
                                type="button"
                                onClick={() => setSelectedDraftId(d.id)}
                              >
                                Detail
                              </button>
                              <button className="btn sm" type="button" onClick={()=>editDraft(d)}>Ubah</button>
                              <button
                                className="btn sm"
                                type="button"
                                onClick={() => {
                                  if (!persistDrafts(drafts.filter((x) => x.id !== d.id))) return;
                                  p.record("Hapus usulan akun", d.id + " · " + d.username, {oldValue:proposalSnapshot(d)});
                                  if (selectedDraftId === d.id)
                                    setSelectedDraftId(null);
                                }}
                                aria-label={`Hapus usulan ${d.username}`}
                              >
                                <Trash2 size={12} />
                                Hapus
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </Section>
        </>
      )}

      {selected === "Hak akses" && (
        <>
          <Section title="Kewenangan berdasarkan peran" icon={ShieldCheck}>
            <div className="panel-body">
              <div className="field" style={{ maxWidth: 400 }}>
                <label htmlFor="admin-role-policy">Pilih peran</label>
                <select
                  id="admin-role-policy"
                  aria-label="Pilih peran untuk hak akses"
                  value={selectedRole}
                  onChange={(e) =>
                    setSelectedRole(e.target.value as AdminAccessRole)
                  }
                >
                  {adminAccessRoles.map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                </select>
              </div>
              <p className="subtle">Hak berlaku sesuai penugasan, jenis pekerjaan dan tahap. Setujui dokumen berarti keputusan pemeriksaan lokal, bukan pengesahan resmi.</p>
              <div className="table-wrap">
                <table data-testid="admin-permission-table">
                  <thead>
                    <tr>
                      <th>Modul</th>
                      <th>Baca</th>
                      <th>Tulis</th>
                      <th>Setujui</th>
                      <th>Cakupan dan ketentuan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {moduleAreas.map(([id, label]) => {
                      const access = moduleAccess(selectedRole, id);
                      return <tr key={id}>
                        <td><strong>{label}</strong></td>
                        <td>{access.baca ? "Ya" : "—"}</td>
                        <td>{access.tulis ? "Ya" : "—"}</td>
                        <td>{access.setujui ? "Ya" : "—"}</td>
                        <td>{access.scope}</td>
                      </tr>;
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </Section>
        </>
      )}

      {selected === "Jejak aktivitas" && (
        <>
          <Section
            title="Jejak Aktivitas"
            icon={ClipboardList}
            extra={
              <button
                className="btn"
                type="button"
                onClick={exportVisible}
                data-testid="admin-export-trail"
              >
                <ArrowDownToLine size={13} />
                Ekspor CSV
              </button>
            }
          >
            <div className="panel-body">
              <FilterPanel
                title="Filter aktivitas"
                activeCount={Number(Boolean(trailQuery.trim())) + Number(Boolean(trailResult))}
                onReset={() => { setTrailQuery(""); setTrailResult(""); }}
              >
                <div className="grid-two">
                <div className="field">
                  <label htmlFor="admin-trail-search">Cari aktivitas</label>
                  <div
                    style={{ display: "flex", alignItems: "center", gap: 8 }}
                  >
                    <Search size={14} />
                    <input
                      id="admin-trail-search"
                      value={trailQuery}
                      onChange={(e) => setTrailQuery(e.target.value)}
                      placeholder="Pengguna, tindakan, objek, atau hasil"
                    />
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="admin-trail-result">Hasil aktivitas</label>
                  <select id="admin-trail-result" value={trailResult} onChange={e => setTrailResult(e.target.value)}>
                    <option value="">Semua hasil</option>
                    {[...new Set(allTrailRows.map(log => log.hasil))].sort().map(value => <option key={value}>{value}</option>)}
                  </select>
                </div>
                </div>
              </FilterPanel>
            </div>
            <div className="table-wrap">
              <table data-testid="admin-trail-table">
                <thead>
                  <tr>
                    <th>Waktu</th>
                    <th>Pengguna</th>
                    <th>Aktivitas</th>
                    <th>Objek</th>
                    <th>Hasil</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((log) => (
                    <tr key={log.id}>
                      <td>{log.waktu}</td>
                      <td>{log.pengguna}</td>
                      <td>{log.aktivitas}</td>
                      <td>{log.objek}</td>
                      <td>{log.hasil}</td>
                      <td>
                        <button
                          className="btn sm"
                          type="button"
                          onClick={() => setSelectedLogId(log.id)}
                        >
                          Detail
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {rows.length === 0 && (
                <div className="empty">{server && !serverTrail ? "Memuat aktivitas…" : "Tidak ada aktivitas yang cocok."}</div>
              )}
            </div>
          </Section>
        </>
      )}
      {selected === "Keamanan akun" && <>
      <Section title="Status keamanan pengguna" icon={ShieldCheck}>
        <div className="panel-body"><div className="field"><label htmlFor="admin-security-query">Cari pengguna</label><input id="admin-security-query" value={securityQuery} onChange={e=>setSecurityQuery(e.target.value)} placeholder="Username atau identitas pengguna"/></div></div>
        <div className="table-wrap"><table><thead><tr><th>Pengguna</th><th>MFA</th><th>Gagal login</th><th>Penguncian</th></tr></thead><tbody>{securityRows.map(a=><tr key={a.id}><td>{a.username}</td><td>{a.mfaActive?"Aktif":"Tidak aktif"}</td><td>{a.failedLogins ?? "Tidak tercatat"}</td><td>{a.locked?"Terkunci":"Tidak terkunci"}</td></tr>)}{!securityRows.length&&<tr><td colSpan={4} className="empty">{adminRead?"Tidak ada akun yang cocok":"Status keamanan akun belum tersedia."}</td></tr>}</tbody></table></div>
      </Section>
      <Section title="Riwayat login" icon={ShieldCheck}>
        <div className="panel-body"><div className="field" style={{maxWidth:260}}><label htmlFor="admin-login-result">Hasil login</label><select id="admin-login-result" value={loginResult} onChange={e=>setLoginResult(e.target.value)}><option value="">Semua hasil</option><option value="true">Berhasil</option><option value="false">Gagal</option></select></div></div>
        <div className="table-wrap"><table><thead><tr><th>Pengguna</th><th>Waktu</th><th>Hasil login</th><th>Alamat IP</th></tr></thead><tbody>{loginRows.map(l=><tr key={l.id}><td>{adminRead?.accounts.find(a=>a.id===l.userId)?.username??l.userId}</td><td>{new Date(l.waktu).toLocaleString("id-ID",{timeZone:"Asia/Jakarta"})} WIB</td><td>{l.berhasil?"Berhasil":"Gagal"}</td><td>{l.ipAddress}</td></tr>)}{!adminRead&&<tr><td colSpan={4}><div className="empty" data-testid="admin-login-unavailable">Riwayat login belum tersedia.</div></td></tr>}{adminRead&&!loginRows.length&&<tr><td colSpan={4} className="empty">Tidak ada riwayat yang cocok.</td></tr>}</tbody></table></div>
      </Section></>}
      {selected === "Riwayat backup" && <Section title="Pencadangan data paket" icon={ClipboardList}>
        <div className="panel-body"><div className="field"><label htmlFor="admin-backup-query">Cari pencadangan</label><input id="admin-backup-query" value={backupQuery} onChange={e=>setBackupQuery(e.target.value)} placeholder="Paket, media atau lokasi" /></div></div>
        <div className="table-wrap"><table><thead><tr><th>Paket</th><th>Media</th><th>Lokasi</th><th>Waktu</th><th>Hasil</th></tr></thead><tbody>{adminRead?.backups.filter(b=>[b.packageId,packageRefs.find(p=>p.id===b.packageId)?.name??"",b.media,b.lokasi].some(x=>x.toLowerCase().includes(backupQuery.trim().toLowerCase()))).map(b=><tr key={b.id}><td>{packageRefs.find(p=>p.id===b.packageId)?.name??b.packageId}</td><td>{b.media}</td><td>{b.lokasi}</td><td>{new Date(b.waktu).toLocaleString("id-ID",{timeZone:"Asia/Jakarta"})} WIB</td><td>{b.berhasil?"Berhasil":"Gagal"}</td></tr>)}{!adminRead&&<tr><td colSpan={5}><div className="empty" data-testid="admin-backup-unavailable">Riwayat pencadangan belum tersedia.</div></td></tr>}{adminRead&&!adminRead.backups.some(b=>[b.packageId,packageRefs.find(p=>p.id===b.packageId)?.name??"",b.media,b.lokasi].some(x=>x.toLowerCase().includes(backupQuery.trim().toLowerCase())))&&<tr><td colSpan={5} className="empty">Tidak ada pencadangan yang cocok.</td></tr>}</tbody></table></div>
      </Section>}
      {selectedDraft && (
        <div
          className="overlay"
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeDetail();
          }}
        >
          <div
            className="dialog"
            role="dialog"
            aria-modal="true"
            aria-label={`Detail usulan ${selectedDraft.username}`}
            data-testid="admin-proposal-detail"
            style={{
              width: "min(560px,calc(100vw - 28px))",
              maxHeight: "85vh",
              overflowY: "auto",
            }}
          >
            <div className="panel-head">
              <h3>Detail Usulan Akun</h3>
              <button
                className="btn sm"
                type="button"
                onClick={closeDetail}
                aria-label="Tutup Detail Usulan"
              >
                ✕
              </button>
            </div>
            <div className="panel-body">
              <h3 style={{ margin: "0 0 4px" }}>{selectedDraft.username}</h3>
              <p className="subtle" style={{ margin: "0 0 14px" }}>
                Akun belum aktif
              </p>
              <h4>Identitas pengguna</h4>
              <div className="quality-check">
                <span>Email</span>
                <strong>{selectedDraft.email}</strong>
              </div>
              <div className="quality-check">
                <span>Instansi/organisasi</span>
                <strong>{selectedDraft.organization}</strong>
              </div>
              <div className="quality-check">
                <span>Personel terkait</span>
                <strong>{selectedDraft.personnelRef ? personnelRefs.find(row=>row.id===selectedDraft.personnelRef)?.name ?? "Referensi tidak tersedia" : "Tidak ditautkan"}</strong>
              </div>
              <div className="quality-check">
                <span>Dibuat pada</span>
                <strong>
                  {new Date(selectedDraft.createdAt).toLocaleString("id-ID")}
                </strong>
              </div>
              <h4 style={{ margin: "15px 0 6px" }}>Penugasan yang diusulkan</h4>
              {selectedDraft.assignments.map((a, i) => (
                <div className="quality-check" key={i}>
                  <span>Penugasan {i + 1}</span>
                  <strong>{assignmentDisplay(a)}</strong>
                </div>
              ))}
              <div
                className="toolbar"
                style={{ justifyContent: "flex-end", marginTop: 14 }}
              >
                <button type="button" className="btn" onClick={closeDetail}>
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {detail && (
        <div
          className="overlay"
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeDetail();
          }}
        >
          <div
            className="dialog"
            role="dialog"
            aria-modal="true"
            aria-label={`Detail aktivitas ${detail.id}`}
            data-testid="admin-trail-detail"
            style={{
              width: "min(560px,calc(100vw - 28px))",
              maxHeight: "85vh",
              overflowY: "auto",
            }}
          >
            <div className="panel-head">
              <h3>Detail Aktivitas</h3>
              <button
                className="btn sm"
                type="button"
                onClick={closeDetail}
                aria-label="Tutup Detail Aktivitas"
              >
                ✕
              </button>
            </div>
            <div className="panel-body">
              <h3 style={{ margin: "0 0 4px" }}>{detail.aktivitas}</h3>
              <p className="subtle" style={{ margin: "0 0 14px" }}>
                Rekaman aktivitas aplikasi
              </p>
              <h4>Informasi tindakan</h4>
              {(
                [
                  ["Pengguna", detail.pengguna],
                  ["Waktu", detail.waktu],
                  ["Objek terkait", detail.objek],
                  ["Hasil", detail.hasil],
                ] as const
              ).map(([label, value]) => (
                <div key={label} className="quality-check">
                  <span>{label}</span>
                  <strong>{value}</strong>
                </div>
              ))}
              <h4 style={{ margin: "15px 0 6px" }}>Perubahan data</h4>
              <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,210px),1fr))",gap:12}}>
                {([ ["Sebelum",detail.oldValue], ["Sesudah",detail.newValue] ] as const).map(([label,raw])=>(
                  <section key={label} aria-label={label} data-testid={label === "Sebelum" ? "trail-before" : "trail-after"} style={{border:"1px solid var(--border, #d5e3eb)",borderRadius:8,padding:12,minWidth:0}}>
                    <h4 style={{margin:"0 0 10px"}}>{label}</h4>
                    {trailDisplayFields(raw,(key,value,parent)=>{
                      if(key==="scopeType") return scopeLabels[value as ProposedAssignment["scopeType"]] ?? value;
                      if(key==="scopeRef") return (parent.scopeType==="paket"?packageRefs.find(x=>x.id===value)?.name:parent.scopeType==="balai"?balaiLookup.get(value)?.name:undefined) ?? value;
                      if(key==="personnelRef") return personnelRefs.find(x=>x.id===value)?.name ?? value;
                      return value;
                    }).map((field,i)=>(<div key={i} style={{marginBottom:8,overflowWrap:"anywhere"}}>{field.label&&<div className="subtle">{field.label}</div>}<strong>{field.value}</strong></div>))}
                  </section>
                ))}
              </div>
              <h4 style={{ margin: "15px 0 6px" }}>Identitas rekaman</h4>
              <div className="quality-check"><span>Alamat IP</span><strong>Tidak tersedia</strong></div>
              <div className="quality-check">
                <span>ID aktivitas</span>
                <strong>{detail.id}</strong>
              </div>
              <div
                className="toolbar"
                style={{ justifyContent: "flex-end", marginTop: 14 }}
              >
                <button type="button" className="btn" onClick={closeDetail}>
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
