import { InfrastructureMaster, infrastructureTabs, type InfrastructureTab } from "./InfrastructureMaster";
import { ManualMasterPanel } from "./ManualMasterPanel";
import { FilterPanel } from "../design/b/FilterPanel";
import { useDialogFocus } from "../design/b/useDialogFocus";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  ArrowDownToLine,
  Building2,
  Database,
  Eye,
  FileCheck2,
  Plus,
  Search,
  Users,
  Wrench,
  X,
} from "lucide-react";
import { KPI, PageHeading, Section } from "../components/app/AppComponents";
import { balais, surveiTypes } from "../lib/demoData";
import { localPersistence } from "../workflow/repository/localPersistence";
import type { PageProps } from "../types";
import {
  masterReferenceCounts,
  masterReferenceLookup,
  type MasterCategory,
} from "../admin/masterReference";
import {
  MASTER_REGISTRY_KEY,
  fieldSpecs,
  changeLocalMasterStatus,
  masterFieldLockedOnEdit,
  updateLocalMasterEntry,
  filterRegistry,
  masterRegistryCsv,
  parseRegistry,
  registryRows,
  validateMasterEntry,
  masterChangeSnapshot,
  masterSourceParameterRows,
  type MasterEntry,
  type MasterRow,
} from "../admin/masterRegistry";

import { masterDisplaySections } from "../admin/masterPresentation";
import { loadServerMaster, serverMasterRows } from "./serverMaster";

const labels: Record<MasterCategory, string> = {
  "Balai & wilayah": "Balai & Wilayah",
  "Jenis survei": "Jenis Survei",
  "Alat survei": "Alat Survei",
  Personel: "Personel",
  "Parameter mutu": "Parameter Uji",
};
type Area = "balai" | "survei" | "sumber";
const areaFor = (tab: string): Area =>
  tab === "Alat & personel" || tab === "Alat survei" || tab === "Personel"
    ? "sumber"
    : tab === "Jenis survei" || tab === "Parameter mutu"
      ? "survei"
      : "balai";
const actionFor = (category: MasterCategory) =>
  category === "Balai & wilayah"
    ? "Tambah Balai"
    : category === "Alat survei"
      ? "Tambah Alat Survei"
      : category === "Personel"
        ? "Tambah Personel"
        : category === "Jenis survei"
          ? "Tambah Jenis Survei"
          : "Tambah Parameter Uji";

/** server: logged in. References then come from the server (read-only); adding or changing them is not wired. */
export default function MasterPage(p: PageProps & { server?: boolean }) {
  const server = Boolean(p.server);
  const [serverRows, setServerRows] = useState<MasterRow[] | null>(null);
  const [serverError, setServerError] = useState("");
  const [reloadMaster, setReloadMaster] = useState(0);
  const [manualEdit, setManualEdit] = useState<{ id: string; request: number } | null>(null);
  const canManageLocal = !server && p.workflow.role === "Admin";
  useEffect(() => {
    if (!server) return;
    setServerRows(null);
    setServerError("");
    let live = true;
    loadServerMaster().then(
      data => { if (live) { try { setServerRows(serverMasterRows(data)); } catch { setServerError("Respons Data Master tidak dapat dibaca."); } } },
      cause => { if (live) setServerError(cause instanceof Error ? cause.message : "Data Master gagal dimuat."); },
    );
    return () => { live = false; };
  }, [server, reloadMaster]);
  const area = areaFor(p.activeTab);
  const [sub, setSub] = useState<MasterCategory>("Jenis survei");
  const [query, setQuery] = useState("");
  const [province, setProvince] = useState("");
  const [masterStatus, setMasterStatus] = useState("");
  const [sourceFilter, setSourceFilter] = useState("");
  const [infraTab,setInfraTab]=useState<InfrastructureTab>("balai");
  const [selected, setSelected] = useState<MasterRow | null>(null);
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<string[]>([]);
  const [entries, setEntries] = useState<MasterEntry[]>(() =>
    parseRegistry(localPersistence.getItem(MASTER_REGISTRY_KEY)),
  );
  const [notice, setLocalNotice] = useState("");
  useEffect(() => {
    setQuery("");
    setManualEdit(null);
    setInfraTab("balai");
    setProvince("");
    setMasterStatus("");
    setSourceFilter("");
    setSelected(null);
    setCreating(false);
    setEditingId(null);
    setErrors([]);
    setSub(
      p.activeTab === "Personel"
        ? "Personel"
        : p.activeTab === "Parameter mutu"
          ? "Parameter mutu"
          : p.activeTab === "Alat survei"
            ? "Alat survei"
            : areaFor(p.activeTab) === "sumber"
              ? "Alat survei"
              : "Jenis survei",
    );
  }, [p.activeTab]);
  useDialogFocus(creating || Boolean(selected), "[role=dialog]", () => close());
  const category: MasterCategory =
    area === "balai"
      ? "Balai & wilayah"
      : area === "survei"
        ? sub === "Parameter mutu"
          ? "Parameter mutu"
          : "Jenis survei"
        : sub === "Personel"
          ? "Personel"
          : "Alat survei";
  const storedRecords = useMemo(
    () => server ? serverRows ?? [] : registryRows(balais, surveiTypes, p.store.docs, entries),
    [server, serverRows, p.store.docs, entries],
  );
  const records = useMemo(
    () => [...storedRecords, ...masterSourceParameterRows(storedRecords)],
    [storedRecords],
  );
  const totals = useMemo(() => masterReferenceCounts(records), [records]);
  const rowStatus = (row: MasterRow) => server && (row.category === "Alat survei" || row.category === "Personel")
    ? row.fields.statusMaster || "Belum tersedia" : row.status;
  const originLabel = (origin: string) =>
    origin === "Referensi bawaan"
      ? "Bawaan sistem"
      : origin === "Referensi lokal"
        ? "Ditambahkan"
        : origin === "Referensi server"
        ? "Data server"
        : origin === "Referensi lama"
          ? "Data sebelumnya"
          : origin;
  const rowOrigin = (row: MasterRow) => server && row.fields.asalData === "Input manual" ? "Manual" : server && row.category === "Jenis survei" ? "Data server" : originLabel(row.recordState);
  const hasFilters = Boolean(query.trim() || province && category === "Balai & wilayah" || masterStatus || sourceFilter);
  const clearFilters = () => { setQuery(""); setProvince(""); setMasterStatus(""); setSourceFilter(""); };
  const shown = filterRegistry(records, category, query).filter(row =>
    (category !== "Balai & wilayah" || !province || row.fields.provinsi === province) &&
    (!masterStatus || rowStatus(row) === masterStatus) &&
    (!sourceFilter || rowOrigin(row) === sourceFilter));
  const inCategory = useMemo(
    () => filterRegistry(records, category, ""),
    [records, category],
  );
  const surveyChoices = useMemo(
    () => records.filter((r) => r.category === "Jenis survei"),
    [records],
  );
  const surveyNames = useMemo(
    () => new Map([...masterReferenceLookup(records,'Jenis survei')].map(([id,row])=>[id,row.name])),
    [records],
  );
  const changeCategory = (next: MasterCategory) => {
    setSub(next);
    setMasterStatus("");
    setSourceFilter("");
    setQuery("");
    setManualEdit(null);
    setSelected(null);
    setCreating(false);
    setEditingId(null);
    setErrors([]);
    setLocalNotice("");
  };
  const add = () => {
    if (server) { setLocalNotice("Tambah referensi belum tersambung ke server."); return; }
    setEditingId(null);
    setForm({});
    setErrors([]);
    setCreating(true);
    setSelected(null);
    setLocalNotice("");
  };
  const edit = () => {
    if (!selected || selected.recordState !== "Referensi lokal") return;
    setForm({...selected.fields, name:selected.name});
    setEditingId(selected.id);
    setSelected(null);
    setErrors([]);
    setCreating(true);
  };
  const close = () => {
    setCreating(false);
    setEditingId(null);
    setSelected(null);
    setErrors([]);
  };
  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (server) { setErrors(["Perubahan Data Master belum tersambung ke server."]); return; }
    if(p.workflow.role!=="Admin"){setErrors(["Perubahan Data Master hanya untuk Admin."]);return;}
    const clean = Object.fromEntries(
      Object.entries(form).map(([key, value]) => [key, value.trim()]),
    );
    if (editingId) {
      try {
        const updated = updateLocalMasterEntry(entries, editingId, clean, storedRecords);
        localPersistence.setItem(MASTER_REGISTRY_KEY, JSON.stringify(updated));
        setEntries(updated);
        p.record("Ubah referensi master",`${editingId} · ${clean.name}`,{oldValue:masterChangeSnapshot(entries.find(r=>r.id===editingId)),newValue:masterChangeSnapshot(updated.find(r=>r.id===editingId))});
        close();
        setLocalNotice(`${labels[category]} berhasil diperbarui.`);
      } catch (error) { setErrors([error instanceof Error ? error.message : "Referensi tidak dapat disimpan."]); }
      return;
    }
    const failures = validateMasterEntry(category, clean, storedRecords);
    if (failures.length) {
      setErrors(failures);
      return;
    }
    const newEntry: MasterEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      category,
      name: clean.name,
      fields: Object.fromEntries(
        Object.entries(clean).filter(([key]) => key !== "name"),
      ),
      createdAt: new Date().toISOString(),
    };
    const updated = [...entries, newEntry];
    try {
      localPersistence.setItem(MASTER_REGISTRY_KEY, JSON.stringify(updated));
    } catch {
      setErrors(["Referensi tidak dapat disimpan. Coba lagi."]);
      return;
    }
    setEntries(updated);
    p.record("Tambah referensi master",`${newEntry.id} · ${newEntry.name}`,{newValue:masterChangeSnapshot(newEntry)});
    setCreating(false);
    setEditingId(null);
    setErrors([]);
    setQuery("");
    setLocalNotice(`${labels[category]} berhasil disimpan.`);
  };
  const changeStatus = () => {
    if (!canManageLocal||!selected || selected.recordState !== "Referensi lokal") return;
    const status = selected.status === "Aktif" ? "Nonaktif" : "Aktif";
    try {
      const updated = changeLocalMasterStatus(entries, selected.id, status);
      localPersistence.setItem(MASTER_REGISTRY_KEY, JSON.stringify(updated));
      setEntries(updated);
      p.record(status==="Aktif"?"Aktifkan referensi master":"Nonaktifkan referensi master",`${selected.id} · ${selected.name}`,{oldValue:masterChangeSnapshot(entries.find(r=>r.id===selected.id)),newValue:masterChangeSnapshot(updated.find(r=>r.id===selected.id))});
      setSelected(null);
      setLocalNotice(`Referensi ${status === "Aktif" ? "diaktifkan" : "dinonaktifkan"}.`);
    } catch { setLocalNotice("Status referensi tidak dapat disimpan."); setSelected(null); }
  };
  const exportCsv = () => {
    const blob = new Blob(["\uFEFF" + masterRegistryCsv(shown, surveyNames, server)], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    try {
      const a = document.createElement("a");
      a.href = url;
      a.download = `jala-mutu-master-${category.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } finally {
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  };
  const areaTitle =
    area === "balai"
      ? (server ? "Referensi Infrastruktur" : "Balai & Wilayah")
      : area === "survei"
        ? "Referensi Survei"
        : "Alat & Personel";
  const currentEntry = selected
    ? entries.find((item) => item.id === selected.id)
    : undefined;
  const detailGroups = selected
    ? masterDisplaySections(selected, surveyNames)
    : [];
  const emptyTitle = server && !serverRows ? (serverError || "Memuat Data Master dari server…") : `Belum ada ${labels[category].toLowerCase()} yang tercatat.`;
  return (
    <div className="b-master-workspace">
      <PageHeading
        label={areaTitle}
        detail={
          area === "balai"
            ? "Wilayah dan objek survei"
            : area === "survei"
              ? "Jenis survei dan parameter uji"
              : "Daftar alat dan personel survei"
        }
        action={
          <div className="toolbar">
            {inCategory.length > 0 && !(server && area === "balai" && infraTab !== "balai") && (
              <button
                className="btn"
                type="button"
                onClick={exportCsv}
                data-testid="button-export-master"
              >
                <ArrowDownToLine size={13} />
                Ekspor CSV
              </button>
            )}
            {canManageLocal && inCategory.length > 0 && (
              <button
                className="btn primary"
                type="button"
                onClick={add}
                data-testid="button-add-reference"
              >
                <Plus size={13} />
                {actionFor(category)}
              </button>
            )}
          </div>
        }
      />
      {!server && <div
        className="kpi-grid"
        style={{ gridTemplateColumns: "repeat(4,minmax(0,1fr))" }}
      >
        <KPI
          icon={Building2}
          label="Balai tercatat"
          value={server && !serverRows ? "—" : String(totals.balai)}
          note=""
          testId="kpi-master-balai"
        />
        <KPI
          icon={FileCheck2}
          label="Jenis survei"
          value={server && !serverRows ? "—" : String(totals.survey)}
          note=""
          tone="green"
          testId="kpi-master-types"
        />
        <KPI
          icon={Wrench}
          label="Alat terdaftar"
          value={server && !serverRows ? "—" : String(totals.tools)}
          note=""
          tone="blue"
          testId="kpi-master-tools"
        />
        <KPI
          icon={Users}
          label="Personel terdaftar"
          value={server && !serverRows ? "—" : String(totals.people)}
          note=""
          tone="green"
          testId="kpi-master-staff"
        />
      </div>}
      {server && area === "balai" && <div className="tabs" aria-label="Referensi infrastruktur" style={{flexWrap:"wrap",marginBottom:12}}>{infrastructureTabs.map(t=><button key={t.key} className={`tab ${infraTab===t.key?"active":""}`} type="button" aria-pressed={infraTab===t.key} onClick={()=>setInfraTab(t.key)}>{t.label}</button>)}</div>}
      {server && area === "balai" && infraTab !== "balai" ? <InfrastructureMaster key={infraTab} kind={infraTab}/> : <Section title={labels[category]} icon={Database}>
        {area !== "balai" && (
          <div
            className="tabs"
            aria-label="Jenis referensi dalam kelompok"
            style={{ flexWrap: "wrap" }}
          >
            {(area === "survei"
              ? ["Jenis survei", "Parameter mutu"]
              : ["Alat survei", "Personel"]
            ).map((c) => (
              <button
                key={c}
                className={`tab ${category === c ? "active" : ""}`}
                type="button"
                onClick={() => changeCategory(c as MasterCategory)}
                aria-pressed={category === c}
              >
                {labels[c as MasterCategory]}
              </button>
            ))}
          </div>
        )}
        {server && area === "sumber" && <p className="panel-body subtle">
          Asal data menyaring referensi yang tersimpan. Status aktif berlaku untuk entri alat atau personel. Pengaturan konektor eksternal belum tersedia.
        </p>}
        {server && area === "sumber" && p.workflow.role === "Admin" && <ManualMasterPanel key={category} kind={category === "Personel" ? "personel" : "alat"} editRequest={manualEdit} onChanged={()=>setReloadMaster(v=>v+1)} />}
        <div className="panel-body">
          {inCategory.length > 0 && (
            <FilterPanel
              title="Pencarian referensi"
              activeCount={Number(Boolean(query.trim())) + Number(Boolean(province && category === "Balai & wilayah")) + Number(Boolean(masterStatus)) + Number(Boolean(sourceFilter))}
            >
              <div
                className="toolbar"
                style={{ justifyContent: "flex-start", marginBottom: 0 }}
              >
                <label
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    flex: "1 1 280px",
                    maxWidth: 540,
                  }}
                >
                  <Search size={15} />
                  <input
                    style={{ width: "100%", minWidth: 0 }}
                    aria-label={`Cari ${labels[category]}`}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={`Cari ${labels[category].toLowerCase()} atau kode`}
                  />
                </label>
                {category === "Balai & wilayah" && <label className="field">Provinsi pada data Balai
                  <select aria-label="Provinsi pada data Balai" value={province} onChange={event => setProvince(event.target.value)}>
                    <option value="">Semua provinsi</option>
                    {[...new Set(inCategory.map(row => row.fields.provinsi).filter(Boolean))].sort().map(name => <option key={name}>{name}</option>)}
                  </select>
                </label>}
                <label className="field">Status referensi
                  <select aria-label="Status referensi" value={masterStatus} onChange={event => setMasterStatus(event.target.value)}>
                    <option value="">Semua status</option>
                    {[...new Set(inCategory.map(rowStatus))].sort().map(status => <option key={status}>{status}</option>)}
                  </select>
                </label>
                <label className="field">Asal data
                  <select aria-label="Asal data" value={sourceFilter} onChange={event => setSourceFilter(event.target.value)}>
                    <option value="">Semua sumber</option>
                    {[...new Set(inCategory.map(rowOrigin))].sort().map(origin => <option key={origin}>{origin}</option>)}
                  </select>
                </label>
                {hasFilters && (
                  <button
                    type="button"
                    className="btn sm"
                    onClick={clearFilters}
                  >
                    Hapus filter
                  </button>
                )}
              </div>
            </FilterPanel>
          )}
          {!!notice && (
            <div role="status" className="notice">
              {notice}
            </div>
          )}
          {shown.length > 0 ? (
            <div className="table-wrap">
              <table data-testid="table-master">
                <thead>
                  <tr>
                    <th>{server && category === "Balai & wilayah" ? "Kode Balai" : server ? "Kode / ID referensi" : "Kode Referensi"}</th>
                    <th>Nama</th>
                    {category === "Alat survei" && <th>Nomor seri</th>}
                    {category === "Parameter mutu" && <th>Jenis survei</th>}
                    {category === "Personel" && <th>Organisasi</th>}
                    {category === "Balai & wilayah" && <th>Nama provinsi tercatat</th>}
                    <th>Asal</th>
                    <th>Status</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={r.id}>
                      <td>{r.code}{server && r.category !== "Parameter mutu" && !r.fields.kodeResmi && <small style={{ display: "block" }}>ID internal</small>}</td>
                      <td>
                        <strong>{r.name}</strong>
                      </td>
                      {category === "Alat survei" && (
                        <td>{r.fields.nomorSeri || "—"}</td>
                      )}
                      {category === "Parameter mutu" && (
                        <td>{surveyNames.get(r.fields.surveyId) || (r.fields.surveyId ? "Referensi belum dikenali" : "—")}</td>
                      )}
                      {category === "Personel" && (
                        <td>{r.fields.penyedia || "—"}</td>
                      )}
                      {category === "Balai & wilayah" && (
                        <td>{r.fields.provinsi || "—"}</td>
                      )}
                      <td>{rowOrigin(r)}</td>
                      <td>{rowStatus(r)}</td>
                      <td>
                        <button
                          className="btn sm"
                          type="button"
                          onClick={() => setSelected(r)}
                          aria-label={`Detail ${r.name}`}
                        >
                          <Eye size={12} />
                          Detail
                        </button>
                        {server && area === "sumber" && p.workflow.role === "Admin" && r.fields.asalData === "Input manual" && (
                          <button className="btn sm" type="button" onClick={() => setManualEdit(prev => ({ id: r.id.replace(/^server-(alat|personel)-/, ""), request: (prev?.request ?? 0) + 1 }))} aria-label={`Ubah ${r.name}`}>Ubah</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty" role="status">
              <Database size={22} />
              <p>
                {hasFilters
                  ? "Tidak ada referensi yang cocok dengan filter."
                  : emptyTitle}
              </p>
              {hasFilters ? (
                <button
                  className="btn"
                  type="button"
                  onClick={clearFilters}
                >
                  Hapus pencarian
                </button>
              ) : serverError && server ? (
                <button className="btn" type="button" onClick={() => setReloadMaster(v => v + 1)}>Coba lagi</button>
              ) : canManageLocal ? (
                <button
                  className="btn primary"
                  type="button"
                  onClick={add}
                  data-testid="button-add-reference"
                >
                  <Plus size={13} />
                  {actionFor(category)}
                </button>
              ) : null}
            </div>
          )}
        </div>
      </Section>}
      {creating && (
        <div
          className="overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) close();
          }}
        >
          <div
            className="dialog"
            role="dialog"
            aria-modal="true"
            aria-label={editingId ? `Ubah ${labels[category]}` : actionFor(category)}
          >
            <div className="dialog-head">
              <h2>{editingId ? `Ubah ${labels[category]}` : actionFor(category)}</h2>
              <button
                className="btn sm"
                type="button"
                onClick={close}
                aria-label="Tutup form"
              >
                <X size={15} />
              </button>
            </div>
            <form className="dialog-content" onSubmit={save}>
              <div className="form-grid">
                {fieldSpecs[category].map((field) => (
                  <div className="field" key={field.key}>
                    <label htmlFor={`master-${field.key}`}>
                      {field.label}
                      {field.required ? " *" : ""}
                    </label>
                    {field.kind === "survey" ? (
                      <select
                        id={`master-${field.key}`}
                        disabled={Boolean(editingId && masterFieldLockedOnEdit(category, field.key))}
                        required={field.required}
                        value={form[field.key] ?? ""}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            [field.key]: e.target.value,
                          }))
                        }
                      >
                        <option value="">Pilih jenis survei</option>
                        {editingId && form[field.key] && !surveyChoices.some(s=>s.id===form[field.key]) && <option value={form[field.key]}>{surveyNames.get(form[field.key])??`Referensi belum dikenali (${form[field.key]})`}</option>}
                        {surveyChoices.filter(s => (s.status === "Aktif" && surveyNames.has(s.id)) || (editingId && s.id === form[field.key])).map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    ) : field.kind === "textarea" ? (
                      <textarea
                        id={`master-${field.key}`}
                        disabled={Boolean(editingId && masterFieldLockedOnEdit(category, field.key))}
                        value={form[field.key] ?? ""}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            [field.key]: e.target.value,
                          }))
                        }
                        rows={2}
                        maxLength={2000}
                      />
                    ) : (
                      <input
                        id={`master-${field.key}`}
                        disabled={Boolean(editingId && masterFieldLockedOnEdit(category, field.key))}
                        type={field.kind === "number" ? "number" : "text"}
                        min={field.kind === "number" ? "0" : undefined}
                        step={field.key === "pengalamanTahun" ? "0.01" : "1"}
                        required={field.required}
                        maxLength={field.kind === "text" ? 2000 : undefined}
                        value={form[field.key] ?? ""}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            [field.key]: e.target.value,
                          }))
                        }
                      />
                    )}
                    {field.hint && (
                      <small className="subtle">{field.hint}</small>
                    )}
                  </div>
                ))}
              </div>
              {errors.length > 0 && (
                <div className="notice" role="alert">
                  {errors.join(" ")}
                </div>
              )}
              <div className="form-actions">
                <button type="button" className="btn" onClick={close}>
                  Batal
                </button>
                <button
                  type="submit"
                  className="btn primary"
                  data-testid="button-submit-master"
                >
                  Simpan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {selected && (
        <div
          className="overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) close();
          }}
        >
          <div
            className="dialog"
            role="dialog"
            aria-modal="true"
            aria-label={`Detail ${labels[selected.category]}`}
            style={{ maxWidth: 640 }}
          >
            <div className="dialog-head">
              <h2>Detail {labels[selected.category]}</h2>
              <button
                className="btn sm"
                type="button"
                onClick={close}
                aria-label="Tutup detail"
              >
                <X size={15} />
              </button>
            </div>
            <div
              className="dialog-content"
              style={{ maxHeight: "min(72vh,680px)", overflowY: "auto" }}
            >
              <div
                style={{
                  padding: "4px 0 12px",
                  borderBottom: "1px solid var(--border, #e2e8f0)",
                }}
              >
                <strong
                  style={{
                    display: "block",
                    fontSize: 16,
                    overflowWrap: "anywhere",
                  }}
                >
                  {selected.name}
                </strong>
                <span className="subtle">
                  {selected.code} · {rowOrigin(selected)}{selected.fields.asalKode === "ID internal" ? " · ID internal" : ""}
                </span>
              </div>
              {detailGroups.map((group) => (
                <section
                  key={group.title}
                  style={{ paddingTop: 10 }}
                  aria-label={group.title}
                >
                  <h3 style={{ fontSize: 13, margin: "6px 0 8px" }}>
                    {group.title}
                  </h3>
                  {group.attributes.map((attribute) => (
                    <div className="quality-check" key={attribute.label}>
                      <span>{attribute.label}</span>
                      <strong
                        style={{
                          overflowWrap: "anywhere",
                          whiteSpace: "pre-wrap",
                          textAlign: "right",
                          maxWidth: "65%",
                        }}
                      >
                        {attribute.value}
                      </strong>
                    </div>
                  ))}
                </section>
              ))}
              <section
                style={{ paddingTop: 10 }}
                aria-label="Informasi referensi"
              >
                <h3 style={{ fontSize: 13, margin: "6px 0 8px" }}>
                  Informasi referensi
                </h3>
                <div className="quality-check">
                  <span>Status referensi</span>
                  <strong>{server && (selected.category === "Alat survei" || selected.category === "Personel") ? (selected.fields.statusMaster || "Belum tersedia") : selected.status}</strong>
                </div>
                {currentEntry?.createdAt &&
                  Number.isFinite(Date.parse(currentEntry.createdAt)) && (
                    <div className="quality-check">
                      <span>Waktu pencatatan</span>
                      <strong>
                        {new Date(currentEntry.createdAt).toLocaleString(
                          "id-ID",
                          { dateStyle: "medium", timeStyle: "short" },
                        )}
                      </strong>
                    </div>
                  )}
              </section>
              <div className="form-actions">
                {currentEntry && selected.recordState === "Referensi lokal" && (
                  <button className="btn" type="button" onClick={edit}>Ubah</button>
                )}
                {currentEntry && selected.recordState === "Referensi lokal" && (
                  <button className="btn" type="button" onClick={changeStatus}>{selected.status === "Aktif" ? "Nonaktifkan" : "Aktifkan kembali"}</button>
                )}
                <button className="btn" type="button" onClick={close}>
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
